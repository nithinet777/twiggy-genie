import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzleNodePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { Pool } from "pg";
import * as schema from "./schema";
import { SCHEMA_DDL } from "./migrations-sql";

export type AppDb = NodePgDatabase<typeof schema>;

type GlobalDbState = {
  __twiggyDb?: AppDb;
  __twiggyPgPool?: Pool;
  __twiggyPglite?: PGlite;
  __twiggyDbInitPromise?: Promise<AppDb>;
  __twiggyPgTrgmAvailable?: boolean;
};

const g = globalThis as unknown as GlobalDbState;

export function isUsingPglite(): boolean {
  if (process.env.USE_PGLITE === "true") return true;
  if (!process.env.DATABASE_URL || process.env.DATABASE_URL.trim() === "") return true;
  return false;
}

export async function getDb(): Promise<AppDb> {
  if (g.__twiggyDb) return g.__twiggyDb;
  if (g.__twiggyDbInitPromise) return g.__twiggyDbInitPromise;

  g.__twiggyDbInitPromise = (async () => {
    if (isUsingPglite()) {
      const dataDir =
        process.env.PGLITE_DATA_DIR === "memory://"
          ? undefined
          : process.env.PGLITE_DATA_DIR || ".pglite-data";
      const client = dataDir ? new PGlite(dataDir) : new PGlite();
      await client.waitReady;
      await client.exec(SCHEMA_DDL);
      try {
        await client.exec("CREATE EXTENSION IF NOT EXISTS pg_trgm;");
        g.__twiggyPgTrgmAvailable = true;
      } catch {
        g.__twiggyPgTrgmAvailable = false;
      }
      g.__twiggyPglite = client;
      const db = drizzlePglite(client, { schema }) as unknown as AppDb;
      g.__twiggyDb = db;
      return db;
    }

    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30000,
    });
    await pool.query(SCHEMA_DDL);
    try {
      await pool.query("CREATE EXTENSION IF NOT EXISTS pg_trgm;");
      await pool.query(
        "CREATE INDEX IF NOT EXISTS dishes_name_trgm_idx ON dishes USING gin (name gin_trgm_ops);"
      );
      g.__twiggyPgTrgmAvailable = true;
    } catch {
      g.__twiggyPgTrgmAvailable = false;
    }
    g.__twiggyPgPool = pool;
    const db = drizzleNodePg(pool, { schema });
    g.__twiggyDb = db;
    return db;
  })();

  try {
    return await g.__twiggyDbInitPromise;
  } catch (err) {
    g.__twiggyDbInitPromise = undefined;
    throw err;
  }
}

export function hasPgTrgm(): boolean {
  return Boolean(g.__twiggyPgTrgmAvailable);
}

export async function closeDb(): Promise<void> {
  if (g.__twiggyPgPool) {
    await g.__twiggyPgPool.end();
    g.__twiggyPgPool = undefined;
  }
  if (g.__twiggyPglite) {
    await g.__twiggyPglite.close();
    g.__twiggyPglite = undefined;
  }
  g.__twiggyDb = undefined;
  g.__twiggyDbInitPromise = undefined;
}
