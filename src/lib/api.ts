import { NextResponse } from "next/server";
import { DomainError } from "@/domain/types";
import { authenticateRequest, type AuthUser } from "@/services/auth";

export async function requireUser(req: Request): Promise<AuthUser> {
  const user = await authenticateRequest(req);
  if (!user) {
    throw new DomainError(
      "UNAUTHORIZED",
      "Authentication required.",
      "Sign in or send a valid Authorization: Bearer <token> header.",
      401
    );
  }
  return user;
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof DomainError) {
    const res = NextResponse.json(
      { error: err.toPayload(), code: err.code, message: err.message },
      { status: err.httpStatus }
    );
    if (err.httpStatus === 401) {
      res.headers.set("WWW-Authenticate", "Bearer");
    }
    return res;
  }

  console.error("Unhandled API error:", err);
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred.",
        how_to_fix: "Retry the request in a moment.",
      },
    },
    { status: 500 }
  );
}
