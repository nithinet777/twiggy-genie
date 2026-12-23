export const DIETS = ["jain", "veg", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const VEG_TYPES = ["veg", "egg", "nonveg"] as const;
export type VegType = (typeof VEG_TYPES)[number];

export const CANONICAL_ALLERGENS = [
  "peanut",
  "dairy",
  "gluten",
  "soy",
  "tree_nut",
  "egg",
  "shellfish",
  "sesame",
  "fish",
] as const;
export type CanonicalAllergen = (typeof CANONICAL_ALLERGENS)[number];

export const CITIES = [
  "Bengaluru",
  "Chennai",
  "Delhi",
  "Hyderabad",
  "Mumbai",
  "Pune",
] as const;
export type City = (typeof CITIES)[number];

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface StructuredErrorPayload {
  code: string;
  message: string;
  how_to_fix: string;
}

export class DomainError extends Error {
  public readonly code: string;
  public readonly how_to_fix: string;
  public readonly httpStatus: number;

  constructor(
    code: string,
    message: string,
    howToFix: string,
    httpStatus = 400
  ) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.how_to_fix = howToFix;
    this.httpStatus = httpStatus;
  }

  toPayload(): StructuredErrorPayload {
    return {
      code: this.code,
      message: this.message,
      how_to_fix: this.how_to_fix,
    };
  }
}

export function normalizeCity(raw: string): City | null {
  const cleaned = raw.trim().toLowerCase();
  const map: Record<string, City> = {
    bengaluru: "Bengaluru",
    bangalore: "Bengaluru",
    chennai: "Chennai",
    madras: "Chennai",
    delhi: "Delhi",
    "new delhi": "Delhi",
    hyderabad: "Hyderabad",
    mumbai: "Mumbai",
    bombay: "Mumbai",
    pune: "Pune",
  };
  return map[cleaned] ?? null;
}

export function normalizeDiet(raw: string): Diet | null {
  const cleaned = raw.trim().toLowerCase().replace(/[\s_-]+/g, "");
  const map: Record<string, Diet> = {
    jain: "jain",
    veg: "veg",
    vegetarian: "veg",
    eggetarian: "eggetarian",
    egg: "eggetarian",
    ovovegetarian: "eggetarian",
    nonveg: "nonveg",
    nonvegetarian: "nonveg",
  };
  return map[cleaned] ?? null;
}
