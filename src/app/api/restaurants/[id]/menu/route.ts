import { NextResponse } from "next/server";
import { getMenu } from "@/services/commerce";
import { handleApiError, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser(req);
    const { id } = await context.params;
    const safeOnly = new URL(req.url).searchParams.get("safe_only") === "true";
    const menu = await getMenu(user.id, id, { safeOnly });
    return NextResponse.json(menu);
  } catch (err) {
    return handleApiError(err);
  }
}
