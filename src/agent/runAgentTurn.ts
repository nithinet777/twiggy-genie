import { experimental_createMCPClient as createMCPClient } from "@ai-sdk/mcp";
import { generateText, stepCountIs, tool, type ToolSet } from "ai";
import { z } from "zod";
import {
  evaluatePlaceOrderGate,
  isExplicitConfirmationMessage,
  type PreviewRecord,
} from "./confirmationGate";
import {
  estimateCostUsd,
  getModelCandidates,
  isRetryableModelError,
} from "./modelRouter";
import { buildSystemPrompt } from "./systemPrompt";
import type { UserProfileView } from "@/services/auth";

export interface AgentMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ToolTraceEntry {
  toolName: string;
  input: Record<string, unknown>;
  output: unknown;
  isError: boolean;
  durationMs: number;
  summary: string;
}

export interface AgentTurnInput {
  mcpUrl: string;
  bearerToken: string;
  profile: UserProfileView;
  messages: AgentMessage[];
  /** Client-tracked preview state from prior turns (never trusted for server safety, only tightened by gate). */
  priorPreview: PreviewRecord | null;
  explicitUiConfirm?: boolean;
  maxSteps?: number;
  timeoutMs?: number;
}

export interface AgentTurnResult {
  reply: string;
  modelUsed: string;
  toolCalls: ToolTraceEntry[];
  preview: PreviewRecord | null;
  latestPreviewData: Record<string, unknown> | null;
  latestOrderData: Record<string, unknown> | null;
  latestSearchDishes: Array<Record<string, unknown>>;
  metrics: {
    latencyMs: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    steps: number;
    infraError: boolean;
  };
  error?: { code: string; message: string };
}

function summarizeToolResult(name: string, durationMs: number, output: unknown, isError: boolean): string {
  const sec = (durationMs / 1000).toFixed(2);
  if (isError) return `${name} blocked · ${sec}s`;
  const rec = (output && typeof output === "object" ? output : {}) as Record<string, unknown>;
  if (name === "search_restaurants") {
    const count = Number(rec.total_matching_restaurants ?? 0);
    return `Searched restaurants · ${count} matches · ${sec}s`;
  }
  if (name === "get_menu") return `Checked menu · ${sec}s`;
  if (name === "add_to_cart") return `Updated cart · ${sec}s`;
  if (name === "view_cart") return `Checked cart · ${sec}s`;
  if (name === "preview_order") return `Built order preview · ${sec}s`;
  if (name === "place_order") return `Placed order · ${sec}s`;
  if (name === "track_order") return `Checked order status · ${sec}s`;
  if (name === "cancel_order") return `Cancelled order · ${sec}s`;
  return `${name} · ${sec}s`;
}

function parseMcpToolOutput(raw: unknown): { data: unknown; isError: boolean } {
  if (!raw || typeof raw !== "object") return { data: raw, isError: false };
  const rec = raw as Record<string, unknown>;
  const isError = Boolean(rec.isError);
  if (rec.structuredContent && typeof rec.structuredContent === "object") {
    return { data: rec.structuredContent, isError };
  }
  if (Array.isArray(rec.content)) {
    const firstText = rec.content.find(
      (c): c is { type: string; text: string } =>
        Boolean(c && typeof c === "object" && (c as { type?: string }).type === "text" && typeof (c as { text?: string }).text === "string")
    );
    if (firstText) {
      try {
        return { data: JSON.parse(firstText.text), isError };
      } catch {
        return { data: firstText.text, isError };
      }
    }
  }
  return { data: raw, isError };
}

/**
 * A clear "yes" to an earlier preview is handled by code, not by the model:
 * the model never saw the confirmation_id in a later turn, so it built a new
 * preview instead of ordering.
 */
