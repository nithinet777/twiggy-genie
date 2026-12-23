import { NextResponse } from "next/server";
import {
  buildSessionCookieHeader,
  createSession,
  ensureDemoUser,
} from "@/services/auth";
import { handleApiError } from "@/lib/api";

export async function POST() {
  try {
    const user = await ensureDemoUser();
    const session = await createSession(user.id);
    const res = NextResponse.json({ user });
    res.headers.set("Set-Cookie", buildSessionCookieHeader(session.token, session.expiresAt));
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
