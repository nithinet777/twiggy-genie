import { NextResponse } from "next/server";
import { z } from "zod";
import { DomainError } from "@/domain/types";
import { placeOrder } from "@/services/commerce";
import { handleApiError, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

const placeSchema = z.object({
  confirmation_id: z.string().min(1),
  acknowledged_total: z.number().finite().positive().optional(),
});

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => null);
    const parsed = placeSchema.safeParse(body);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_BODY",
        "confirmation_id is required to place an order.",
        "Call POST /api/orders/preview first and pass its confirmation_id.",
        400
      );
    }
    const order = await placeOrder(user.id, {
      confirmationId: parsed.data.confirmation_id,
      acknowledgedTotal: parsed.data.acknowledged_total,
    });
    return NextResponse.json(order, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