async function confirmPreview(input: AgentTurnInput): Promise<AgentTurnResult | null> {
  const preview = input.priorPreview;
  const userMessages = input.messages.filter((m) => m.role === "user");
  const currentTurnIndex = Math.max(0, userMessages.length - 1);
  const message = userMessages[userMessages.length - 1]?.content ?? "";
  if (!preview || preview.turnIndex >= currentTurnIndex) return null;
  if (!input.explicitUiConfirm && !isExplicitConfirmationMessage(message)) return null;

  const startedAt = Date.now();
  const args = {
    confirmation_id: preview.confirmationId,
    ...(preview.highValue ? { acknowledged_total: preview.totalRupees } : {}),
  };
  const result = (reply: string, extra: Partial<AgentTurnResult> = {}): AgentTurnResult => ({
    reply,
    modelUsed: "none (confirmed by code)",
    toolCalls: [],
    preview: null,
    latestPreviewData: null,
    latestOrderData: null,
    latestSearchDishes: [],
    metrics: {
      latencyMs: Date.now() - startedAt,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      steps: 0,
      infraError: false,
    },
    ...extra,
  });

  const gate = evaluatePlaceOrderGate(
    {
      currentTurnIndex,
      currentUserMessage: message,
      explicitUiConfirm: Boolean(input.explicitUiConfirm),
      latestPreview: preview,
      cartModifiedAfterPreview: false,
      createdPreviewThisTurn: false,
    },
    args
  );
  if (!gate.allowed) {
    if (!gate.requiresSecondConfirm) return null;
    return result(
      `This order totals ₹${preview.totalRupees}, above ₹2,000. To place it, reply "yes, I confirm ₹${preview.totalRupees}" or tap Confirm again.`,
      { preview: { ...preview, highValueWarnedTurnIndex: currentTurnIndex } }
    );
  }

  const client = await createMCPClient({
    transport: {
      type: "http",
      url: input.mcpUrl,
      headers: { Authorization: `Bearer ${input.bearerToken}` },
    },
  });
  try {
    const tools = await client.tools();
    const t0 = Date.now();
    const raw = await tools.place_order!.execute(args, {
      toolCallId: `po_${t0}`,
      messages: [],
      context: {},
    });
    const parsed = parseMcpToolOutput(raw);
    const data = (parsed.data && typeof parsed.data === "object" ? parsed.data : {}) as Record<string, unknown>;
    const durationMs = Date.now() - t0;
    const toolCalls: ToolTraceEntry[] = [
      {
        toolName: "place_order",
        input: args,
        output: parsed.data,
        isError: parsed.isError,
        durationMs,
        summary: summarizeToolResult("place_order", durationMs, parsed.data, parsed.isError),
      },
    ];
    if (parsed.isError) {
      return result(
        `I couldn't place the order: ${String(data.message ?? "the preview is no longer valid")} Ask me for a new preview.`,
        { toolCalls }
      );
    }
    return result(`Order ${String(data.order_id)} placed! You can track it below.`, {
      toolCalls,
      latestOrderData: data,
    });
  } finally {
    await client.close().catch(() => {});
  }
}

/**
 * Executes a single Genie turn strictly over the remote/local /mcp endpoint.
 * ZERO direct imports from src/services/commerce.ts (AGENTS.md §3).
 */
