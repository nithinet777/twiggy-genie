import { NextResponse } from "next/server";
import { z } from "zod";
import { DomainError } from "@/domain/types";
import { getUserProfile, updateUserProfile } from "@/services/auth";
import { handleApiError, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await requireUser(req);
    const profile = await getUserProfile(user.id);
    return NextResponse.json({ profile });
  } catch (err) {
    return handleApiError(err);
  }
}

const updateProfileSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  city: z.string().optional(),
  defaultBudgetRupees: z.number().nonnegative().nullable().optional(),
  line1: z.string().max(160).optional(),
});

export async function PATCH(req: Request) {
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => null);
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      throw new DomainError("INVALID_BODY", "Invalid profile fields.", "Check your inputs and retry.", 400);
    }
    const profile = await updateUserProfile(user.id, parsed.data);
    return NextResponse.json({ profile });
  } catch (err) {
    return handleApiError(err);
  }
}
