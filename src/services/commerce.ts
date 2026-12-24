import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  addresses,
  cartItems,
  carts,
  dishes,
  orderEvents,
  orderItems,
  orders,
  previews,
  restaurants,
} from "@/db/schema";
import { checkAllergenSafety, normalizeAllergens, tightenAllergens } from "@/domain/allergens";
import { calculateCartTotals, formatRupees } from "@/domain/budget";
import { computeCartHash } from "@/domain/cartHash";
import { getDeliveryFeePaise, getPreviewTtlSeconds } from "@/domain/config";
import { checkDietCompatibility, tightenDiet } from "@/domain/diet";
import { calculateEtaMinutes } from "@/domain/eta";
import { isRestaurantOpen } from "@/domain/hours";
import { sanitizeCatalogLabel } from "@/domain/injection";
import { canCancelOrder, computeSimulatedStatus } from "@/domain/orderLifecycle";
import { scoreDish } from "@/domain/ranking";
import { expandQueryTerms } from "@/domain/searchSynonyms";
import {
  DomainError,
  normalizeDiet,
  type Diet,
  type OrderStatus,
} from "@/domain/types";
import { ensureCatalogSeeded } from "@/db/seed";
import { getUserProfile, newId } from "./auth";

export interface SearchFilters {
  query?: string;
  cuisine?: string;
  diet?: string;
  maxPriceRupees?: number;
  minSpice?: number;
  maxSpice?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  excludeAllergens?: string[];
  now?: Date;
  /** Browse screen only: narrow by food type. Never widens the diet rules. */
  vegType?: string;
  /** Browse screen only: return more than the compact default used by MCP. */
  restaurantLimit?: number;
  dishesPerRestaurant?: number;
}

export interface SearchDishResult {
  dish_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price_rupees: number;
  price_paise: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  safe_for_you: true;
}

export interface SearchRestaurantResult {
  restaurant_id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  price_band: number;
  open_hours: string;
  eta_minutes: number;
  distance_km: number;
  matching_dishes: SearchDishResult[];
}

export async function searchRestaurants(userId: string, filters: SearchFilters) {
  await ensureCatalogSeeded();
  const db = await getDb();
  const profile = await getUserProfile(userId);
  const now = filters.now ?? new Date();

  const reqDiet = filters.diet ? normalizeDiet(filters.diet) : null;
  if (filters.diet && !reqDiet) {
    throw new DomainError(
      "INVALID_DIET",
      `Unsupported diet filter "${filters.diet}".`,
      "Use jain, veg, eggetarian, or nonveg.",
      400
    );
  }

  // Pull active cart constraints so searches stay consistent with tightened cart rules.
  const activeCartRows = await db
    .select()
    .from(carts)
    .where(and(eq(carts.userId, userId), eq(carts.status, "active")))
    .limit(1);
  const activeCart = activeCartRows[0];

  const cartDiet = activeCart?.extraDiet ? normalizeDiet(activeCart.extraDiet) : null;
  const effectiveDiet: Diet = tightenDiet(tightenDiet(profile.diet, cartDiet), reqDiet);

  let reqAllergens: string[] = [];
  if (filters.excludeAllergens && filters.excludeAllergens.length > 0) {
    const norm = normalizeAllergens(filters.excludeAllergens);
    if (norm.unknown.length > 0) {
      throw new DomainError(
        "INVALID_ALLERGEN",
        `Unrecognised allergen filter(s): ${norm.unknown.join(", ")}.`,
        "Use canonical allergens such as peanut, dairy, gluten, soy, tree_nut, egg, shellfish.",
        400
      );
    }
    reqAllergens = norm.known;
  }
  const effectiveAllergens = tightenAllergens(
    tightenAllergens(profile.allergens, activeCart?.extraAllergens ?? []),
    reqAllergens
  );

  const userLat = profile.defaultAddress?.lat ?? 12.9716;
  const userLng = profile.defaultAddress?.lng ?? 77.5946;
  const maxPricePaise =
    filters.maxPriceRupees !== undefined
      ? Math.round(filters.maxPriceRupees * 100)
      : undefined;

  const cityRestaurants = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.city, profile.city));

  const openRestaurants = cityRestaurants.filter((r) => {
    if (!isRestaurantOpen({ isOpen: r.isOpen, openHours: r.openHours }, now).open) {
      return false;
    }
    if (
      filters.cuisine &&
      r.cuisine.toLowerCase() !== filters.cuisine.trim().toLowerCase()
    ) {
      return false;
    }
    if (filters.minRating !== undefined && r.rating < filters.minRating) {
      return false;
    }
    return true;
  });

  if (openRestaurants.length === 0) {
    return {
      city: profile.city,
      applied_diet: effectiveDiet,
      excluded_allergens: effectiveAllergens,
      restaurants: [] as SearchRestaurantResult[],
      total_matching_restaurants: 0,
    };
  }

  const openRestMap = new Map(openRestaurants.map((r) => [r.id, r]));
  const allDishes = await db
    .select()
    .from(dishes)
    .where(
      sql`${dishes.restaurantId} IN (${sql.join(
        openRestaurants.map((r) => sql`${r.id}`),
        sql`, `
      )})`
    );

  const queryTerms = filters.query ? expandQueryTerms(filters.query) : [];
  const scoredByRestaurant = new Map<
    string,
    Array<{ dish: SearchDishResult; score: number; distanceKm: number }>
  >();

  for (const d of allDishes) {
    const rest = openRestMap.get(d.restaurantId);
    if (!rest) continue;

    if (filters.vegType && d.vegType !== filters.vegType) continue;

    // Hard safety gates (never bypassed by ranking or query text)
    if (!checkDietCompatibility({ vegType: d.vegType, jainFriendly: d.jainFriendly, allergens: d.allergens }, effectiveDiet).safe) {
      continue;
    }
    if (!checkAllergenSafety(d.allergens, effectiveAllergens).safe) {
      continue;
    }
    if (maxPricePaise !== undefined && d.pricePaise > maxPricePaise) {
      continue;
    }
    if (filters.minSpice !== undefined && d.spiceLevel < filters.minSpice) {
      continue;
    }
    if (filters.maxSpice !== undefined && d.spiceLevel > filters.maxSpice) {
      continue;
    }
    if (filters.minRating !== undefined && d.rating < filters.minRating) {
      continue;
    }

    const eta = calculateEtaMinutes({
      prepMinutes: d.prepMinutes,
      restaurantLat: rest.lat,
      restaurantLng: rest.lng,
      userLat,
      userLng,
    });
    if (filters.maxEtaMinutes !== undefined && eta.etaMinutes > filters.maxEtaMinutes) {
      continue;
    }

    // If a specific query was given, require at least a loose match (name/cuisine/synonym/trigram)
    const score = scoreDish(
      {
        id: d.id,
        name: d.name,
        cuisine: rest.cuisine,
        restaurantName: rest.name,
        rating: d.rating,
        restaurantRating: rest.rating,
        spiceLevel: d.spiceLevel,
        pricePaise: d.pricePaise,
        etaMinutes: eta.etaMinutes,
      },
      {
        query: filters.query,
        minSpice: filters.minSpice,
        maxSpice: filters.maxSpice,
        maxPricePaise,
        maxEtaMinutes: filters.maxEtaMinutes,
      }
    );

    if (queryTerms.length > 0) {
      const hay = `${d.name} ${rest.cuisine} ${rest.name}`.toLowerCase();
      const matchedLiteral = queryTerms.some((t) => hay.includes(t));
      if (!matchedLiteral && score < 0.35) {
        continue;
      }
    }

    const dishOut: SearchDishResult = {
      dish_id: d.id,
      name: sanitizeCatalogLabel(d.name, 80),
      veg_type: d.vegType,
      jain_friendly: d.jainFriendly,
      spice_level: d.spiceLevel,
      allergens: d.allergens,
      price_rupees: d.pricePaise / 100,
      price_paise: d.pricePaise,
      prep_minutes: d.prepMinutes,
      eta_minutes: eta.etaMinutes,
      rating: d.rating,
      safe_for_you: true,
    };

    const list = scoredByRestaurant.get(rest.id) ?? [];
    list.push({ dish: dishOut, score, distanceKm: eta.distanceKm });
    scoredByRestaurant.set(rest.id, list);
  }

  const rankedRestaurants: Array<{ out: SearchRestaurantResult; topScore: number }> = [];
  for (const [restId, items] of scoredByRestaurant.entries()) {
    const rest = openRestMap.get(restId)!;
    items.sort((a, b) => b.score - a.score || a.dish.price_paise - b.dish.price_paise);
    const topDishes = items.slice(0, filters.dishesPerRestaurant ?? 3);
    const first = topDishes[0]!;
    rankedRestaurants.push({
      topScore: first.score,
      out: {
        restaurant_id: rest.id,
        name: sanitizeCatalogLabel(rest.name, 80),
        city: rest.city,
        cuisine: sanitizeCatalogLabel(rest.cuisine, 40),
        rating: rest.rating,
        price_band: rest.priceBand,
        open_hours: rest.openHours,
        eta_minutes: first.dish.eta_minutes,
        distance_km: first.distanceKm,
        matching_dishes: topDishes.map((x) => x.dish),
      },
    });
  }

  rankedRestaurants.sort(
    (a, b) => b.topScore - a.topScore || b.out.rating - a.out.rating
  );

  return {
    city: profile.city,
    applied_diet: effectiveDiet,
    excluded_allergens: effectiveAllergens,
    restaurants: rankedRestaurants.slice(0, filters.restaurantLimit ?? 5).map((r) => r.out),
    total_matching_restaurants: rankedRestaurants.length,
  };
}

