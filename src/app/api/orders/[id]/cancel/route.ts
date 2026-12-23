import { NextResponse } from "next/server";
import { z } from "zod";
import { cancelOrder } from "@/services/commerce";
import { handleApiError, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

const cancelSchema = z.object({
  reason: z.string().max(120).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser(req);
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const parsed = cancelSchema.safeParse(body);
    const order = await cancelOrder(
      user.id,
      id,
      parsed.success ? parsed.data.reason : undefined
    );
    return NextResponse.json(order);
  } catch (err) {
    return handleApiError(err);
  }
}
