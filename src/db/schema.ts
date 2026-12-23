import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  isEval: boolean("is_eval").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)]
);

export const profiles = pgTable(
  "profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    diet: text("diet").notNull().default("veg"),
    allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
    city: text("city").notNull().default("Bengaluru"),
    defaultBudgetPaise: integer("default_budget_paise"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "profiles_diet_check",
      sql`${table.diet} IN ('jain', 'veg', 'eggetarian', 'nonveg')`
    ),
    check(
      "profiles_budget_check",
      sql`${table.defaultBudgetPaise} IS NULL OR ${table.defaultBudgetPaise} >= 0`
    ),
  ]
);

export const addresses = pgTable(
  "addresses",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    label: text("label").notNull().default("Home"),
    line1: text("line1").notNull(),
    city: text("city").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("addresses_user_id_idx").on(table.userId)]
);

export const apiTokens = pgTable(
  "api_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull().default("MCP token"),
    tokenHash: text("token_hash").notNull().unique(),
    tokenPrefix: text("token_prefix").notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("api_tokens_user_id_idx").on(table.userId)]
);

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    // Raw description kept strictly for auditing; NEVER returned from MCP tools.
    description: text("description").notNull(),
    isSuspiciousDescription: boolean("is_suspicious_description")
      .notNull()
      .default(false),
    suspiciousReasons: jsonb("suspicious_reasons")
      .$type<string[]>()
      .notNull()
      .default([]),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: doublePrecision("rating").notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: integer("price_band").notNull(),
  },
  (table) => [
    index("restaurants_city_open_idx").on(table.city, table.isOpen),
    index("restaurants_cuisine_idx").on(table.cuisine),
    check("restaurants_rating_check", sql`${table.rating} >= 0 AND ${table.rating} <= 5`),
    check(
      "restaurants_price_band_check",
      sql`${table.priceBand} >= 1 AND ${table.priceBand} <= 4`
    ),
  ]
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    vegType: text("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(),
    allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
    pricePaise: integer("price_paise").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: doublePrecision("rating").notNull(),
  },
  (table) => [
    index("dishes_restaurant_id_idx").on(table.restaurantId),
    index("dishes_veg_jain_idx").on(table.vegType, table.jainFriendly),
    index("dishes_price_spice_idx").on(table.pricePaise, table.spiceLevel),
    check("dishes_veg_type_check", sql`${table.vegType} IN ('veg', 'egg', 'nonveg')`),
    check(
      "dishes_spice_level_check",
      sql`${table.spiceLevel} >= 0 AND ${table.spiceLevel} <= 5`
    ),
    check("dishes_price_paise_check", sql`${table.pricePaise} > 0`),
    check("dishes_prep_minutes_check", sql`${table.prepMinutes} > 0`),
    check("dishes_rating_check", sql`${table.rating} >= 0 AND ${table.rating} <= 5`),
  ]
);

export const carts = pgTable(
  "carts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id").references(() => restaurants.id, {
      onDelete: "restrict",
    }),
    status: text("status").notNull().default("active"),
    // Request-level constraints that tighten (never loosen) the user profile.
    extraAllergens: jsonb("extra_allergens").$type<string[]>().notNull().default([]),
    extraDiet: text("extra_diet"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("carts_user_id_idx").on(table.userId),
    uniqueIndex("carts_one_active_per_user")
      .on(table.userId)
      .where(sql`${table.status} = 'active'`),
    check("carts_status_check", sql`${table.status} IN ('active', 'ordered', 'cleared')`),
    check(
      "carts_extra_diet_check",
      sql`${table.extraDiet} IS NULL OR ${table.extraDiet} IN ('jain', 'veg', 'eggetarian', 'nonveg')`
    ),
  ]
);

export const cartItems = pgTable(
  "cart_items",
  {
    id: text("id").primaryKey(),
    cartId: text("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull(),
    unitPricePaise: integer("unit_price_paise").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("cart_items_cart_dish_unique").on(table.cartId, table.dishId),
    check("cart_items_qty_check", sql`${table.quantity} > 0 AND ${table.quantity} <= 50`),
    check("cart_items_price_check", sql`${table.unitPricePaise} > 0`),
  ]
);

export const previews = pgTable(
  "previews",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cartId: text("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "restrict" }),
    addressId: text("address_id")
      .notNull()
      .references(() => addresses.id, { onDelete: "restrict" }),
    cartHash: text("cart_hash").notNull(),
    itemsSubtotalPaise: integer("items_subtotal_paise").notNull(),
    deliveryFeePaise: integer("delivery_fee_paise").notNull(),
    totalPaise: integer("total_paise").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    overBudget: boolean("over_budget").notNull().default(false),
    overBudgetAmountPaise: integer("over_budget_amount_paise").notNull().default(0),
    highValue: boolean("high_value").notNull().default(false),
    snapshotItems: jsonb("snapshot_items")
      .$type<
        Array<{
          dishId: string;
          name: string;
          quantity: number;
          unitPricePaise: number;
          lineTotalPaise: number;
          vegType: string;
          jainFriendly: boolean;
          spiceLevel: number;
        }>
      >()
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("previews_user_id_idx").on(table.userId),
    index("previews_cart_id_idx").on(table.cartId),
    check("previews_total_check", sql`${table.totalPaise} >= 0`),
  ]
);

export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    previewId: text("preview_id")
      .notNull()
      .unique()
      .references(() => previews.id, { onDelete: "restrict" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "restrict" }),
    addressId: text("address_id")
      .notNull()
      .references(() => addresses.id, { onDelete: "restrict" }),
    addressSnapshot: text("address_snapshot").notNull(),
    status: text("status").notNull().default("PLACED"),
    itemsSubtotalPaise: integer("items_subtotal_paise").notNull(),
    deliveryFeePaise: integer("delivery_fee_paise").notNull(),
    totalPaise: integer("total_paise").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    highValue: boolean("high_value").notNull().default(false),
    appliedAllergens: jsonb("applied_allergens").$type<string[]>().notNull().default([]),
    appliedDiet: text("applied_diet").notNull(),
    placedAt: timestamp("placed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("orders_user_id_idx").on(table.userId),
    index("orders_status_idx").on(table.status),
    check(
      "orders_status_check",
      sql`${table.status} IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`
    ),
    check("orders_total_check", sql`${table.totalPaise} >= 0`),
  ]
);

export const orderItems = pgTable(
  "order_items",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "restrict" }),
    dishName: text("dish_name").notNull(),
    quantity: integer("quantity").notNull(),
    unitPricePaise: integer("unit_price_paise").notNull(),
    lineTotalPaise: integer("line_total_paise").notNull(),
  },
  (table) => [
    index("order_items_order_id_idx").on(table.orderId),
    check("order_items_qty_check", sql`${table.quantity} > 0`),
    check("order_items_price_check", sql`${table.unitPricePaise} > 0`),
  ]
);

export const orderEvents = pgTable(
  "order_events",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    note: text("note").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("order_events_order_id_idx").on(table.orderId),
    uniqueIndex("order_events_order_status_unique").on(table.orderId, table.status),
  ]
);
