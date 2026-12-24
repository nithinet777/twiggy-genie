import { NextResponse } from "next/server";
import { searchRestaurants } from "@/services/commerce";
import { handleApiError, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await requireUser(req);
    const { searchParams } = new URL(req.url);
    const num = (k: string) => {
      const v = searchParams.get(k);
      if (v === null || v === "") return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };
    const allergensParam = searchParams.get("exclude_allergens");
    const excludeAllergens = allergensParam
      ? allergensParam
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

    const result = await searchRestaurants(user.id, {
      query: searchParams.get("query") ?? undefined,
      cuisine: searchParams.get("cuisine") ?? undefined,
      diet: searchParams.get("diet") ?? undefined,
      maxPriceRupees: num("max_price"),
      minSpice: num("min_spice"),
      maxSpice: num("max_spice"),
      minRating: num("min_rating"),
      maxEtaMinutes: num("max_eta_minutes"),
      excludeAllergens,
      vegType: searchParams.get("veg_type") || undefined,
      restaurantLimit: 20,
      dishesPerRestaurant: 25,
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
