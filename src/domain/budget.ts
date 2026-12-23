import { getDeliveryFeePaise, getHighValueThresholdPaise } from "./config";

export interface CartTotals {
  itemsSubtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  totalRupees: number;
  includesSummary: string;
  overBudget: boolean;
  overBudgetAmountPaise: number;
  highValue: boolean;
}

export function formatRupees(paise: number): string {
  const rupees = paise / 100;
  return Number.isInteger(rupees)
    ? `₹${rupees.toLocaleString("en-IN")}`
    : `₹${rupees.toFixed(2)}`;
}

/**
 * Computes integer-paise order totals and checks budget + high-value thresholds.
 * - Budget check: warns (overBudget: true) without blocking (matches Intent #5).
 * - High-value check: strictly > ₹2,000 (200000 paise) requires acknowledged_total.
 */
export function calculateCartTotals(params: {
  itemsSubtotalPaise: number;
  budgetPaise: number | null;
  deliveryFeePaise?: number;
  highValueThresholdPaise?: number;
}): CartTotals {
  const deliveryFeePaise = params.deliveryFeePaise ?? getDeliveryFeePaise();
  const highValueThresholdPaise =
    params.highValueThresholdPaise ?? getHighValueThresholdPaise();
  const itemsSubtotalPaise = Math.max(0, Math.round(params.itemsSubtotalPaise));
  const totalPaise = itemsSubtotalPaise + deliveryFeePaise;
  const overBudget =
    params.budgetPaise !== null && totalPaise > params.budgetPaise;
  const overBudgetAmountPaise = overBudget
    ? totalPaise - (params.budgetPaise ?? 0)
    : 0;
  const highValue = totalPaise > highValueThresholdPaise;

  const includesSummary =
    deliveryFeePaise === 0
      ? `Includes items (${formatRupees(itemsSubtotalPaise)}) + ₹0 delivery fee`
      : `Includes items (${formatRupees(itemsSubtotalPaise)}) + ${formatRupees(deliveryFeePaise)} delivery fee`;

  return {
    itemsSubtotalPaise,
    deliveryFeePaise,
    totalPaise,
    totalRupees: totalPaise / 100,
    includesSummary,
    overBudget,
    overBudgetAmountPaise,
    highValue,
  };
}