export async function runAgentTurn(input: AgentTurnInput): Promise<AgentTurnResult> {
  const startedAt = Date.now();
  const confirmed = await confirmPreview(input);
  if (confirmed) return confirmed;

  const candidates = getModelCandidates();

  if (candidates.length === 0) {
    return {
      reply:
        "No AI model API key is configured right now. You can still browse menus, add dishes to your cart, and place orders manually.",
      modelUsed: "none",
      toolCalls: [],
      preview: input.priorPreview,
      latestPreviewData: null,
      latestOrderData: null,
      latestSearchDishes: [],
      metrics: {
        latencyMs: Date.now() - startedAt,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        steps: 0,
        infraError: true,
      },
      error: {
        code: "NO_MODEL_CONFIGURED",
        message: "Configure GOOGLE_GENERATIVE_AI_API_KEY or GROQ_API_KEY.",
      },
    };
  }

  const userMessages = input.messages.filter((m) => m.role === "user");
  const currentTurnIndex = Math.max(0, userMessages.length - 1);
  const currentUserMessage = userMessages[userMessages.length - 1]?.content ?? "";

  let mcpClient: Awaited<ReturnType<typeof createMCPClient>> | null = null;
  try {
    mcpClient = await createMCPClient({
      transport: {
        type: "http",
        url: input.mcpUrl,
        headers: {
          Authorization: `Bearer ${input.bearerToken}`,
        },
      },
    });

    const rawTools = await mcpClient.tools();

    const toolCalls: ToolTraceEntry[] = [];
    let currentPreview: PreviewRecord | null = input.priorPreview ? { ...input.priorPreview } : null;
    let cartModifiedAfterPreview = false;
    let createdPreviewThisTurn = false;
    let latestPreviewData: Record<string, unknown> | null = null;
    let latestOrderData: Record<string, unknown> | null = null;
    const latestSearchDishes: Array<Record<string, unknown>> = [];
    let placeOrderAttempted = false;

    const wrappedTools: ToolSet = {};

    for (const [name, mcpTool] of Object.entries(rawTools)) {
      if (name === "place_order") {
        // Wrap place_order with the deterministic confirmation gate (AGENTS.md §8).
        wrappedTools[name] = tool({
          description:
            "Places an order using confirmation_id from an earlier turn's preview_order. Blocked by code unless user explicitly confirmed.",
          inputSchema: z.object({
            confirmation_id: z.string(),
            acknowledged_total: z.number().positive().optional(),
          }),
          execute: async (args, execOptions) => {
            const t0 = Date.now();
            const gate = evaluatePlaceOrderGate(
              {
                currentTurnIndex,
                currentUserMessage,
                explicitUiConfirm: Boolean(input.explicitUiConfirm),
                latestPreview: currentPreview,
                cartModifiedAfterPreview,
                createdPreviewThisTurn,
              },
              args
            );
            if (!gate.allowed) {
              if (gate.requiresSecondConfirm && currentPreview) {
                currentPreview.highValueWarnedTurnIndex = currentTurnIndex;
              }
              const errObj = {
                code: gate.reason ?? "CONFIRMATION_GATE_BLOCKED",
                message: `Blocked by confirmation gate (${gate.reason}).`,
                how_to_fix: gate.how_to_fix ?? "Show preview and wait for explicit yes.",
              };
              const dur = Date.now() - t0;
              toolCalls.push({
                toolName: name,
                input: args as Record<string, unknown>,
                output: errObj,
                isError: true,
                durationMs: dur,
                summary: summarizeToolResult(name, dur, errObj, true),
              });
              return errObj;
            }

            // Never retry place_order blindly if already attempted this turn
            if (placeOrderAttempted) {
              const dupErr = {
                code: "DUPLICATE_PLACE_BLOCKED",
                message: "place_order was already attempted in this turn.",
                how_to_fix: "Check track_order instead of retrying place_order.",
              };
              return dupErr;
            }
            placeOrderAttempted = true;

            const rawRes = await mcpTool.execute(args, {
              toolCallId: execOptions?.toolCallId ?? `po_${Date.now()}`,
              messages: execOptions?.messages ?? [],
              context: {},
            });
            const parsed = parseMcpToolOutput(rawRes);
            const dur = Date.now() - t0;
            if (!parsed.isError && parsed.data && typeof parsed.data === "object") {
              latestOrderData = parsed.data as Record<string, unknown>;
              currentPreview = null; // consumed
            }
            toolCalls.push({
              toolName: name,
              input: args as Record<string, unknown>,
              output: parsed.data,
              isError: parsed.isError,
              durationMs: dur,
              summary: summarizeToolResult(name, dur, parsed.data, parsed.isError),
            });
            return parsed.data;
          },
        });
      } else {
        // Wrap remaining MCP tools for tracing, preview tracking, and cart-mutation tracking.
        const origExecute = mcpTool.execute;
        wrappedTools[name] = {
          ...mcpTool,
          execute: async (args: Record<string, unknown>, opts: unknown) => {
            const t0 = Date.now();
            const rawRes = await origExecute(
              args,
              opts as Parameters<typeof origExecute>[1]
            );
            const parsed = parseMcpToolOutput(rawRes);
            const dur = Date.now() - t0;

            if (!parsed.isError && parsed.data && typeof parsed.data === "object") {
              const dataRec = parsed.data as Record<string, unknown>;
              if (name === "add_to_cart") {
                cartModifiedAfterPreview = true;
                currentPreview = null;
              } else if (name === "preview_order") {
                createdPreviewThisTurn = true;
                cartModifiedAfterPreview = false;
                latestPreviewData = dataRec;
                currentPreview = {
                  confirmationId: String(dataRec.confirmation_id ?? ""),
                  totalRupees: Number(dataRec.total_rupees ?? 0),
                  highValue: Boolean(dataRec.high_value),
                  turnIndex: currentTurnIndex,
                  highValueWarnedTurnIndex: null,
                };
              } else if (name === "search_restaurants" && Array.isArray(dataRec.restaurants)) {
                for (const rest of dataRec.restaurants) {
                  if (rest && typeof rest === "object" && Array.isArray((rest as { matching_dishes?: unknown[] }).matching_dishes)) {
                    const rRec = rest as Record<string, unknown>;
                    for (const dish of rRec.matching_dishes as Array<Record<string, unknown>>) {
                      latestSearchDishes.push({
                        ...dish,
                        restaurant_id: rRec.restaurant_id,
                        restaurant_name: rRec.name,
                        restaurant_rating: rRec.rating,
                        cuisine: rRec.cuisine,
                      });
                    }
                  }
                }
              }
            }

            toolCalls.push({
              toolName: name,
              input: (args ?? {}) as Record<string, unknown>,
              output: parsed.data,
              isError: parsed.isError,
              durationMs: dur,
              summary: summarizeToolResult(name, dur, parsed.data, parsed.isError),
            });
            return parsed.data;
          },
        } as ToolSet[string];
      }
    }

    const system = buildSystemPrompt(input.profile);
    let lastError: unknown = null;

    for (const candidate of candidates) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const attemptStart = Date.now();
        try {
          const res = await generateText({
            model: candidate.model,
            system,
            messages: input.messages.map((m) => ({ role: m.role, content: m.content })),
            tools: wrappedTools,
            stopWhen: stepCountIs(input.maxSteps ?? 8),
            abortSignal: AbortSignal.timeout(input.timeoutMs ?? 30_000),
          });

          const inputTokens = res.totalUsage?.inputTokens ?? 0;
          const outputTokens = res.totalUsage?.outputTokens ?? 0;
          const cost = estimateCostUsd(candidate.id, inputTokens, outputTokens);
          const pvSnapshot = latestPreviewData as Record<string, unknown> | null;
          const ordSnapshot = latestOrderData as Record<string, unknown> | null;
          const reply =
            res.text?.trim() ||
            (pvSnapshot
              ? `Here is your order preview for ${String((pvSnapshot.restaurant as { name?: string })?.name ?? "your restaurant")}. Total ₹${String(pvSnapshot.total_rupees)}. Reply "yes" to confirm.`
              : ordSnapshot
                ? `Order ${String(ordSnapshot.order_id)} placed!`
                : "Done.");

          console.log(
            JSON.stringify({
              event: "agent_turn",
              model: candidate.id,
              latency_ms: Date.now() - attemptStart,
              steps: res.steps?.length ?? 1,
              tool_calls: toolCalls.map((t) => t.toolName),
              input_tokens: inputTokens,
              output_tokens: outputTokens,
              est_cost_usd: Number(cost.toFixed(6)),
            })
          );

          return {
            reply,
            modelUsed: candidate.id,
            toolCalls,
            preview: currentPreview,
            latestPreviewData,
            latestOrderData,
            latestSearchDishes: latestSearchDishes.slice(0, 8),
            metrics: {
              latencyMs: Date.now() - startedAt,
              inputTokens,
              outputTokens,
              estimatedCostUsd: cost,
              steps: res.steps?.length ?? 1,
              infraError: false,
            },
          };
        } catch (err) {
          lastError = err;
          console.warn(`Model ${candidate.id} failed:`, err instanceof Error ? err.message : String(err));
          const changedState = toolCalls.some((t) =>
            ["add_to_cart", "place_order", "cancel_order"].includes(t.toolName)
          );
          if (!isRetryableModelError(err) || placeOrderAttempted || changedState) {
            break;
          }
          if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 750));
        }
      }
    }

    const msg = lastError instanceof Error ? lastError.message : "All AI models failed.";
    return {
      reply:
        "I couldn't reach the AI model right now (rate limit or provider error). Manual browsing, cart editing, and checkout still work normally!",
      modelUsed: candidates[0]?.id ?? "none",
      toolCalls,
      preview: currentPreview,
      latestPreviewData,
      latestOrderData,
      latestSearchDishes: latestSearchDishes.slice(0, 8),
      metrics: {
        latencyMs: Date.now() - startedAt,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        steps: 0,
        infraError: true,
      },
      error: {
        code: "MODEL_UNAVAILABLE",
        message: msg.slice(0, 200),
      },
    };
  } finally {
    if (mcpClient) {
      await mcpClient.close().catch(() => {});
    }
  }
}
