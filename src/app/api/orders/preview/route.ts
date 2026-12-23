import { NextResponse } from "next/server";
import { z } from "zod";
import { previewOrder } from "@/services/commerce";
import { handleApiError, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

const previewSchema = z.object({
  address_id: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const parsed = previewSchema.safeParse(body);
    const preview = await previewOrder(user.id, {
      addressId: parsed.success ? parsed.data.address_id : undefined,
    });
    return NextResponse.json(preview);
  } catch (err) {
    return handleApiError(err);
  }
}
