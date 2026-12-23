import { z } from "zod";
import { DomainError } from "@/domain/types";
import {
  createApiToken,
  extractBearerToken,
  getUserProfile,
  revokeApiToken,
} from "@/services/auth";
import { checkRateLimit, getClientIp } from "@/services/rateLimit";
import { runAgentTurn } from "@/agent/runAgentTurn";
import { handleApiError, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

const previewSchema = z
  .object({
    confirmationId: z.string(),
    totalRupees: z.number(),
    highValue: z.boolean(),
    turnIndex: z.number().int().nonnegative(),
    highValueWarnedTurnIndex: z.number().int().nonnegative().nullable(),
  })
  .nullable()
  .optional();

const chatBodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(2000),
      })
    )
    .min(1)
    .max(40),
  priorPreview: previewSchema,
  explicitUiConfirm: z.boolean().optional(),
});

export async function POST(req: Request) {
  let tempTokenId: string | null = null;
  let userIdForCleanup: string | null = null;

  try {
    const user = await requireUser(req);
    userIdForCleanup = user.id;

    // Rate limit per user + IP to protect LLM quota
    const ip = getClientIp(req);
    const rl = checkRateLimit(`chat:${user.id}:${ip}`, 60, 60_000);
    if (!rl.allowed) {
      throw new DomainError(
        "RATE_LIMITED",
        "Too many chat messages in a short window.",
        "Wait a few seconds and try again.",
        429
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = chatBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_BODY",
        "Invalid chat request body.",
        "Send {messages: [{role, content}], priorPreview?, explicitUiConfirm?}.",
        400
      );
    }

    const profile = await getUserProfile(user.id);
    const existingBearer = extractBearerToken(req);
    let mcpToken = existingBearer;
    if (!mcpToken) {
      const minted = await createApiToken(user.id, "Genie turn token");
      mcpToken = minted.token;
      tempTokenId = minted.id;
    }

    // Resolve internal origin safely so Genie reaches our own /mcp endpoint
    const reqUrl = new URL(req.url);
    const proto = req.headers.get("x-forwarded-proto") ?? reqUrl.protocol.replace(":", "");
    const host = req.headers.get("x-forwarded-host") ?? reqUrl.host;
    const mcpUrl = `${proto}://${host}/mcp`;

    const accept = req.headers.get("accept") ?? "";
    const wantsJson = accept.includes("application/json") && !accept.includes("text/event-stream");

    if (wantsJson) {
      const result = await runAgentTurn({
        mcpUrl,
        bearerToken: mcpToken,
        profile,
        messages: parsed.data.messages,
        priorPreview: parsed.data.priorPreview ?? null,
        explicitUiConfirm: parsed.data.explicitUiConfirm,
      });
      if (tempTokenId && userIdForCleanup) {
        await revokeApiToken(userIdForCleanup, tempTokenId).catch(() => {});
        tempTokenId = null;
      }
      return Response.json(result);
    }

    const encoder = new TextEncoder();
    const tokenToCleanup = tempTokenId;
    const userCleanup = userIdForCleanup;
    tempTokenId = null; // owned by stream finally block

    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: string, data: unknown) => {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        };
        try {
          send("status", { stage: "thinking" });
          const result = await runAgentTurn({
            mcpUrl,
            bearerToken: mcpToken!,
            profile,
            messages: parsed.data.messages,
            priorPreview: parsed.data.priorPreview ?? null,
            explicitUiConfirm: parsed.data.explicitUiConfirm,
          });
          for (const tc of result.toolCalls) {
            send("tool", tc);
          }
          if (result.latestSearchDishes.length > 0) {
            send("dishes", { dishes: result.latestSearchDishes });
          }
          if (result.latestPreviewData) {
            send("preview", result.latestPreviewData);
          }
          if (result.latestOrderData) {
            send("order", result.latestOrderData);
          }
          // Stream reply text in short word chunks for smooth UX
          const chunks = result.reply.match(/\S+\s*/g) ?? [result.reply];
          for (const chunk of chunks) {
            send("token", { text: chunk });
          }
          send("done", {
            reply: result.reply,
            modelUsed: result.modelUsed,
            preview: result.preview,
            metrics: result.metrics,
            error: result.error ?? null,
          });
        } catch (err) {
          send("error", {
            message: err instanceof Error ? err.message : "Agent turn failed.",
          });
        } finally {
          if (tokenToCleanup && userCleanup) {
            await revokeApiToken(userCleanup, tokenToCleanup).catch(() => {});
          }
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    if (tempTokenId && userIdForCleanup) {
      await revokeApiToken(userIdForCleanup, tempTokenId).catch(() => {});
    }
    return handleApiError(err);
  }
}