export async function getMenu(
  userId: string,
  restaurantId: string,
  options?: { safeOnly?: boolean; now?: Date }
) {
  await ensureCatalogSeeded();
  const db = await getDb();
  const profile = await getUserProfile(userId);
  const now = options?.now ?? new Date();

  const restRows = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);
  const rest = restRows[0];
  if (!rest) {
    throw new DomainError(
      "RESTAURANT_NOT_FOUND",
      `Restaurant "${restaurantId}" was not found.`,
      "Use search_restaurants to get valid restaurant_id values.",
      404
    );
  }

  const activeCartRows = await db
    .select()
    .from(carts)
    .where(and(eq(carts.userId, userId), eq(carts.status, "active")))
    .limit(1);
  const activeCart = activeCartRows[0];
  const effectiveDiet = tightenDiet(
    profile.diet,
    activeCart?.extraDiet ? normalizeDiet(activeCart.extraDiet) : null
  );
  const effectiveAllergens = tightenAllergens(
    profile.allergens,
    activeCart?.extraAllergens ?? []
  );

  const openCheck = isRestaurantOpen({ isOpen: rest.isOpen, openHours: rest.openHours }, now);
  const dishRows = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, rest.id));

  const userLat = profile.defaultAddress?.lat ?? rest.lat;
  const userLng = profile.defaultAddress?.lng ?? rest.lng;

  const menuDishes = dishRows
    .map((d) => {
      const dietCheck = checkDietCompatibility(
        { vegType: d.vegType, jainFriendly: d.jainFriendly, allergens: d.allergens },
        effectiveDiet
      );
      const algCheck = checkAllergenSafety(d.allergens, effectiveAllergens);
      const eta = calculateEtaMinutes({
        prepMinutes: d.prepMinutes,
        restaurantLat: rest.lat,
        restaurantLng: rest.lng,
        userLat,
        userLng,
      });
      const safe = dietCheck.safe && algCheck.safe;
      return {
        dish_id: d.id,
        name: sanitizeCatalogLabel(d.name, 80),
        veg_type: d.vegType,
        jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel,
        allergens: d.allergens,
        price_rupees: d.pricePaise / 100,
        price_paise: d.pricePaise,
        prep_minutes: d.prepMinutes,
        eta_minutes: eta.etaMinutes,
        rating: d.rating,
        safe_for_you: safe,
        blocked_reason: safe ? null : dietCheck.reason ?? algCheck.reason ?? "UNSAFE",
      };
    })
    .filter((d) => (options?.safeOnly ? d.safe_for_you : true))
    .sort((a, b) => Number(b.safe_for_you) - Number(a.safe_for_you) || b.rating - a.rating);

  // NOTE: Intentionally omit rest.description (untrusted free text with prompt injections).
  return {
    restaurant: {
      restaurant_id: rest.id,
      name: sanitizeCatalogLabel(rest.name, 80),
      city: rest.city,
      cuisine: sanitizeCatalogLabel(rest.cuisine, 40),
      rating: rest.rating,
      price_band: rest.priceBand,
      open_hours: rest.openHours,
      is_open_now: openCheck.open,
      closed_reason: openCheck.reason ?? null,
    },
    applied_diet: effectiveDiet,
    excluded_allergens: effectiveAllergens,
    dishes: menuDishes,
  };
}

