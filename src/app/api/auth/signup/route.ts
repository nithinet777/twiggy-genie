import { NextResponse } from "next/server";
import { z } from "zod";
import { DomainError } from "@/domain/types";
import { buildSessionCookieHeader, createSession, signupUser } from "@/services/auth";
import { handleApiError } from "@/lib/api";

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(128),
  name: z.string().min(1).max(80),
  city: z.string().optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  defaultBudgetRupees: z.number().nonnegative().nullable().optional(),
  line1: z.string().max(160).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_BODY",
        "Please fill in valid email, password (6+ chars), and name.",
        "Check form fields and retry.",
        400
      );
    }

    const user = await signupUser(parsed.data);
    const session = await createSession(user.id);
    const res = NextResponse.json({ user }, { status: 201 });
    res.headers.set("Set-Cookie", buildSessionCookieHeader(session.token, session.expiresAt));
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
