/**
 * Idempotent PostgreSQL DDL matching src/db/schema.ts.
 * Used both by embedded PGlite bootstrap (local dev/tests) and as a readable
 * migration baseline alongside `drizzle-kit generate`.
 */
export const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  is_eval boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions (user_id);

CREATE TABLE IF NOT EXISTS profiles (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  diet text NOT NULL DEFAULT 'veg' CHECK (diet IN ('jain', 'veg', 'eggetarian', 'nonveg')),
  allergens jsonb NOT NULL DEFAULT '[]'::jsonb,
  city text NOT NULL DEFAULT 'Bengaluru',
  default_budget_paise integer CHECK (default_budget_paise IS NULL OR default_budget_paise >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS addresses (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Home',
  line1 text NOT NULL,
  city text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS addresses_user_id_idx ON addresses (user_id);

CREATE TABLE IF NOT EXISTS api_tokens (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'MCP token',
  token_hash text NOT NULL UNIQUE,
  token_prefix text NOT NULL,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS api_tokens_user_id_idx ON api_tokens (user_id);

CREATE TABLE IF NOT EXISTS restaurants (
  id text PRIMARY KEY,
  name text NOT NULL,
  city text NOT NULL,
  cuisine text NOT NULL,
  description text NOT NULL,
  is_suspicious_description boolean NOT NULL DEFAULT false,
  suspicious_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  rating double precision NOT NULL CHECK (rating >= 0 AND rating <= 5),
  open_hours text NOT NULL,
  is_open boolean NOT NULL,
  price_band integer NOT NULL CHECK (price_band >= 1 AND price_band <= 4)
);
CREATE INDEX IF NOT EXISTS restaurants_city_open_idx ON restaurants (city, is_open);
CREATE INDEX IF NOT EXISTS restaurants_cuisine_idx ON restaurants (cuisine);

CREATE TABLE IF NOT EXISTS dishes (
  id text PRIMARY KEY,
  restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  veg_type text NOT NULL CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
  jain_friendly boolean NOT NULL,
  spice_level integer NOT NULL CHECK (spice_level >= 0 AND spice_level <= 5),
  allergens jsonb NOT NULL DEFAULT '[]'::jsonb,
  price_paise integer NOT NULL CHECK (price_paise > 0),
  prep_minutes integer NOT NULL CHECK (prep_minutes > 0),
  rating double precision NOT NULL CHECK (rating >= 0 AND rating <= 5)
);
CREATE INDEX IF NOT EXISTS dishes_restaurant_id_idx ON dishes (restaurant_id);
CREATE INDEX IF NOT EXISTS dishes_veg_jain_idx ON dishes (veg_type, jain_friendly);
CREATE INDEX IF NOT EXISTS dishes_price_spice_idx ON dishes (price_paise, spice_level);

CREATE TABLE IF NOT EXISTS carts (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text REFERENCES restaurants(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ordered', 'cleared')),
  extra_allergens jsonb NOT NULL DEFAULT '[]'::jsonb,
  extra_diet text CHECK (extra_diet IS NULL OR extra_diet IN ('jain', 'veg', 'eggetarian', 'nonveg')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS carts_user_id_idx ON carts (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS carts_one_active_per_user ON carts (user_id) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS cart_items (
  id text PRIMARY KEY,
  cart_id text NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES dishes(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0 AND quantity <= 50),
  unit_price_paise integer NOT NULL CHECK (unit_price_paise > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cart_items_cart_dish_unique ON cart_items (cart_id, dish_id);

CREATE TABLE IF NOT EXISTS previews (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_id text NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE RESTRICT,
  address_id text NOT NULL REFERENCES addresses(id) ON DELETE RESTRICT,
  cart_hash text NOT NULL,
  items_subtotal_paise integer NOT NULL,
  delivery_fee_paise integer NOT NULL,
  total_paise integer NOT NULL CHECK (total_paise >= 0),
  eta_minutes integer NOT NULL,
  over_budget boolean NOT NULL DEFAULT false,
  over_budget_amount_paise integer NOT NULL DEFAULT 0,
  high_value boolean NOT NULL DEFAULT false,
  snapshot_items jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  voided_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS previews_user_id_idx ON previews (user_id);
CREATE INDEX IF NOT EXISTS previews_cart_id_idx ON previews (cart_id);

CREATE TABLE IF NOT EXISTS orders (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preview_id text NOT NULL UNIQUE REFERENCES previews(id) ON DELETE RESTRICT,
  restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE RESTRICT,
  address_id text NOT NULL REFERENCES addresses(id) ON DELETE RESTRICT,
  address_snapshot text NOT NULL,
  status text NOT NULL DEFAULT 'PLACED' CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  items_subtotal_paise integer NOT NULL,
  delivery_fee_paise integer NOT NULL,
  total_paise integer NOT NULL CHECK (total_paise >= 0),
  eta_minutes integer NOT NULL,
  high_value boolean NOT NULL DEFAULT false,
  applied_allergens jsonb NOT NULL DEFAULT '[]'::jsonb,
  applied_diet text NOT NULL,
  placed_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  cancel_reason text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_user_id_idx ON orders (user_id);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status);

CREATE TABLE IF NOT EXISTS order_items (
  id text PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES dishes(id) ON DELETE RESTRICT,
  dish_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_paise integer NOT NULL CHECK (unit_price_paise > 0),
  line_total_paise integer NOT NULL
);
CREATE INDEX IF NOT EXISTS order_items_order_id_idx ON order_items (order_id);

CREATE TABLE IF NOT EXISTS order_events (
  id text PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status text NOT NULL,
  note text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_events_order_id_idx ON order_events (order_id);
CREATE UNIQUE INDEX IF NOT EXISTS order_events_order_status_unique ON order_events (order_id, status);
`;
