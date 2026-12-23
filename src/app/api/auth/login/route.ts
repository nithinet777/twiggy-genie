import { NextResponse } from "next/server";
import { z } from "zod";
import { DomainError } from "@/domain/types";
import {
  buildSessionCookieHeader,
  createSession,
  verifyLoginCredentials,
} from "@/services/auth";
import { handleApiError } from "@/lib/api";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      throw new DomainError("INVALID_BODY", "Enter both email and password.", "Retry.", 400);
    }

    const user = await verifyLoginCredentials(parsed.data.email, parsed.data.password);
    if (!user) {
      throw new DomainError("INVALID_CREDENTIALS", "Incorrect email or password.", "Check your credentials or sign up.", 401);
    }

    const session = await createSession(user.id);
    const res = NextResponse.json({ user });
    res.headers.set("Set-Cookie", buildSessionCookieHeader(session.token, session.expiresAt));
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
