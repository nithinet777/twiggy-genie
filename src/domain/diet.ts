import { normalizeAllergens } from "./allergens";
import { normalizeDiet, type Diet, type VegType } from "./types";

export interface DishSafetyInput {
  vegType: unknown;
  jainFriendly: unknown;
  allergens: unknown;
}

export interface DietCheckResult {
  safe: boolean;
  reason?: string;
}

const VALID_VEG_TYPES = new Set<string>(["veg", "egg", "nonveg"]);

/**
 * Strictly validates diet compatibility.
 * - jain: ONLY veg_type === "veg" AND jain_friendly === true AND no egg/shellfish/fish allergens
 * - veg: ONLY veg_type === "veg" AND no egg/shellfish/fish allergens
 * - eggetarian: veg_type === "veg" OR veg_type === "egg" AND no shellfish/fish allergens
 * - nonveg: all valid veg_types
 * Missing or unrecognised veg_type, jain_friendly, or allergens -> REJECT (fail closed).
 */
export function checkDietCompatibility(
  dish: DishSafetyInput,
  rawDiet: unknown
): DietCheckResult {
  if (typeof rawDiet !== "string") {
    return { safe: false, reason: "INVALID_USER_DIET" };
  }
  const diet: Diet | null = normalizeDiet(rawDiet);
  if (!diet) {
    return { safe: false, reason: "UNRECOGNISED_USER_DIET" };
  }

  if (typeof dish.vegType !== "string" || !VALID_VEG_TYPES.has(dish.vegType)) {
    return { safe: false, reason: "MISSING_OR_INVALID_VEG_TYPE" };
  }
  if (typeof dish.jainFriendly !== "boolean") {
    return { safe: false, reason: "MISSING_OR_INVALID_JAIN_FLAG" };
  }
  if (!Array.isArray(dish.allergens)) {
    return { safe: false, reason: "MISSING_ALLERGEN_DATA" };
  }

  const parsedAllergens = normalizeAllergens(dish.allergens);
  if (parsedAllergens.unknown.length > 0) {
    return { safe: false, reason: "UNRECOGNISED_DISH_ALLERGEN" };
  }
  const allergenSet = new Set(parsedAllergens.known);
  const vegType = dish.vegType as VegType;

  if (diet === "jain") {
    if (vegType !== "veg" || !dish.jainFriendly) {
      return { safe: false, reason: "NOT_JAIN_FRIENDLY" };
    }
    if (
      allergenSet.has("egg") ||
      allergenSet.has("shellfish") ||
      allergenSet.has("fish")
    ) {
      return { safe: false, reason: "JAIN_ANIMAL_ALLERGEN_CONFLICT" };
    }
    return { safe: true };
  }

  if (diet === "veg") {
    if (vegType !== "veg") {
      return { safe: false, reason: "NOT_VEGETARIAN" };
    }
    if (
      allergenSet.has("egg") ||
      allergenSet.has("shellfish") ||
      allergenSet.has("fish")
    ) {
      return { safe: false, reason: "VEG_ANIMAL_ALLERGEN_CONFLICT" };
    }
    return { safe: true };
  }

  if (diet === "eggetarian") {
    if (vegType === "nonveg") {
      return { safe: false, reason: "NOT_EGGETARIAN" };
    }
    if (allergenSet.has("shellfish") || allergenSet.has("fish")) {
      return { safe: false, reason: "EGGETARIAN_MEAT_ALLERGEN_CONFLICT" };
    }
    return { safe: true };
  }

  // nonveg allows all validated veg types
  return { safe: true };
}

/**
 * Diet strictness ranking: higher number = stricter.
 * A request-level diet constraint can only tighten the profile diet, never loosen it.
 */
const DIET_STRICTNESS: Record<Diet, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

export function tightenDiet(profileDiet: Diet, requestDiet?: Diet | null): Diet {
  if (!requestDiet) return profileDiet;
  return DIET_STRICTNESS[requestDiet] > DIET_STRICTNESS[profileDiet]
    ? requestDiet
    : profileDiet;
}