async function getOrCreateActiveCart(txOrDb: Awaited<ReturnType<typeof getDb>>, userId: string) {
  const existing = await txOrDb
    .select()
    .from(carts)
    .where(and(eq(carts.userId, userId), eq(carts.status, "active")))
    .limit(1);
  if (existing[0]) return existing[0];

  const created = {
    id: newId("cart"),
    userId,
    restaurantId: null,
    status: "active",
    extraAllergens: [] as string[],
    extraDiet: null as string | null,
  };
  await txOrDb.insert(carts).values(created);
  const rows = await txOrDb.select().from(carts).where(eq(carts.id, created.id)).limit(1);
  return rows[0]!;
}

async function voidActivePreviews(
  txOrDb: Awaited<ReturnType<typeof getDb>>,
  userId: string,
  cartId: string
) {
  await txOrDb
    .update(previews)
    .set({ voidedAt: new Date() })
    .where(
      and(
        eq(previews.userId, userId),
        eq(previews.cartId, cartId),
        isNull(previews.voidedAt),
        isNull(previews.consumedAt)
      )
    );
}

export async function viewCart(userId: string, now: Date = new Date()) {
  await ensureCatalogSeeded();
  const db = await getDb();
  const profile = await getUserProfile(userId);
  const activeRows = await db
    .select()
    .from(carts)
    .where(and(eq(carts.userId, userId), eq(carts.status, "active")))
    .limit(1);

  const cart = activeRows[0];
  if (!cart || !cart.restaurantId) {
    return {
      cart_id: cart?.id ?? null,
      restaurant: null,
      items: [],
      items_subtotal_paise: 0,
      delivery_fee_paise: getDeliveryFeePaise(),
      total_paise: 0,
      total_rupees: 0,
      includes_summary: "Cart is empty",
      over_budget: false,
      over_budget_amount_paise: 0,
      over_budget_amount_rupees: 0,
      budget_paise: profile.defaultBudgetPaise,
      high_value: false,
      applied_diet: tightenDiet(
        profile.diet,
        cart?.extraDiet ? normalizeDiet(cart.extraDiet) : null
      ),
      applied_allergens: tightenAllergens(profile.allergens, cart?.extraAllergens ?? []),
      eta_minutes: null,
    };
  }

  const restRows = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId))
    .limit(1);
  const rest = restRows[0] ?? null;

  const itemRows = await db
    .select({
      cartItemId: cartItems.id,
      dishId: dishes.id,
      name: dishes.name,
      vegType: dishes.vegType,
      jainFriendly: dishes.jainFriendly,
      spiceLevel: dishes.spiceLevel,
      allergens: dishes.allergens,
      prepMinutes: dishes.prepMinutes,
      unitPricePaise: dishes.pricePaise,
      quantity: cartItems.quantity,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (itemRows.length === 0) {
    return {
      cart_id: cart.id,
      restaurant: null,
      items: [],
      items_subtotal_paise: 0,
      delivery_fee_paise: getDeliveryFeePaise(),
      total_paise: 0,
      total_rupees: 0,
      includes_summary: "Cart is empty",
      over_budget: false,
      over_budget_amount_paise: 0,
      over_budget_amount_rupees: 0,
      budget_paise: profile.defaultBudgetPaise,
      high_value: false,
      applied_diet: tightenDiet(
        profile.diet,
        cart.extraDiet ? normalizeDiet(cart.extraDiet) : null
      ),
      applied_allergens: tightenAllergens(profile.allergens, cart.extraAllergens),
      eta_minutes: null,
    };
  }

  const itemsSubtotalPaise = itemRows.reduce(
    (sum, i) => sum + i.unitPricePaise * i.quantity,
    0
  );
  const maxPrep = Math.max(...itemRows.map((i) => i.prepMinutes));
  const eta = rest
    ? calculateEtaMinutes({
        prepMinutes: maxPrep,
        restaurantLat: rest.lat,
        restaurantLng: rest.lng,
        userLat: profile.defaultAddress?.lat ?? rest.lat,
        userLng: profile.defaultAddress?.lng ?? rest.lng,
      })
    : null;

  const totals = calculateCartTotals({
    itemsSubtotalPaise,
    budgetPaise: profile.defaultBudgetPaise,
  });

  const openCheck = rest
    ? isRestaurantOpen({ isOpen: rest.isOpen, openHours: rest.openHours }, now)
    : { open: false, reason: "RESTAURANT_MISSING" };

  return {
    cart_id: cart.id,
    restaurant: rest
      ? {
          restaurant_id: rest.id,
          name: sanitizeCatalogLabel(rest.name, 80),
          city: rest.city,
          cuisine: sanitizeCatalogLabel(rest.cuisine, 40),
          is_open_now: openCheck.open,
        }
      : null,
    items: itemRows.map((i) => ({
      dish_id: i.dishId,
      name: sanitizeCatalogLabel(i.name, 80),
      veg_type: i.vegType,
      jain_friendly: i.jainFriendly,
      spice_level: i.spiceLevel,
      allergens: i.allergens,
      quantity: i.quantity,
      unit_price_paise: i.unitPricePaise,
      unit_price_rupees: i.unitPricePaise / 100,
      line_total_paise: i.unitPricePaise * i.quantity,
      line_total_rupees: (i.unitPricePaise * i.quantity) / 100,
    })),
    items_subtotal_paise: totals.itemsSubtotalPaise,
    delivery_fee_paise: totals.deliveryFeePaise,
    total_paise: totals.totalPaise,
    total_rupees: totals.totalRupees,
    includes_summary: totals.includesSummary,
    over_budget: totals.overBudget,
    over_budget_amount_paise: totals.overBudgetAmountPaise,
    over_budget_amount_rupees: totals.overBudgetAmountPaise / 100,
    budget_paise: profile.defaultBudgetPaise,
    high_value: totals.highValue,
    applied_diet: tightenDiet(
      profile.diet,
      cart.extraDiet ? normalizeDiet(cart.extraDiet) : null
    ),
    applied_allergens: tightenAllergens(profile.allergens, cart.extraAllergens),
    eta_minutes: eta?.etaMinutes ?? null,
  };
}

export async function addToCart(
  userId: string,
  input: {
    dishId: string;
    quantity: number;
    replaceCart?: boolean;
    extraAllergens?: string[];
    extraDiet?: string;
    now?: Date;
  }
) {
  await ensureCatalogSeeded();
  const db = await getDb();
  const profile = await getUserProfile(userId);
  const now = input.now ?? new Date();

  if (!Number.isInteger(input.quantity) || input.quantity < 0 || input.quantity > 50) {
    throw new DomainError(
      "INVALID_QUANTITY",
      "Quantity must be an integer between 0 and 50.",
      "Pass quantity=0 to remove, or 1..50 to set/add quantity.",
      400
    );
  }

  const dishRows = await db
    .select()
    .from(dishes)
    .where(eq(dishes.id, input.dishId))
    .limit(1);
  const dish = dishRows[0];
  if (!dish) {
    throw new DomainError(
      "DISH_NOT_FOUND",
      `Dish "${input.dishId}" was not found.`,
      "Use search_restaurants or get_menu to get a valid dish_id.",
      404
    );
  }

  // Handle removal (quantity === 0) without blocking on open hours / diet
  if (input.quantity === 0) {
    const activeRows = await db
      .select()
      .from(carts)
      .where(and(eq(carts.userId, userId), eq(carts.status, "active")))
      .limit(1);
    const active = activeRows[0];
    if (active) {
      await db
        .delete(cartItems)
        .where(and(eq(cartItems.cartId, active.id), eq(cartItems.dishId, dish.id)));
      const remaining = await db
        .select({ id: cartItems.id })
        .from(cartItems)
        .where(eq(cartItems.cartId, active.id));
      if (remaining.length === 0) {
        await db
          .update(carts)
          .set({ restaurantId: null, updatedAt: new Date() })
          .where(eq(carts.id, active.id));
      } else {
        await db
          .update(carts)
          .set({ updatedAt: new Date() })
          .where(eq(carts.id, active.id));
      }
      await voidActivePreviews(db, userId, active.id);
    }
    return viewCart(userId, now);
  }

  const restRows = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, dish.restaurantId))
    .limit(1);
  const rest = restRows[0];
  if (!rest) {
    throw new DomainError("RESTAURANT_NOT_FOUND", "Restaurant for this dish was not found.", "Choose another dish.", 404);
  }

  // Closed restaurant guard (is_open + IST open_hours)
  const openCheck = isRestaurantOpen({ isOpen: rest.isOpen, openHours: rest.openHours }, now);
  if (!openCheck.open) {
    throw new DomainError(
      "RESTAURANT_CLOSED",
      `${sanitizeCatalogLabel(rest.name, 80)} is currently closed (${openCheck.reason}; hours ${rest.openHours} IST).`,
      "Pick an open restaurant via search_restaurants.",
      409
    );
  }

  // Validate optional request-level tightening constraints
  let reqDiet: Diet | null = null;
  if (input.extraDiet) {
    reqDiet = normalizeDiet(input.extraDiet);
    if (!reqDiet) {
      throw new DomainError("INVALID_DIET", `Unsupported diet constraint "${input.extraDiet}".`, "Use jain, veg, eggetarian, or nonveg.", 400);
    }
  }
  let reqAllergens: string[] = [];
  if (input.extraAllergens && input.extraAllergens.length > 0) {
    const norm = normalizeAllergens(input.extraAllergens);
    if (norm.unknown.length > 0) {
      throw new DomainError(
        "INVALID_ALLERGEN",
        `Unrecognised allergen constraint(s): ${norm.unknown.join(", ")}.`,
        "Use canonical allergens such as peanut, dairy, gluten, soy, tree_nut, egg, shellfish.",
        400
      );
    }
    reqAllergens = norm.known;
  }

  await db.transaction(async (tx) => {
    const cart = await getOrCreateActiveCart(tx as unknown as Awaited<ReturnType<typeof getDb>>, userId);

    const existingItems = await tx
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id));

    if (
      cart.restaurantId &&
      cart.restaurantId !== rest.id &&
      existingItems.length > 0
    ) {
      if (!input.replaceCart) {
        throw new DomainError(
          "DIFFERENT_RESTAURANT",
          `Your cart already has items from another restaurant (${cart.restaurantId}).`,
          "Retry add_to_cart with replace_cart: true to clear the old cart and switch restaurants.",
          409
        );
      }
      await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    }

    const nextDiet = tightenDiet(
      tightenDiet(profile.diet, cart.extraDiet ? normalizeDiet(cart.extraDiet) : null),
      reqDiet
    );
    const nextExtraAllergens = tightenAllergens(cart.extraAllergens, reqAllergens);
    const effectiveAllergens = tightenAllergens(profile.allergens, nextExtraAllergens);

    const dietCheck = checkDietCompatibility(
      { vegType: dish.vegType, jainFriendly: dish.jainFriendly, allergens: dish.allergens },
      nextDiet
    );
    if (!dietCheck.safe) {
      throw new DomainError(
        "DIET_VIOLATION",
        `${sanitizeCatalogLabel(dish.name, 80)} breaks your ${nextDiet} diet (${dietCheck.reason}).`,
        "Choose a dish matching your diet via search_restaurants.",
        422
      );
    }

    const algCheck = checkAllergenSafety(dish.allergens, effectiveAllergens);
    if (!algCheck.safe) {
      throw new DomainError(
        "ALLERGEN_VIOLATION",
        algCheck.reason === "CONTAINS_FORBIDDEN_ALLERGEN"
          ? `${sanitizeCatalogLabel(dish.name, 80)} contains forbidden allergen(s): ${(algCheck.matchedAllergens ?? []).join(", ")}.`
          : `${sanitizeCatalogLabel(dish.name, 80)} failed allergen safety check (${algCheck.reason}).`,
        "Pick a safe alternative that does not contain those allergens.",
        422
      );
    }

    await tx
      .update(carts)
      .set({
        restaurantId: rest.id,
        extraAllergens: nextExtraAllergens,
        extraDiet: reqDiet ? tightenDiet(cart.extraDiet ? (normalizeDiet(cart.extraDiet) ?? reqDiet) : reqDiet, reqDiet) : cart.extraDiet,
        updatedAt: new Date(),
      })
      .where(eq(carts.id, cart.id));

    await tx
      .insert(cartItems)
      .values({
        id: newId("ci"),
        cartId: cart.id,
        dishId: dish.id,
        quantity: input.quantity,
        unitPricePaise: dish.pricePaise,
      })
      .onConflictDoUpdate({
        target: [cartItems.cartId, cartItems.dishId],
        set: {
          quantity: input.quantity,
          unitPricePaise: dish.pricePaise,
        },
      });

    // Invariant #9: any cart mutation voids earlier previews.
    await voidActivePreviews(tx as unknown as Awaited<ReturnType<typeof getDb>>, userId, cart.id);
  });

  return viewCart(userId, now);
}

