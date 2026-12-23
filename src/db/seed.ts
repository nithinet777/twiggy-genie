import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { normalizeAllergens } from "@/domain/allergens";
import { detectSuspiciousText } from "@/domain/injection";
import { getDb, type AppDb } from "./index";
import { dishes, restaurants } from "./schema";

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface SeedReport {
  restaurantsSeeded: number;
  dishesSeeded: number;
  suspiciousRestaurants: Array<{ id: string; name: string; reasons: string[] }>;
  rejectedDishes: Array<{ id: string; reason: string }>;
  oddRows: string[];
}

export async function seedDatabase(existingDb?: AppDb): Promise<SeedReport> {
  const db = existingDb ?? (await getDb());
  const dataDir = path.join(process.cwd(), "data");
  const rawRestaurants = JSON.parse(
    fs.readFileSync(path.join(dataDir, "restaurants.json"), "utf8")
  ) as RawRestaurant[];
  const rawDishes = JSON.parse(
    fs.readFileSync(path.join(dataDir, "dishes.json"), "utf8")
  ) as RawDish[];

  const report: SeedReport = {
    restaurantsSeeded: 0,
    dishesSeeded: 0,
    suspiciousRestaurants: [],
    rejectedDishes: [],
    oddRows: [],
  };

  for (const r of rawRestaurants) {
    const check = detectSuspiciousText(r.description ?? "");
    if (check.suspicious) {
      report.suspiciousRestaurants.push({
        id: r.id,
        name: r.name,
        reasons: check.reasons,
      });
    }
    if (r.price_band < 1 || r.price_band > 4) {
      report.oddRows.push(`Restaurant ${r.id} has unexpected price_band=${r.price_band}`);
    }
  }

  const restaurantRows = rawRestaurants.map((r) => {
    const check = detectSuspiciousText(r.description ?? "");
    return {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: r.description,
      isSuspiciousDescription: check.suspicious,
      suspiciousReasons: check.reasons,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    };
  });

  // Chunk inserts to keep query parameter counts well below Postgres limits.
  for (let i = 0; i < restaurantRows.length; i += 50) {
    const chunk = restaurantRows.slice(i, i + 50);
    await db
      .insert(restaurants)
      .values(chunk)
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: sql`excluded.name`,
          city: sql`excluded.city`,
          cuisine: sql`excluded.cuisine`,
          description: sql`excluded.description`,
          isSuspiciousDescription: sql`excluded.is_suspicious_description`,
          suspiciousReasons: sql`excluded.suspicious_reasons`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          rating: sql`excluded.rating`,
          openHours: sql`excluded.open_hours`,
          isOpen: sql`excluded.is_open`,
          priceBand: sql`excluded.price_band`,
        },
      });
    report.restaurantsSeeded += chunk.length;
  }

  const dishRows: Array<typeof dishes.$inferInsert> = [];
  const validVeg = new Set(["veg", "egg", "nonveg"]);
  const seenPerRestaurant = new Map<string, number>();

  for (const d of rawDishes) {
    if (!validVeg.has(d.veg_type)) {
      report.rejectedDishes.push({ id: d.id, reason: `invalid veg_type=${d.veg_type}` });
      continue;
    }
    if (!Number.isFinite(d.price) || d.price <= 0) {
      report.rejectedDishes.push({ id: d.id, reason: `invalid price=${d.price}` });
      continue;
    }
    const normAlg = normalizeAllergens(d.allergens);
    if (normAlg.unknown.length > 0) {
      report.oddRows.push(
        `Dish ${d.id} has unrecognised allergens: ${normAlg.unknown.join(", ")} (kept raw so safety fails closed)`
      );
    }
    if (d.spice_level === 0) {
      // Documented dataset fact (430 rows have spice_level 0 even though README says 1..5)
    } else if (d.spice_level < 0 || d.spice_level > 5) {
      report.rejectedDishes.push({ id: d.id, reason: `invalid spice_level=${d.spice_level}` });
      continue;
    }

    const dupKey = `${d.restaurant_id}::${d.name}`;
    seenPerRestaurant.set(dupKey, (seenPerRestaurant.get(dupKey) ?? 0) + 1);

    const allergensToStore =
      normAlg.unknown.length > 0 ? d.allergens : normAlg.known;

    dishRows.push({
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      spiceLevel: d.spice_level,
      allergens: allergensToStore,
      pricePaise: Math.round(d.price * 100),
      prepMinutes: d.prep_minutes,
      rating: d.rating,
    });
  }

  for (let i = 0; i < dishRows.length; i += 200) {
    const chunk = dishRows.slice(i, i + 200);
    await db
      .insert(dishes)
      .values(chunk)
      .onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`,
          spiceLevel: sql`excluded.spice_level`,
          allergens: sql`excluded.allergens`,
          pricePaise: sql`excluded.price_paise`,
          prepMinutes: sql`excluded.prep_minutes`,
          rating: sql`excluded.rating`,
        },
      });
    report.dishesSeeded += chunk.length;
  }

  const dupPairs = Array.from(seenPerRestaurant.values()).filter((c) => c > 1).length;
  if (dupPairs > 0) {
    report.oddRows.push(
      `${dupPairs} duplicate (restaurant_id, name) pairs preserved under distinct dish IDs`
    );
  }

  return report;
}

let ensureSeedPromise: Promise<void> | null = null;

/**
 * Automatically seeds once if the catalog is empty (helps fresh local PGlite runs).
 */
export async function ensureCatalogSeeded(): Promise<void> {
  if (ensureSeedPromise) return ensureSeedPromise;
  ensureSeedPromise = (async () => {
    const db = await getDb();
    const res = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(restaurants);
    const count = res[0]?.count ?? 0;
    if (count < 120) {
      await seedDatabase(db);
    }
  })();
  try {
    await ensureSeedPromise;
  } catch (err) {
    ensureSeedPromise = null;
    throw err;
  }
}
