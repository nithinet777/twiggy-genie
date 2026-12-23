import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, isUsingPglite } from "@/db";
import { dishes, restaurants } from "@/db/schema";
import { ensureCatalogSeeded } from "@/db/seed";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureCatalogSeeded();
    const db = await getDb();
    const r = await db.select({ count: sql<number>`count(*)::int` }).from(restaurants);
    const d = await db.select({ count: sql<number>`count(*)::int` }).from(dishes);
    return NextResponse.json({
      ok: true,
      service: "twiggy-genie",
      database: isUsingPglite() ? "pglite-embedded" : "postgres",
      restaurants: r[0]?.count ?? 0,
      dishes: d[0]?.count ?? 0,
      time_ist: new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "short",
        timeStyle: "medium",
      }).format(new Date()),
    });
  } catch (err) {
    console.error("Health check failed:", err);
    return NextResponse.json({ ok: false, error: "database_unavailable" }, { status: 503 });
  }
}