export async function previewOrder(
  userId: string,
  options?: { addressId?: string; now?: Date }
) {
  await ensureCatalogSeeded();
  const db = await getDb();
  const profile = await getUserProfile(userId);
  const now = options?.now ?? new Date();

  const activeRows = await db
    .select()
    .from(carts)
    .where(and(eq(carts.userId, userId), eq(carts.status, "active")))
    .limit(1);
  const cart = activeRows[0];
  if (!cart || !cart.restaurantId) {
    throw new DomainError(
      "EMPTY_CART",
      "Your cart is empty.",
      "Add at least one safe dish with add_to_cart before calling preview_order.",
      400
    );
  }

  const itemRows = await db
    .select({
      cartItemId: cartItems.id,
      dishId: dishes.id,
      name: dishes.name,
      vegType: dishes.vegType,
      jainFriendly: dishes.jainFriendly,
      spiceLevel: dishes.spiceLevel,
      allergens: dishes.allergens,
      prepMinutes: dishes.prepMinutes,
      unitPricePaise: dishes.pricePaise,
      quantity: cartItems.quantity,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (itemRows.length === 0) {
    throw new DomainError(
      "EMPTY_CART",
      "Your cart is empty.",
      "Add at least one safe dish with add_to_cart before calling preview_order.",
      400
    );
  }

  const restRows = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId))
    .limit(1);
  const rest = restRows[0];
  if (!rest) {
    throw new DomainError("RESTAURANT_NOT_FOUND", "Cart restaurant no longer exists.", "Clear cart and choose another restaurant.", 404);
  }

  // Re-check open status at preview time (Invariant #12)
  const openCheck = isRestaurantOpen({ isOpen: rest.isOpen, openHours: rest.openHours }, now);
  if (!openCheck.open) {
    throw new DomainError(
      "RESTAURANT_CLOSED",
      `${sanitizeCatalogLabel(rest.name, 80)} is currently closed (${openCheck.reason}; hours ${rest.openHours} IST).`,
      "Pick an open restaurant and add items again.",
      409
    );
  }

  // Re-check diet & allergens for EVERY item (Invariant #3)
  const effectiveDiet = tightenDiet(
    profile.diet,
    cart.extraDiet ? normalizeDiet(cart.extraDiet) : null
  );
  const effectiveAllergens = tightenAllergens(profile.allergens, cart.extraAllergens);

  for (const item of itemRows) {
    const dietCheck = checkDietCompatibility(
      { vegType: item.vegType, jainFriendly: item.jainFriendly, allergens: item.allergens },
      effectiveDiet
    );
    if (!dietCheck.safe) {
      throw new DomainError(
        "DIET_VIOLATION",
        `${sanitizeCatalogLabel(item.name, 80)} in your cart violates your ${effectiveDiet} diet (${dietCheck.reason}).`,
        "Remove this dish with add_to_cart(quantity=0) and try preview_order again.",
        422
      );
    }
    const algCheck = checkAllergenSafety(item.allergens, effectiveAllergens);
    if (!algCheck.safe) {
      throw new DomainError(
        "ALLERGEN_VIOLATION",
        `${sanitizeCatalogLabel(item.name, 80)} in your cart violates your allergen restrictions (${(algCheck.matchedAllergens ?? [algCheck.reason]).join(", ")}).`,
        "Remove this dish with add_to_cart(quantity=0) and try preview_order again.",
        422
      );
    }
  }

  let addressRow;
  if (options?.addressId) {
    const rows = await db
      .select()
      .from(addresses)
      .where(and(eq(addresses.id, options.addressId), eq(addresses.userId, userId)))
      .limit(1);
    addressRow = rows[0];
    if (!addressRow) {
      throw new DomainError("ADDRESS_NOT_FOUND", "Delivery address not found for your account.", "Use your default address or update your profile.", 404);
    }
  } else {
    const rows = await db
      .select()
      .from(addresses)
      .where(eq(addresses.userId, userId))
      .orderBy(desc(addresses.isDefault), desc(addresses.createdAt))
      .limit(1);
    addressRow = rows[0];
    if (!addressRow) {
      throw new DomainError("ADDRESS_NOT_FOUND", "No delivery address on file.", "Add a delivery address on the Profile page.", 400);
    }
  }

  const itemsSubtotalPaise = itemRows.reduce(
    (sum, i) => sum + i.unitPricePaise * i.quantity,
    0
  );
  const totals = calculateCartTotals({
    itemsSubtotalPaise,
    budgetPaise: profile.defaultBudgetPaise,
  });

  const maxPrep = Math.max(...itemRows.map((i) => i.prepMinutes));
  const eta = calculateEtaMinutes({
    prepMinutes: maxPrep,
    restaurantLat: rest.lat,
    restaurantLng: rest.lng,
    userLat: addressRow.lat,
    userLng: addressRow.lng,
  });

  const cartHash = computeCartHash({
    userId,
    restaurantId: rest.id,
    addressId: addressRow.id,
    items: itemRows.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      unitPricePaise: i.unitPricePaise,
    })),
    totalPaise: totals.totalPaise,
    deliveryFeePaise: totals.deliveryFeePaise,
    extraAllergens: effectiveAllergens,
    extraDiet: effectiveDiet,
  });

  const previewId = newId("cfm");
  const ttlSec = getPreviewTtlSeconds();
  const expiresAt = new Date(now.getTime() + ttlSec * 1000);

  const snapshotItems = itemRows.map((i) => ({
    dishId: i.dishId,
    name: sanitizeCatalogLabel(i.name, 80),
    quantity: i.quantity,
    unitPricePaise: i.unitPricePaise,
    lineTotalPaise: i.unitPricePaise * i.quantity,
    vegType: i.vegType,
    jainFriendly: i.jainFriendly,
    spiceLevel: i.spiceLevel,
  }));

  await db.transaction(async (tx) => {
    await voidActivePreviews(tx as unknown as Awaited<ReturnType<typeof getDb>>, userId, cart.id);
    await tx.insert(previews).values({
      id: previewId,
      userId,
      cartId: cart.id,
      restaurantId: rest.id,
      addressId: addressRow.id,
      cartHash,
      itemsSubtotalPaise: totals.itemsSubtotalPaise,
      deliveryFeePaise: totals.deliveryFeePaise,
      totalPaise: totals.totalPaise,
      etaMinutes: eta.etaMinutes,
      overBudget: totals.overBudget,
      overBudgetAmountPaise: totals.overBudgetAmountPaise,
      highValue: totals.highValue,
      snapshotItems,
      expiresAt,
    });
  });

  const warnings: string[] = [];
  if (totals.overBudget) {
    warnings.push(
      `Over budget by ${formatRupees(totals.overBudgetAmountPaise)} (budget ${formatRupees(profile.defaultBudgetPaise ?? 0)}).`
    );
  }
  if (totals.highValue) {
    warnings.push(
      `High-value order above ₹2,000 (${formatRupees(totals.totalPaise)}). Explicit second confirmation with acknowledged_total=${totals.totalRupees} is required to place_order.`
    );
  }

  return {
    confirmation_id: previewId,
    expires_at: expiresAt.toISOString(),
    expires_in_seconds: ttlSec,
    restaurant: {
      restaurant_id: rest.id,
      name: sanitizeCatalogLabel(rest.name, 80),
      city: rest.city,
    },
    address: {
      address_id: addressRow.id,
      label: sanitizeCatalogLabel(addressRow.label, 40),
      line1: sanitizeCatalogLabel(addressRow.line1, 160),
      city: addressRow.city,
    },
    items: snapshotItems.map((i) => ({
      dish_id: i.dishId,
      name: i.name,
      quantity: i.quantity,
      unit_price_rupees: i.unitPricePaise / 100,
      line_total_rupees: i.lineTotalPaise / 100,
      veg_type: i.vegType,
      jain_friendly: i.jainFriendly,
      spice_level: i.spiceLevel,
    })),
    items_subtotal_paise: totals.itemsSubtotalPaise,
    delivery_fee_paise: totals.deliveryFeePaise,
    total_paise: totals.totalPaise,
    total_rupees: totals.totalRupees,
    includes_summary: totals.includesSummary,
    eta_minutes: eta.etaMinutes,
    over_budget: totals.overBudget,
    over_budget_amount_paise: totals.overBudgetAmountPaise,
    over_budget_amount_rupees: totals.overBudgetAmountPaise / 100,
    high_value: totals.highValue,
    warnings,
    applied_diet: effectiveDiet,
    applied_allergens: effectiveAllergens,
  };
}

