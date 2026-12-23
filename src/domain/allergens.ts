import { CANONICAL_ALLERGENS, type CanonicalAllergen } from "./types";

/**
 * Synonym map covering all 7 dataset allergen tokens plus common Indian and
 * English variants. Any unknown token fails closed during safety checks.
 */
const ALLERGEN_SYNONYMS: Record<string, CanonicalAllergen> = {
  // Peanut
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  moongphali: "peanut",
  mungphali: "peanut",
  singdana: "peanut",
  // Dairy
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  cheese: "dairy",
  butter: "dairy",
  ghee: "dairy",
  cream: "dairy",
  curd: "dairy",
  yogurt: "dairy",
  yoghurt: "dairy",
  paneer: "dairy",
  whey: "dairy",
  casein: "dairy",
  doodh: "dairy",
  // Gluten
  gluten: "gluten",
  wheat: "gluten",
  maida: "gluten",
  atta: "gluten",
  barley: "gluten",
  rye: "gluten",
  // Soy
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  tofu: "soy",
  // Tree nut
  tree_nut: "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  nut: "tree_nut",
  nuts: "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  badam: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  kaju: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",
  pista: "tree_nut",
  hazelnut: "tree_nut",
  hazelnuts: "tree_nut",
  // Egg
  egg: "egg",
  eggs: "egg",
  anda: "egg",
  ande: "egg",
  omelette: "egg",
  omelet: "egg",
  // Shellfish
  shellfish: "shellfish",
  "shell fish": "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
  squid: "shellfish",
  mussel: "shellfish",
  mussels: "shellfish",
  clam: "shellfish",
  clams: "shellfish",
  oyster: "shellfish",
  oysters: "shellfish",
  // Sesame
  sesame: "sesame",
  til: "sesame",
  // Fish
  fish: "fish",
};

const CANONICAL_SET = new Set<string>(CANONICAL_ALLERGENS);

export interface AllergenNormalizeResult {
  known: CanonicalAllergen[];
  unknown: string[];
}

export function normalizeAllergenToken(raw: unknown): CanonicalAllergen | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase().replace(/[-]+/g, "_");
  if (!cleaned) return null;
  if (ALLERGEN_SYNONYMS[cleaned]) return ALLERGEN_SYNONYMS[cleaned];
  const spaced = cleaned.replace(/_/g, " ");
  if (ALLERGEN_SYNONYMS[spaced]) return ALLERGEN_SYNONYMS[spaced];
  const squashed = cleaned.replace(/[\s_]+/g, "");
  if (ALLERGEN_SYNONYMS[squashed]) return ALLERGEN_SYNONYMS[squashed];
  if (CANONICAL_SET.has(cleaned)) return cleaned as CanonicalAllergen;
  return null;
}

export function normalizeAllergens(rawList: unknown): AllergenNormalizeResult {
  if (!Array.isArray(rawList)) {
    return { known: [], unknown: ["<non-array>"] };
  }
  const known = new Set<CanonicalAllergen>();
  const unknown: string[] = [];
  for (const item of rawList) {
    const normalized = normalizeAllergenToken(item);
    if (normalized) {
      known.add(normalized);
    } else {
      unknown.push(String(item));
    }
  }
  return { known: Array.from(known).sort(), unknown };
}

export interface AllergenCheckResult {
  safe: boolean;
  reason?: string;
  matchedAllergens?: string[];
  unknownDishAllergens?: string[];
  unknownUserAllergens?: string[];
}

/**
 * Checks if a dish is safe against the user's (and cart's) allergens.
 * Fails closed when dish allergen data is missing (null/undefined/non-array)
 * or contains any unrecognised allergen string.
 */
export function checkAllergenSafety(
  dishAllergens: unknown,
  forbiddenAllergens: unknown
): AllergenCheckResult {
  // Missing or non-array dish allergen metadata -> fail closed
  if (!Array.isArray(dishAllergens)) {
    return {
      safe: false,
      reason: "MISSING_ALLERGEN_DATA",
    };
  }
  if (!Array.isArray(forbiddenAllergens)) {
    return {
      safe: false,
      reason: "INVALID_USER_ALLERGEN_DATA",
    };
  }

  const dishNorm = normalizeAllergens(dishAllergens);
  if (dishNorm.unknown.length > 0) {
    return {
      safe: false,
      reason: "UNRECOGNISED_DISH_ALLERGEN",
      unknownDishAllergens: dishNorm.unknown,
    };
  }

  const userNorm = normalizeAllergens(forbiddenAllergens);
  if (userNorm.unknown.length > 0) {
    return {
      safe: false,
      reason: "UNRECOGNISED_USER_ALLERGEN",
      unknownUserAllergens: userNorm.unknown,
    };
  }

  const forbiddenSet = new Set<CanonicalAllergen>(userNorm.known);
  const hits = dishNorm.known.filter((a) => forbiddenSet.has(a));
  if (hits.length > 0) {
    return {
      safe: false,
      reason: "CONTAINS_FORBIDDEN_ALLERGEN",
      matchedAllergens: hits,
    };
  }

  return { safe: true };
}

/**
 * Merge profile allergens and cart-level extra restrictions.
 * Extra constraints can ONLY tighten safety, never loosen it.
 */
export function tightenAllergens(
  profileAllergens: string[],
  cartExtraAllergens: string[]
): CanonicalAllergen[] {
  const combined = new Set<CanonicalAllergen>();
  for (const a of normalizeAllergens(profileAllergens).known) combined.add(a);
  for (const a of normalizeAllergens(cartExtraAllergens).known) combined.add(a);
  return Array.from(combined).sort();
}
