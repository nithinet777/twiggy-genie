import { NextResponse } from "next/server";
import { z } from "zod";
import { DomainError } from "@/domain/types";
import { createApiToken, listApiTokens, revokeApiToken } from "@/services/auth";
import { handleApiError, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await requireUser(req);
    const tokens = await listApiTokens(user.id);
    return NextResponse.json({ tokens });
  } catch (err) {
    return handleApiError(err);
  }
}

const createSchema = z.object({
  name: z.string().min(1).max(60).optional(),
});

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const parsed = createSchema.safeParse(body);
    const name = parsed.success ? parsed.data.name ?? "MCP token" : "MCP token";
    const created = await createApiToken(user.id, name);
    return NextResponse.json({ token: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

const deleteSchema = z.object({ id: z.string().min(1) });

export async function DELETE(req: Request) {
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => null);
    const parsed = deleteSchema.safeParse(body);
    if (!parsed.success) {
      throw new DomainError("INVALID_BODY", "Provide token id to revoke.", "Send {id}.", 400);
    }
    const ok = await revokeApiToken(user.id, parsed.data.id);
    if (!ok) {
      throw new DomainError("TOKEN_NOT_FOUND", "Token not found or already revoked.", "Refresh your token list.", 404);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