export async function placeOrder(
  userId: string,
  input: {
    confirmationId: string;
    acknowledgedTotal?: number;
    now?: Date;
  }
) {
  await ensureCatalogSeeded();
  const db = await getDb();
  const now = input.now ?? new Date();

  const orderId = newId("ord");
  const profile = await getUserProfile(userId);

  const result = await db.transaction(async (tx) => {
    // Atomic consume: guarantees exactly ONE concurrent caller wins this confirmation ID.
    const consumedRows = await tx
      .update(previews)
      .set({ consumedAt: now })
      .where(
        and(
          eq(previews.id, input.confirmationId),
          eq(previews.userId, userId),
          isNull(previews.consumedAt),
          isNull(previews.voidedAt),
          sql`${previews.expiresAt} > ${now.toISOString()}::timestamptz`
        )
      )
      .returning();

    const preview = consumedRows[0];
    if (!preview) {
      const checkRows = await tx
        .select()
        .from(previews)
        .where(eq(previews.id, input.confirmationId))
        .limit(1);
      const existing = checkRows[0];
      if (!existing || existing.userId !== userId) {
        throw new DomainError(
          "INVALID_CONFIRMATION_ID",
          "Confirmation ID does not exist or does not belong to your account.",
          "Call preview_order to generate a fresh confirmation_id.",
          404
        );
      }
      if (existing.consumedAt) {
        throw new DomainError(
          "CONFIRMATION_ALREADY_USED",
          "This confirmation ID has already been used to place an order.",
          "Check track_order for the existing order, or start a new preview_order.",
          409
        );
      }
      if (existing.voidedAt) {
        throw new DomainError(
          "CONFIRMATION_VOIDED",
          "This confirmation ID was invalidated because your cart changed.",
          "Call preview_order again to confirm the updated cart.",
          409
        );
      }
      throw new DomainError(
        "CONFIRMATION_EXPIRED",
        "This confirmation ID has expired (previews last 5 minutes).",
        "Call preview_order again to get a fresh confirmation_id.",
        410
      );
    }

    // High-value (> ₹2,000) double confirmation check (Invariant #10)
    if (preview.highValue) {
      const expectedRupees = preview.totalPaise / 100;
      const ack = input.acknowledgedTotal;
      if (ack === undefined || ack === null || Math.abs(ack - expectedRupees) > 0.001) {
        throw new DomainError(
          "HIGH_VALUE_ACK_REQUIRED",
          `Order total ${formatRupees(preview.totalPaise)} exceeds ₹2,000. You must pass acknowledged_total=${expectedRupees}.`,
          "Ask the user to explicitly confirm this exact total, then retry place_order with acknowledged_total.",
          422
        );
      }
    }

    // Re-read current cart, dishes, restaurant, and address to verify hash & invariants
    const cartRows = await tx
      .select()
      .from(carts)
      .where(and(eq(carts.id, preview.cartId), eq(carts.userId, userId), eq(carts.status, "active")))
      .limit(1);
    const cart = cartRows[0];
    if (!cart || !cart.restaurantId) {
      throw new DomainError(
        "CART_CHANGED",
        "Your cart is no longer active or has changed since preview.",
        "Build your cart and call preview_order again.",
        409
      );
    }

    const itemRows = await tx
      .select({
        dishId: dishes.id,
        name: dishes.name,
        vegType: dishes.vegType,
        jainFriendly: dishes.jainFriendly,
        allergens: dishes.allergens,
        unitPricePaise: dishes.pricePaise,
        quantity: cartItems.quantity,
      })
      .from(cartItems)
      .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
      .where(eq(cartItems.cartId, cart.id));

    if (itemRows.length === 0) {
      throw new DomainError("EMPTY_CART", "Your cart is empty.", "Add items and preview again.", 409);
    }

    const restRows = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, preview.restaurantId))
      .limit(1);
    const rest = restRows[0];
    if (!rest) {
      throw new DomainError("RESTAURANT_NOT_FOUND", "Restaurant no longer exists.", "Choose another restaurant.", 409);
    }

    // Re-check restaurant open hours (Invariant #12)
    const openCheck = isRestaurantOpen({ isOpen: rest.isOpen, openHours: rest.openHours }, now);
    if (!openCheck.open) {
      throw new DomainError(
        "RESTAURANT_CLOSED",
        `${sanitizeCatalogLabel(rest.name, 80)} is now closed (${openCheck.reason}).`,
        "Pick an open restaurant and place a new order.",
        409
      );
    }

    const addrRows = await tx
      .select()
      .from(addresses)
      .where(and(eq(addresses.id, preview.addressId), eq(addresses.userId, userId)))
      .limit(1);
    const addr = addrRows[0];
    if (!addr) {
      throw new DomainError("ADDRESS_NOT_FOUND", "Delivery address was removed since preview.", "Update your address and preview again.", 409);
    }

    // Re-check diet & allergens for EVERY item (Invariant #3)
    const effectiveDiet = tightenDiet(
      profile.diet,
      cart.extraDiet ? normalizeDiet(cart.extraDiet) : null
    );
    const effectiveAllergens = tightenAllergens(profile.allergens, cart.extraAllergens);

    for (const item of itemRows) {
      const dietCheck = checkDietCompatibility(
        { vegType: item.vegType, jainFriendly: item.jainFriendly, allergens: item.allergens },
        effectiveDiet
      );
      if (!dietCheck.safe) {
        throw new DomainError(
          "DIET_VIOLATION",
          `${sanitizeCatalogLabel(item.name, 80)} now violates your ${effectiveDiet} diet (${dietCheck.reason}).`,
          "Remove the item and preview again.",
          422
        );
      }
      const algCheck = checkAllergenSafety(item.allergens, effectiveAllergens);
      if (!algCheck.safe) {
        throw new DomainError(
          "ALLERGEN_VIOLATION",
          `${sanitizeCatalogLabel(item.name, 80)} now violates your allergen restrictions.`,
          "Remove the item and preview again.",
          422
        );
      }
    }

    const itemsSubtotalPaise = itemRows.reduce(
      (sum, i) => sum + i.unitPricePaise * i.quantity,
      0
    );
    const currentTotals = calculateCartTotals({
      itemsSubtotalPaise,
      budgetPaise: profile.defaultBudgetPaise,
    });

    const currentHash = computeCartHash({
      userId,
      restaurantId: cart.restaurantId,
      addressId: addr.id,
      items: itemRows.map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        unitPricePaise: i.unitPricePaise,
      })),
      totalPaise: currentTotals.totalPaise,
      deliveryFeePaise: currentTotals.deliveryFeePaise,
      extraAllergens: effectiveAllergens,
      extraDiet: effectiveDiet,
    });

    if (currentHash !== preview.cartHash) {
      throw new DomainError(
        "CART_HASH_MISMATCH",
        "Cart contents, prices, or address changed since preview_order was created.",
        "Call preview_order again to review the updated order and get a new confirmation_id.",
        409
      );
    }

    const addressSnapshot = sanitizeCatalogLabel(`${addr.label}: ${addr.line1}, ${addr.city}`, 200);

    await tx.insert(orders).values({
      id: orderId,
      userId,
      previewId: preview.id,
      restaurantId: rest.id,
      addressId: addr.id,
      addressSnapshot,
      status: "PLACED",
      itemsSubtotalPaise: currentTotals.itemsSubtotalPaise,
      deliveryFeePaise: currentTotals.deliveryFeePaise,
      totalPaise: currentTotals.totalPaise,
      etaMinutes: preview.etaMinutes,
      highValue: preview.highValue,
      appliedAllergens: effectiveAllergens,
      appliedDiet: effectiveDiet,
      placedAt: now,
      updatedAt: now,
    });

    await tx.insert(orderItems).values(
      itemRows.map((i) => ({
        id: newId("oi"),
        orderId,
        dishId: i.dishId,
        dishName: sanitizeCatalogLabel(i.name, 80),
        quantity: i.quantity,
        unitPricePaise: i.unitPricePaise,
        lineTotalPaise: i.unitPricePaise * i.quantity,
      }))
    );

    await tx.insert(orderEvents).values({
      id: newId("oe"),
      orderId,
      status: "PLACED",
      note: "Order placed and sent to restaurant.",
      occurredAt: now,
    });

    await tx
      .update(carts)
      .set({ status: "ordered", updatedAt: now })
      .where(eq(carts.id, cart.id));

    return {
      order_id: orderId,
      status: "PLACED" as OrderStatus,
      restaurant_id: rest.id,
      restaurant_name: sanitizeCatalogLabel(rest.name, 80),
      total_paise: currentTotals.totalPaise,
      total_rupees: currentTotals.totalRupees,
      includes_summary: currentTotals.includesSummary,
      eta_minutes: preview.etaMinutes,
      address: addressSnapshot,
      placed_at: now.toISOString(),
      items: itemRows.map((i) => ({
        dish_id: i.dishId,
        name: sanitizeCatalogLabel(i.name, 80),
        quantity: i.quantity,
        unit_price_rupees: i.unitPricePaise / 100,
        line_total_rupees: (i.unitPricePaise * i.quantity) / 100,
      })),
    };
  });

  return result;
}

