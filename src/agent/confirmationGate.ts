/**
 * Code-level confirmation gate around place_order (AGENTS.md §8).
 * Even if a prompt injection or model hallucination tries to call place_order
 * immediately, this deterministic check blocks it unless:
 *  1) A preview_order result exists in an EARLIER assistant turn (not created in this same turn),
 *  2) No cart mutation (add_to_cart) happened after that preview,
 *  3) The current user turn is an explicit confirmation (or explicit UI Confirm click),
 *  4) For high_value (> ₹2,000) orders, a SECOND explicit confirmation happened after the
 *     high-value warning was shown, with acknowledged_total matching the previewed total.
 */

export interface PreviewRecord {
  confirmationId: string;
  totalRupees: number;
  highValue: boolean;
  /** Index of the user turn in which this preview was shown to the user. */
  turnIndex: number;
  /** Whether the assistant already asked the user for a second confirmation for > ₹2,000. */
  highValueWarnedTurnIndex: number | null;
}

export interface ConfirmationGateState {
  currentTurnIndex: number;
  currentUserMessage: string;
  explicitUiConfirm: boolean;
  latestPreview: PreviewRecord | null;
  cartModifiedAfterPreview: boolean;
  createdPreviewThisTurn: boolean;
}

export interface ConfirmationGateDecision {
  allowed: boolean;
  reason?: string;
  how_to_fix?: string;
  requiresSecondConfirm?: boolean;
}

const NEGATION_RE = /\b(no|nope|nah|nahi|mat|don'?t|do not|cancel|wait|change|swap|remove|instead|stop|actually|hold on)\b/i;

const EXPLICIT_YES_RE =
  /^\s*(yes|yep|yeah|yup|ok|okay|confirm|confirmed|sure|go ahead|place it|place order|place the order|do it|haan|han|ha|haanji|hanji|theek hai|thik hai|kar do|order kar do|pakka|bill kar do)(?:\s+(?:please|pls|ji|kar do|order kar do|place it|place order|confirm|the order|it|now|bhai|yaar|pakka))*[\s.!?,🙏👍]*$/i;

const HIGH_VALUE_YES_RE =
  /\b(yes|confirm|confirmed|haan|han|pakka|approve|approved|acknowledge|go ahead|place)\b/i;
const RUPEE_AMOUNT_RE = /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/gi;

/**
 * Checks whether the user's message alone constitutes an explicit yes to a
 * previously shown order preview. Intentionally strict so phrases like
 * "order it without asking" or "yes make it spicy" do NOT bypass confirmation.
 */
export function isExplicitConfirmationMessage(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned || cleaned.length > 140) return false;
  if (NEGATION_RE.test(cleaned)) return false;
  if (EXPLICIT_YES_RE.test(cleaned)) return true;

  // Also allow short confirmation containing an explicit total acknowledgment (e.g. "yes confirm ₹2400")
  if (HIGH_VALUE_YES_RE.test(cleaned) && /(?:₹|rs\.?|inr)\s*\d+/i.test(cleaned)) {
    return true;
  }
  return false;
}

function acknowledgesExactTotal(text: string, expectedTotal: number): boolean {
  const matches = Array.from(text.matchAll(RUPEE_AMOUNT_RE));
  if (matches.length !== 1) return false;
  const amount = Number(matches[0]?.[1]?.replace(/,/g, ""));
  return Number.isFinite(amount) && Math.abs(amount - expectedTotal) <= 0.001;
}

export function evaluatePlaceOrderGate(
  state: ConfirmationGateState,
  toolArgs: { confirmation_id: string; acknowledged_total?: number }
): ConfirmationGateDecision {
  if (state.createdPreviewThisTurn) {
    return {
      allowed: false,
      reason: "PREVIEW_CREATED_IN_SAME_TURN",
      how_to_fix:
        "Show the preview summary (items, total, address, ETA, warnings) to the user and STOP. Wait for the user's explicit yes in the next turn before calling place_order.",
    };
  }

  if (!state.latestPreview) {
    return {
      allowed: false,
      reason: "NO_PRIOR_PREVIEW",
      how_to_fix:
        "Call preview_order first, display the preview to the user, and wait for their explicit yes in the next turn.",
    };
  }

  if (state.cartModifiedAfterPreview) {
    return {
      allowed: false,
      reason: "CART_CHANGED_AFTER_PREVIEW",
      how_to_fix:
        "The cart changed after the last preview. Call preview_order again, show the updated preview, and wait for the user's explicit yes.",
    };
  }

  if (state.latestPreview.turnIndex >= state.currentTurnIndex) {
    return {
      allowed: false,
      reason: "PREVIEW_NOT_FROM_EARLIER_TURN",
      how_to_fix:
        "Wait for the user's next message confirming the preview before calling place_order.",
    };
  }

  if (toolArgs.confirmation_id !== state.latestPreview.confirmationId) {
    return {
      allowed: false,
      reason: "CONFIRMATION_ID_MISMATCH",
      how_to_fix: `Use the exact confirmation_id shown in the latest preview (${state.latestPreview.confirmationId}).`,
    };
  }

  const userConfirmed =
    state.explicitUiConfirm || isExplicitConfirmationMessage(state.currentUserMessage);
  if (!userConfirmed) {
    return {
      allowed: false,
      reason: "EXPLICIT_YES_REQUIRED",
      how_to_fix:
        "The user has not explicitly confirmed the preview in this turn. Show the preview and ask for a clear yes (or have them click Confirm).",
    };
  }

  // Above ₹2,000 requires a SECOND explicit confirmation turn
  if (state.latestPreview.highValue) {
    const expectedTotal = state.latestPreview.totalRupees;
    const ack = toolArgs.acknowledged_total;
    const hasSecondTurn =
      state.latestPreview.highValueWarnedTurnIndex !== null &&
      state.latestPreview.highValueWarnedTurnIndex < state.currentTurnIndex;

    if (!hasSecondTurn) {
      return {
        allowed: false,
        requiresSecondConfirm: true,
        reason: "HIGH_VALUE_SECOND_YES_REQUIRED",
        how_to_fix: `This order exceeds ₹2,000 (₹${expectedTotal}). Ask the user for a SECOND explicit confirmation acknowledging the exact total ₹${expectedTotal}.`,
      };
    }

    if (
      ack === undefined ||
      !Number.isFinite(ack) ||
      Math.abs(ack - expectedTotal) > 0.001
    ) {
      return {
        allowed: false,
        requiresSecondConfirm: true,
        reason: "ACKNOWLEDGED_TOTAL_MISMATCH",
        how_to_fix: `Pass acknowledged_total=${expectedTotal} matching the exact previewed total after the user confirms it.`,
      };
    }

    if (
      !state.explicitUiConfirm &&
      !acknowledgesExactTotal(state.currentUserMessage, expectedTotal)
    ) {
      return {
        allowed: false,
        requiresSecondConfirm: true,
        reason: "EXACT_TOTAL_ACK_REQUIRED",
        how_to_fix: `Ask the user to explicitly confirm the exact total ₹${expectedTotal}.`,
      };
    }
  }

  return { allowed: true };
}
