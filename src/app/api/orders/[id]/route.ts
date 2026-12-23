import { NextResponse } from "next/server";
import { trackOrder } from "@/services/commerce";
import { handleApiError, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser(req);
    const { id } = await context.params;
    const order = await trackOrder(user.id, id);
    return NextResponse.json(order);
  } catch (err) {
    return handleApiError(err);
  }
}