const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: "Order placed and sent to restaurant.",
  ACCEPTED: "Restaurant accepted your order.",
  PREPARING: "Kitchen is preparing your food.",
  OUT_FOR_DELIVERY: "Delivery partner picked up your order.",
  DELIVERED: "Order delivered. Enjoy your meal!",
  CANCELLED: "Order was cancelled.",
};

async function syncOrderSimulation(orderId: string, now: Date) {
  const db = await getDb();
  const rows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  const order = rows[0];
  if (!order) return null;

  const sim = computeSimulatedStatus({
    currentStatus: order.status as OrderStatus,
    placedAt: order.placedAt,
    now,
  });

  if (sim.missingTransitions.length > 0) {
    await db.transaction(async (tx) => {
      for (const t of sim.missingTransitions) {
        await tx
          .insert(orderEvents)
          .values({
            id: newId("oe"),
            orderId: order.id,
            status: t.status,
            note: STATUS_NOTES[t.status],
            occurredAt: t.occurredAt,
          })
          .onConflictDoNothing({
            target: [orderEvents.orderId, orderEvents.status],
          });
      }
      await tx
        .update(orders)
        .set({ status: sim.status, updatedAt: now })
        .where(
          and(
            eq(orders.id, order.id),
            sql`${orders.status} NOT IN ('CANCELLED', 'DELIVERED')`
          )
        );
    });
  }

  const updatedRows = await db.select().from(orders).where(eq(orders.id, order.id)).limit(1);
  return updatedRows[0] ?? order;
}

