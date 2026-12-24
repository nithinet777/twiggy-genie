import type { City } from "./types";

/**
 * All tunable commerce and ranking constants live in one file
 * so behavior is easy to audit, explain, and override via env vars.
 */
export const CITY_CENTROIDS: Record<City, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export function getEtaMinutesPerKm(): number {
  const parsed = Number(process.env.ETA_MINUTES_PER_KM ?? "2.5");
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 2.5;
}

export function getDeliveryFeePaise(): number {
  const parsed = Number(process.env.DELIVERY_FEE_PAISE ?? "0");
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
}

export function getHighValueThresholdPaise(): number {
  const parsed = Number(process.env.HIGH_VALUE_THRESHOLD_PAISE ?? "200000");
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 200000;
}

export function getPreviewTtlSeconds(): number {
  const parsed = Number(process.env.PREVIEW_TTL_SECONDS ?? "300");
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 300;
}

export function getOrderSimSpeed(): number {
  const parsed = Number(process.env.ORDER_SIM_SPEED ?? "1");
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function shouldEnforceOpenHours(): boolean {
  const raw = (process.env.ENFORCE_OPEN_HOURS ?? "false").trim().toLowerCase();
  return raw !== "false" && raw !== "0";
}

/**
 * Ranking weights applied strictly AFTER hard safety/open/price/ETA filters.
 * Total weights sum to 1.0 for interpretable scoring.
 */
export const RANKING_WEIGHTS = {
  textMatch: 0.35,
  spiceMatch: 0.15,
  bayesianRating: 0.25,
  eta: 0.15,
  price: 0.1,
} as const;

export const BAYESIAN_RATING_CONFIG = {
  priorMean: 3.9,
  priorWeight: 10,
} as const;

/**
 * Base elapsed seconds from order placement (divided by ORDER_SIM_SPEED).
 * At speed=1: ACCEPTED after 15s, PREPARING after 45s, OUT_FOR_DELIVERY after 120s, DELIVERED after 240s.
 */
export const ORDER_STAGE_SECONDS = {
  ACCEPTED: 15,
  PREPARING: 45,
  OUT_FOR_DELIVERY: 120,
  DELIVERED: 240,
} as const;
