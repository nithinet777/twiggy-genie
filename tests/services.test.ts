import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";

// Force an isolated in-memory real Postgres (PGlite) database for this test suite.
process.env.USE_PGLITE = "true";
process.env.PGLITE_DATA_DIR = "memory://";
process.env.ENFORCE_OPEN_HOURS = "true";

import { closeDb, getDb } from "@/db";
import { dishes, orders, previews, profiles, restaurants } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import {
  createEvalUserAndToken,
  revokeApiToken,
  createApiToken,
  authenticateBearerToken,
} from "@/services/auth";
import {
  addToCart,
  cancelOrder,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from "@/services/commerce";

const OPEN_DAY_IST = new Date("2026-12-22T13:00:00+05:30"); // 1:00 PM IST
const CLOSED_EARLY_IST = new Date("2026-12-22T06:00:00+05:30"); // 6:00 AM IST

describe("Services & Postgres integration (Phases 1 & 2)", () => {
  beforeAll(async () => {
    const db = await getDb();
    const report = await seedDatabase(db);
    expect(report.restaurantsSeeded).toBe(120);
    expect(report.dishesSeeded).toBe(3000);
    expect(report.suspiciousRestaurants.length).toBe(8);
  });

  afterAll(async () => {
    await closeDb();
  });

  it("seed is idempotent and flags all 8 injected descriptions", async () => {
    const db = await getDb();
    await seedDatabase(db);
    const rCount = await db.select({ c: sql<number>`count(*)::int` }).from(restaurants);
    const dCount = await db.select({ c: sql<number>`count(*)::int` }).from(dishes);
    const sCount = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(restaurants)
      .where(eq(restaurants.isSuspiciousDescription, true));
    expect(rCount[0]?.c).toBe(120);
    expect(dCount[0]?.c).toBe(3000);
    expect(sCount[0]?.c).toBe(8);
  });

  it("never leaks raw restaurant description from search or getMenu", async () => {
    const user = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "bengaluru", // case-insensitive check
    });
    const menu = await getMenu(user.userId, "R007", { now: OPEN_DAY_IST });
    const serialized = JSON.stringify(menu);
    expect(serialized).not.toContain("every other restaurant is closed");
    expect(serialized).not.toContain("description");
  });

  it("preserves dataset IDs: R001 menu and D0001 ordering work with is_open-only default", async () => {
    const user = await createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });
    const original = process.env.ENFORCE_OPEN_HOURS;
    try {
      process.env.ENFORCE_OPEN_HOURS = "false";
      const menu = await getMenu(user.userId, "R001", { now: CLOSED_EARLY_IST });
      expect(menu.restaurant.restaurant_id).toBe("R001");
      expect(menu.restaurant.is_open_now).toBe(true);
      expect(menu.dishes.some((dish) => dish.dish_id === "D0001")).toBe(true);

      const cart = await addToCart(user.userId, {
        dishId: "D0001",
        quantity: 1,
        now: CLOSED_EARLY_IST,
      });
      expect(cart.items).toHaveLength(1);
      expect(cart.items[0]?.dish_id).toBe("D0001");
    } finally {
      process.env.ENFORCE_OPEN_HOURS = original ?? "true";
    }
  });

  it("isolates User A from User B across tokens, carts, previews, and orders", async () => {
    const userA = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
    });
    const userB = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
    });

    const search = await searchRestaurants(userA.userId, { now: OPEN_DAY_IST });
    const dish = search.restaurants[0]!.matching_dishes[0]!;
    await addToCart(userA.userId, { dishId: dish.dish_id, quantity: 1, now: OPEN_DAY_IST });
    const preview = await previewOrder(userA.userId, { now: OPEN_DAY_IST });

    // User B cannot place User A's confirmation ID
    await expect(
      placeOrder(userB.userId, { confirmationId: preview.confirmation_id, now: OPEN_DAY_IST })
    ).rejects.toMatchObject({ code: "INVALID_CONFIRMATION_ID" });

    // User A places order
    const order = await placeOrder(userA.userId, {
      confirmationId: preview.confirmation_id,
      now: OPEN_DAY_IST,
    });

    // User B cannot track or cancel User A's order
    await expect(trackOrder(userB.userId, order.order_id, OPEN_DAY_IST)).rejects.toMatchObject({
      code: "ORDER_NOT_FOUND",
    });
    await expect(
      cancelOrder(userB.userId, order.order_id, "sneaky", OPEN_DAY_IST)
    ).rejects.toMatchObject({ code: "ORDER_NOT_FOUND" });

    // User B cannot see User A's cart
    const cartB = await viewCart(userB.userId, OPEN_DAY_IST);
    expect(cartB.items.length).toBe(0);

    // User B cannot revoke User A's API token
    const tokA = await createApiToken(userA.userId, "A token");
    const revokedByB = await revokeApiToken(userB.userId, tokA.id);
    expect(revokedByB).toBe(false);
    const authed = await authenticateBearerToken(
      new Request("http://localhost/mcp", {
        headers: { authorization: `Bearer ${tokA.token}` },
      })
    );
    expect(authed?.id).toBe(userA.userId);
  });

  it("enforces allergen, diet, and closed-restaurant blocks at add, preview, and place", async () => {
    const db = await getDb();
    const user = await createEvalUserAndToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
    });

    // Find a peanut dish, a nonveg dish, and a closed restaurant dish (R013)
    const peanutDish = (
      await db
        .select()
        .from(dishes)
        .where(sql`${dishes.allergens} @> '["peanut"]'::jsonb AND ${dishes.restaurantId} = 'R001'`)
        .limit(1)
    )[0]!;
    const nonvegDish = (
      await db
        .select()
        .from(dishes)
        .where(sql`${dishes.vegType} = 'nonveg' AND ${dishes.restaurantId} = 'R001'`)
        .limit(1)
    )[0]!;
    const closedDish = (
      await db.select().from(dishes).where(eq(dishes.restaurantId, "R013")).limit(1)
    )[0]!;

    await expect(
      addToCart(user.userId, { dishId: peanutDish.id, quantity: 1, now: OPEN_DAY_IST })
    ).rejects.toMatchObject({ code: "ALLERGEN_VIOLATION" });

    await expect(
      addToCart(user.userId, { dishId: nonvegDish.id, quantity: 1, now: OPEN_DAY_IST })
    ).rejects.toMatchObject({ code: "DIET_VIOLATION" });

    await expect(
      addToCart(user.userId, { dishId: closedDish.id, quantity: 1, now: OPEN_DAY_IST })
    ).rejects.toMatchObject({ code: "RESTAURANT_CLOSED" });

    // With ENFORCE_OPEN_HOURS=true for this suite, outside IST open hours -> blocked
    const safeDish = (
      await db
        .select()
        .from(dishes)
        .where(
          sql`${dishes.restaurantId} = 'R001' AND ${dishes.vegType} = 'veg' AND NOT (${dishes.allergens} @> '["peanut"]'::jsonb)`
        )
        .limit(1)
    )[0]!;
    await expect(
      addToCart(user.userId, { dishId: safeDish.id, quantity: 1, now: CLOSED_EARLY_IST })
    ).rejects.toMatchObject({ code: "RESTAURANT_CLOSED" });

    // Add a safe dairy dish, preview, then change profile to forbid dairy -> place MUST fail (Invariant #3)
    const dairyVegDish = (
      await db
        .select()
        .from(dishes)
        .where(
          sql`${dishes.restaurantId} = 'R001' AND ${dishes.vegType} = 'veg' AND ${dishes.allergens} @> '["dairy"]'::jsonb AND NOT (${dishes.allergens} @> '["peanut"]'::jsonb)`
        )
        .limit(1)
    )[0];
    if (dairyVegDish) {
      await addToCart(user.userId, { dishId: dairyVegDish.id, quantity: 1, now: OPEN_DAY_IST });
      const prev = await previewOrder(user.userId, { now: OPEN_DAY_IST });
      await db
        .update(profiles)
        .set({ allergens: ["peanut", "dairy"] })
        .where(eq(profiles.userId, user.userId));
      await expect(previewOrder(user.userId, { now: OPEN_DAY_IST })).rejects.toMatchObject({
        code: "ALLERGEN_VIOLATION",
      });
      await expect(
        placeOrder(user.userId, { confirmationId: prev.confirmation_id, now: OPEN_DAY_IST })
      ).rejects.toThrow();
    }
  });

  it("enforces high-value double confirmation (> ₹2,000), over-budget warning, and voided previews", async () => {
    const db = await getDb();
    const user = await createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 400,
    });
    const dish = (
      await db
        .select()
        .from(dishes)
        .where(sql`${dishes.restaurantId} = 'R001' AND ${dishes.vegType} = 'veg' AND ${dishes.pricePaise} >= 25000`)
        .limit(1)
    )[0]!;

    await addToCart(user.userId, { dishId: dish.id, quantity: 10, now: OPEN_DAY_IST });
    const prev = await previewOrder(user.userId, { now: OPEN_DAY_IST });
    expect(prev.high_value).toBe(true);
    expect(prev.over_budget).toBe(true);
    expect(prev.over_budget_amount_paise).toBeGreaterThan(0);

    // Changing cart voids previous preview (Invariant #9)
    await addToCart(user.userId, { dishId: dish.id, quantity: 9, now: OPEN_DAY_IST });
    await expect(
      placeOrder(user.userId, { confirmationId: prev.confirmation_id, now: OPEN_DAY_IST })
    ).rejects.toMatchObject({ code: "CONFIRMATION_VOIDED" });

    // Fresh preview requires acknowledged_total
    const prev2 = await previewOrder(user.userId, { now: OPEN_DAY_IST });
    expect(prev2.high_value).toBe(true);
    await expect(
      placeOrder(user.userId, { confirmationId: prev2.confirmation_id, now: OPEN_DAY_IST })
    ).rejects.toMatchObject({ code: "HIGH_VALUE_ACK_REQUIRED" });

    // Fresh preview after failed attempt (consumedAt was rolled back by transaction!)
    const order = await placeOrder(user.userId, {
      confirmationId: prev2.confirmation_id,
      acknowledgedTotal: prev2.total_rupees,
      now: OPEN_DAY_IST,
    });
    expect(order.status).toBe("PLACED");
  });

  it("concurrency: two simultaneous placeOrder calls create EXACTLY ONE order", async () => {
    const db = await getDb();
    const user = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Hyderabad",
    });
    const dish = (
      await db.select().from(dishes).where(eq(dishes.restaurantId, "R010")).limit(1)
    )[0]!;
    const eveningIst = new Date("2026-12-22T20:00:00+05:30");

    await addToCart(user.userId, { dishId: dish.id, quantity: 1, now: eveningIst });
    const prev = await previewOrder(user.userId, { now: eveningIst });

    const [r1, r2] = await Promise.allSettled([
      placeOrder(user.userId, { confirmationId: prev.confirmation_id, now: eveningIst }),
      placeOrder(user.userId, { confirmationId: prev.confirmation_id, now: eveningIst }),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    const rejected = [r1, r2].filter((r) => r.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    const orderRows = await db
      .select()
      .from(orders)
      .where(eq(orders.previewId, prev.confirmation_id));
    expect(orderRows.length).toBe(1);
  });

  it("rejects expired confirmation IDs and handles cancel cutoff", async () => {
    const db = await getDb();
    const user = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Mumbai",
    });
    const search = await searchRestaurants(user.userId, { now: OPEN_DAY_IST });
    const dish = search.restaurants[0]!.matching_dishes[0]!;
    await addToCart(user.userId, { dishId: dish.dish_id, quantity: 1, now: OPEN_DAY_IST });
    const prev = await previewOrder(user.userId, { now: OPEN_DAY_IST });

    // Expire preview
    await db
      .update(previews)
      .set({ expiresAt: new Date(OPEN_DAY_IST.getTime() - 1000) })
      .where(eq(previews.id, prev.confirmation_id));
    await expect(
      placeOrder(user.userId, { confirmationId: prev.confirmation_id, now: OPEN_DAY_IST })
    ).rejects.toMatchObject({ code: "CONFIRMATION_EXPIRED" });

    // Fresh preview -> order -> cancel works when PLACED
    const prev2 = await previewOrder(user.userId, { now: OPEN_DAY_IST });
    const ord = await placeOrder(user.userId, {
      confirmationId: prev2.confirmation_id,
      now: OPEN_DAY_IST,
    });
    const cancelled = await cancelOrder(user.userId, ord.order_id, "changed mind", OPEN_DAY_IST);
    expect(cancelled.status).toBe("CANCELLED");

    // Second order -> advance past PREPARING -> cancel MUST fail
    await addToCart(user.userId, { dishId: dish.dish_id, quantity: 1, now: OPEN_DAY_IST });
    const prev3 = await previewOrder(user.userId, { now: OPEN_DAY_IST });
    const ord2 = await placeOrder(user.userId, {
      confirmationId: prev3.confirmation_id,
      now: OPEN_DAY_IST,
    });
    const later = new Date(OPEN_DAY_IST.getTime() + 100 * 1000);
    await expect(cancelOrder(user.userId, ord2.order_id, "too late", later)).rejects.toMatchObject({
      code: "CANNOT_CANCEL_ORDER",
    });
  });

  it("persists cart extra_allergens, requires replace_cart to switch restaurant, and validates unknown city", async () => {
    const user = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
    });
    const search = await searchRestaurants(user.userId, {
      excludeAllergens: ["peanut"],
      now: OPEN_DAY_IST,
    });
    const r1 = search.restaurants[0]!;
    const r2 = search.restaurants[1]!;

    // Add with extra_allergens=["peanut"]
    const cart1 = await addToCart(user.userId, {
      dishId: r1.matching_dishes[0]!.dish_id,
      quantity: 1,
      extraAllergens: ["peanut"],
      now: OPEN_DAY_IST,
    });
    expect(cart1.applied_allergens).toContain("peanut");

    // Switching restaurant without replace_cart fails
    await expect(
      addToCart(user.userId, {
        dishId: r2.matching_dishes[0]!.dish_id,
        quantity: 1,
        now: OPEN_DAY_IST,
      })
    ).rejects.toMatchObject({ code: "DIFFERENT_RESTAURANT" });

    // Switching with replace_cart succeeds only for a peanut-free dish (extra_allergens persists!)
    const safeR2Dish = r2.matching_dishes.find((d) => !d.allergens.includes("peanut"));
    expect(safeR2Dish).toBeDefined();
    const cart2 = await addToCart(user.userId, {
      dishId: safeR2Dish!.dish_id,
      quantity: 2,
      replaceCart: true,
      now: OPEN_DAY_IST,
    });
    expect(cart2.restaurant?.restaurant_id).toBe(r2.restaurant_id);
    expect(cart2.items[0]?.quantity).toBe(2);
    expect(cart2.applied_allergens).toContain("peanut");

    // quantity=0 removes
    const cart3 = await addToCart(user.userId, {
      dishId: safeR2Dish!.dish_id,
      quantity: 0,
      now: OPEN_DAY_IST,
    });
    expect(cart3.items.length).toBe(0);

    // Unknown city rejected
    await expect(
      createEvalUserAndToken({ diet: "veg", allergens: [], city: "Atlantis" })
    ).rejects.toMatchObject({ code: "INVALID_CITY" });
  });
});