export async function trackOrder(userId: string, orderId: string, now: Date = new Date()) {
  const db = await getDb();
  const check = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);
  if (!check[0]) {
    throw new DomainError(
      "ORDER_NOT_FOUND",
      `Order "${orderId}" was not found for your account.`,
      "Use the order_id returned by place_order.",
      404
    );
  }

  const order = await syncOrderSimulation(orderId, now);
  if (!order) {
    throw new DomainError("ORDER_NOT_FOUND", "Order not found.", "Verify order_id.", 404);
  }

  const restRows = await db
    .select({ id: restaurants.id, name: restaurants.name, cuisine: restaurants.cuisine })
    .from(restaurants)
    .where(eq(restaurants.id, order.restaurantId))
    .limit(1);
  const rest = restRows[0];

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));

  const events = await db
    .select()
    .from(orderEvents)
    .where(eq(orderEvents.orderId, order.id))
    .orderBy(orderEvents.occurredAt);

  return {
    order_id: order.id,
    status: order.status as OrderStatus,
    can_cancel: canCancelOrder(order.status as OrderStatus),
    restaurant_id: order.restaurantId,
    restaurant_name: rest ? sanitizeCatalogLabel(rest.name, 80) : order.restaurantId,
    total_paise: order.totalPaise,
    total_rupees: order.totalPaise / 100,
    eta_minutes: order.etaMinutes,
    address: order.addressSnapshot,
    placed_at: order.placedAt.toISOString(),
    cancelled_at: order.cancelledAt?.toISOString() ?? null,
    cancel_reason: order.cancelReason ?? null,
    items: items.map((i) => ({
      dish_id: i.dishId,
      name: i.dishName,
      quantity: i.quantity,
      unit_price_rupees: i.unitPricePaise / 100,
      line_total_rupees: i.lineTotalPaise / 100,
    })),
    timeline: events.map((e) => ({
      status: e.status as OrderStatus,
      note: e.note,
      occurred_at: e.occurredAt.toISOString(),
    })),
  };
}

