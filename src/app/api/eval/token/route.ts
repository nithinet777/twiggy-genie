import { NextResponse } from "next/server";
import { z } from "zod";
import { DomainError } from "@/domain/types";
import { createEvalUserAndToken } from "@/services/auth";
import { checkRateLimit, getClientIp } from "@/services/rateLimit";
import { handleApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

const evalTokenSchema = z.object({
  diet: z.string().min(1),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().min(1),
  budget: z.number().finite().nonnegative().nullable().optional(),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`eval-token:${ip}`, 240, 60_000);
    if (!rl.allowed) {
      throw new DomainError(
        "RATE_LIMITED",
        "Too many eval token requests.",
        "Wait a few seconds before retrying.",
        429
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = evalTokenSchema.safeParse(body);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_BODY",
        "Invalid request payload for /api/eval/token.",
        "Send JSON {diet, allergens?, city, budget?}.",
        400
      );
    }

    const created = await createEvalUserAndToken({
      diet: parsed.data.diet,
      allergens: parsed.data.allergens,
      city: parsed.data.city,
      budget: parsed.data.budget ?? null,
    });

    return NextResponse.json({ token: created.token }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
