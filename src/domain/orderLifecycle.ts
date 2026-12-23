import { ORDER_STAGE_SECONDS, getOrderSimSpeed } from "./config";
import type { OrderStatus } from "./types";

const ACTIVE_PROGRESSION: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

/**
 * Computes the expected order status purely from elapsed time since placement.
 * This lets serverless deployments simulate live order progress with zero
 * background workers or cron jobs.
 */
export function computeSimulatedStatus(params: {
  currentStatus: OrderStatus;
  placedAt: Date;
  now?: Date;
  simSpeed?: number;
}): {
  status: OrderStatus;
  missingTransitions: Array<{ status: OrderStatus; occurredAt: Date }>;
} {
  if (
    params.currentStatus === "CANCELLED" ||
    params.currentStatus === "DELIVERED"
  ) {
    return { status: params.currentStatus, missingTransitions: [] };
  }

  const now = params.now ?? new Date();
  const speed = params.simSpeed ?? getOrderSimSpeed();
  const elapsedSeconds = Math.max(
    0,
    (now.getTime() - params.placedAt.getTime()) / 1000
  );

  let targetStatus: OrderStatus = "PLACED";
  if (elapsedSeconds >= ORDER_STAGE_SECONDS.DELIVERED / speed) {
    targetStatus = "DELIVERED";
  } else if (elapsedSeconds >= ORDER_STAGE_SECONDS.OUT_FOR_DELIVERY / speed) {
    targetStatus = "OUT_FOR_DELIVERY";
  } else if (elapsedSeconds >= ORDER_STAGE_SECONDS.PREPARING / speed) {
    targetStatus = "PREPARING";
  } else if (elapsedSeconds >= ORDER_STAGE_SECONDS.ACCEPTED / speed) {
    targetStatus = "ACCEPTED";
  }

  const currentIdx = ACTIVE_PROGRESSION.indexOf(params.currentStatus);
  const targetIdx = ACTIVE_PROGRESSION.indexOf(targetStatus);
  if (targetIdx <= currentIdx) {
    return { status: params.currentStatus, missingTransitions: [] };
  }

  const missingTransitions: Array<{ status: OrderStatus; occurredAt: Date }> =
    [];
  for (let i = currentIdx + 1; i <= targetIdx; i++) {
    const stage = ACTIVE_PROGRESSION[i]!;
    const thresholdSec =
      stage === "PLACED"
        ? 0
        : ORDER_STAGE_SECONDS[stage as keyof typeof ORDER_STAGE_SECONDS];
    const occurredAt = new Date(
      params.placedAt.getTime() + (thresholdSec / speed) * 1000
    );
    missingTransitions.push({ status: stage, occurredAt });
  }

  return { status: targetStatus, missingTransitions };
}

/**
 * Cancellation is permitted strictly before PREPARING (i.e. PLACED or ACCEPTED).
 */
export function canCancelOrder(status: OrderStatus): boolean {
  return status === "PLACED" || status === "ACCEPTED";
}

export function isValidTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (to === "CANCELLED") return canCancelOrder(from);
  if (from === "CANCELLED" || from === "DELIVERED") return false;
  const fromIdx = ACTIVE_PROGRESSION.indexOf(from);
  const toIdx = ACTIVE_PROGRESSION.indexOf(to);
  return toIdx > fromIdx;
}