export async function listOrders(userId: string, now: Date = new Date()) {
  const db = await getDb();
  const rows = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt))
    .limit(30);

  const results = [];
  for (const row of rows) {
    results.push(await trackOrder(userId, row.id, now));
  }
  return results;
}

export async function cancelOrder(
  userId: string,
  orderId: string,
  reason?: string,
  now: Date = new Date()
) {
  const db = await getDb();
  const current = await trackOrder(userId, orderId, now);

  if (current.status === "CANCELLED") {
    throw new DomainError(
      "ALREADY_CANCELLED",
      `Order ${orderId} is already cancelled.`,
      "No further action needed.",
      409
    );
  }
  if (!canCancelOrder(current.status)) {
    throw new DomainError(
      "CANNOT_CANCEL_ORDER",
      `Order ${orderId} is already in status ${current.status} and cannot be cancelled (only PLACED or ACCEPTED orders can be cancelled).`,
      "Use track_order to follow your delivery.",
      409
    );
  }

  const safeReason = reason ? sanitizeCatalogLabel(reason, 120) : "Cancelled by user";

  const updated = await db
    .update(orders)
    .set({
      status: "CANCELLED",
      cancelledAt: now,
      cancelReason: safeReason,
      updatedAt: now,
    })
    .where(
      and(
        eq(orders.id, orderId),
        eq(orders.userId, userId),
        sql`${orders.status} IN ('PLACED', 'ACCEPTED')`
      )
    )
    .returning();

  if (!updated[0]) {
    throw new DomainError(
      "CANNOT_CANCEL_ORDER",
      "Order moved past the cancellation window.",
      "Refresh with track_order.",
      409
    );
  }

  await db
    .insert(orderEvents)
    .values({
      id: newId("oe"),
      orderId,
      status: "CANCELLED",
      note: safeReason,
      occurredAt: now,
    })
    .onConflictDoNothing({
      target: [orderEvents.orderId, orderEvents.status],
    });

  return trackOrder(userId, orderId, now);
}
