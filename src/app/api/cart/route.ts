import { NextResponse } from "next/server";
import { z } from "zod";
import { DomainError } from "@/domain/types";
import { addToCart, viewCart } from "@/services/commerce";
import { handleApiError, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await requireUser(req);
    const cart = await viewCart(user.id);
    return NextResponse.json(cart);
  } catch (err) {
    return handleApiError(err);
  }
}

const cartMutationSchema = z.object({
  dish_id: z.string().min(1),
  quantity: z.number().int().min(0).max(50),
  replace_cart: z.boolean().optional(),
  extra_allergens: z.array(z.string()).optional(),
  extra_diet: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => null);
    const parsed = cartMutationSchema.safeParse(body);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_BODY",
        "Invalid cart update payload.",
        "Send {dish_id, quantity (0..50), replace_cart?, extra_allergens?, extra_diet?}.",
        400
      );
    }
    const cart = await addToCart(user.id, {
      dishId: parsed.data.dish_id,
      quantity: parsed.data.quantity,
      replaceCart: parsed.data.replace_cart,
      extraAllergens: parsed.data.extra_allergens,
      extraDiet: parsed.data.extra_diet,
    });
    return NextResponse.json(cart);
  } catch (err) {
    return handleApiError(err);
  }
}
