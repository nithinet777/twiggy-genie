import { NextResponse } from "next/server";
import {
  buildClearSessionCookieHeader,
  deleteSessionByToken,
  SESSION_COOKIE_NAME,
} from "@/services/auth";

export async function POST(req: Request) {
  const cookieHeader = req.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === SESSION_COOKIE_NAME) {
      const token = decodeURIComponent(part.slice(idx + 1).trim());
      if (token) await deleteSessionByToken(token);
    }
  }
  const res = NextResponse.json({ ok: true });
  res.headers.set("Set-Cookie", buildClearSessionCookieHeader());
  return res;
}
