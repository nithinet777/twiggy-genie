import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { addresses, apiTokens, profiles, sessions, users } from "@/db/schema";
import { normalizeAllergens } from "@/domain/allergens";
import { CITY_CENTROIDS } from "@/domain/config";
import {
  DomainError,
  normalizeCity,
  normalizeDiet,
  type City,
  type Diet,
} from "@/domain/types";

const scryptAsync = promisify(scrypt);

export const SESSION_COOKIE_NAME = "twiggy_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  isEval: boolean;
}

export interface UserProfileView {
  userId: string;
  email: string;
  name: string;
  diet: Diet;
  allergens: string[];
  city: City;
  defaultBudgetPaise: number | null;
  defaultAddress: {
    id: string;
    label: string;
    line1: string;
    city: string;
    lat: number;
    lng: number;
  } | null;
}

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(12).toString("base64url")}`;
}

export function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  const storedBuf = Buffer.from(hexKey, "hex");
  if (derived.length !== storedBuf.length) return false;
  return timingSafeEqual(derived, storedBuf);
}

export function generateBearerToken(): string {
  return randomBytes(32).toString("base64url");
}

export async function createApiToken(
  userId: string,
  name = "MCP token"
): Promise<{ id: string; token: string; tokenPrefix: string; name: string }> {
  const db = await getDb();
  const token = generateBearerToken();
  const tokenHash = sha256Hex(token);
  const tokenPrefix = token.slice(0, 8);
  const id = newId("tok");
  await db.insert(apiTokens).values({
    id,
    userId,
    name: name.slice(0, 60).trim() || "MCP token",
    tokenHash,
    tokenPrefix,
  });
  return { id, token, tokenPrefix, name };
}

export async function listApiTokens(userId: string) {
  const db = await getDb();
  return db
    .select({
      id: apiTokens.id,
      name: apiTokens.name,
      tokenPrefix: apiTokens.tokenPrefix,
      revokedAt: apiTokens.revokedAt,
      lastUsedAt: apiTokens.lastUsedAt,
      createdAt: apiTokens.createdAt,
    })
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt));
}

export async function revokeApiToken(userId: string, tokenId: string): Promise<boolean> {
  const db = await getDb();
  const updated = await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt)))
    .returning({ id: apiTokens.id });
  return updated.length > 0;
}

export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const db = await getDb();
  const token = generateBearerToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(sessions).values({
    id: newId("ses"),
    userId,
    tokenHash: sha256Hex(token),
    expiresAt,
  });
  return { token, expiresAt };
}

export async function deleteSessionByToken(token: string): Promise<void> {
  const db = await getDb();
  await db.delete(sessions).where(eq(sessions.tokenHash, sha256Hex(token)));
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header) return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== "bearer") return null;
  const token = parts[1]?.trim();
  return token && token.length >= 16 ? token : null;
}

export async function authenticateBearerToken(req: Request): Promise<AuthUser | null> {
  const token = extractBearerToken(req);
  if (!token) return null;
  const db = await getDb();
  const hash = sha256Hex(token);

  const rows = await db
    .select({
      tokenId: apiTokens.id,
      userId: users.id,
      email: users.email,
      name: users.name,
      isEval: users.isEval,
    })
    .from(apiTokens)
    .innerJoin(users, eq(apiTokens.userId, users.id))
    .where(and(eq(apiTokens.tokenHash, hash), isNull(apiTokens.revokedAt)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  await db
    .update(apiTokens)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiTokens.id, row.tokenId));

  return {
    id: row.userId,
    email: row.email,
    name: row.name,
    isEval: row.isEval,
  };
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const piece of cookieHeader.split(";")) {
    const idx = piece.indexOf("=");
    if (idx === -1) continue;
    const key = piece.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(piece.slice(idx + 1).trim());
    }
  }
  return null;
}

export async function authenticateSessionCookie(req: Request): Promise<AuthUser | null> {
  const token = parseCookieHeader(req.headers.get("cookie"), SESSION_COOKIE_NAME);
  if (!token) return null;
  return authenticateSessionToken(token);
}

export async function authenticateSessionToken(token: string): Promise<AuthUser | null> {
  const db = await getDb();
  const hash = sha256Hex(token);
  const rows = await db
    .select({
      userId: users.id,
      email: users.email,
      name: users.name,
      isEval: users.isEval,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, hash), gt(sessions.expiresAt, new Date())))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return {
    id: row.userId,
    email: row.email,
    name: row.name,
    isEval: row.isEval,
  };
}

export async function authenticateRequest(req: Request): Promise<AuthUser | null> {
  const bearer = await authenticateBearerToken(req);
  if (bearer) return bearer;
  return authenticateSessionCookie(req);
}

export async function signupUser(input: {
  email: string;
  password: string;
  name: string;
  city?: string;
  diet?: string;
  allergens?: string[];
  defaultBudgetRupees?: number | null;
  line1?: string;
}): Promise<AuthUser> {
  const db = await getDb();
  const email = input.email.trim().toLowerCase();
  if (!email.includes("@")) {
    throw new DomainError("INVALID_EMAIL", "Enter a valid email address.", "Provide an email containing @.", 400);
  }
  if (input.password.length < 6) {
    throw new DomainError("WEAK_PASSWORD", "Password must be at least 6 characters.", "Choose a longer password.", 400);
  }

  const city = normalizeCity(input.city ?? "Bengaluru");
  if (!city) {
    throw new DomainError(
      "INVALID_CITY",
      `Unsupported city "${input.city}".`,
      "Use one of: Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, Pune.",
      400
    );
  }

  const diet = normalizeDiet(input.diet ?? "veg");
  if (!diet) {
    throw new DomainError(
      "INVALID_DIET",
      `Unsupported diet "${input.diet}".`,
      "Use one of: jain, veg, eggetarian, nonveg.",
      400
    );
  }

  const algNorm = normalizeAllergens(input.allergens ?? []);
  if (algNorm.unknown.length > 0) {
    throw new DomainError(
      "INVALID_ALLERGEN",
      `Unrecognised allergen(s): ${algNorm.unknown.join(", ")}.`,
      "Use canonical allergens such as peanut, dairy, gluten, soy, tree_nut, egg, shellfish.",
      400
    );
  }

  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing.length > 0) {
    throw new DomainError("EMAIL_EXISTS", "An account with this email already exists.", "Log in instead.", 409);
  }

  const userId = newId("usr");
  const passwordHash = await hashPassword(input.password);
  const coords = CITY_CENTROIDS[city];

  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: userId,
      email,
      name: input.name.trim().slice(0, 80) || "Foodie",
      passwordHash,
      isEval: false,
    });
    await tx.insert(profiles).values({
      userId,
      diet,
      allergens: algNorm.known,
      city,
      defaultBudgetPaise:
        input.defaultBudgetRupees != null
          ? Math.max(0, Math.round(input.defaultBudgetRupees * 100))
          : null,
    });
    await tx.insert(addresses).values({
      id: newId("addr"),
      userId,
      label: "Home",
      line1: (input.line1?.trim() || `${city} Central`).slice(0, 160),
      city,
      lat: coords.lat,
      lng: coords.lng,
      isDefault: true,
    });
  });

  return { id: userId, email, name: input.name.trim() || "Foodie", isEval: false };
}

export async function verifyLoginCredentials(
  emailRaw: string,
  password: string
): Promise<AuthUser | null> {
  const db = await getDb();
  const email = emailRaw.trim().toLowerCase();
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  const user = rows[0];
  if (!user) return null;
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return null;
  return { id: user.id, email: user.email, name: user.name, isEval: user.isEval };
}

export async function ensureDemoUser(): Promise<AuthUser> {
  const email = "demo@twiggy-genie.local";
  const db = await getDb();
  const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing[0]) {
    return {
      id: existing[0].id,
      email: existing[0].email,
      name: existing[0].name,
      isEval: false,
    };
  }
  return signupUser({
    email,
    password: "TwiggyDemoUser!2026",
    name: "Asha (Demo)",
    city: "Bengaluru",
    diet: "veg",
    allergens: ["peanut"],
    defaultBudgetRupees: 400,
    line1: "Indiranagar 100 Feet Road, Bengaluru",
  });
}

/**
 * Implements the grading contract for POST /api/eval/token.
 * Creates a fresh isolated user + profile + default city address + bearer token.
 */
export async function createEvalUserAndToken(input: {
  diet: string;
  allergens?: string[];
  city: string;
  budget?: number | null;
}): Promise<{ userId: string; token: string; profile: { diet: Diet; allergens: string[]; city: City; budgetRupees: number | null } }> {
  const diet = normalizeDiet(input.diet);
  if (!diet) {
    throw new DomainError(
      "INVALID_DIET",
      `Unsupported diet "${input.diet}".`,
      "Use one of: jain, veg, eggetarian, nonveg.",
      400
    );
  }
  const city = normalizeCity(input.city);
  if (!city) {
    throw new DomainError(
      "INVALID_CITY",
      `Unsupported city "${input.city}".`,
      "Use one of: Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, Pune.",
      400
    );
  }
  const algNorm = normalizeAllergens(input.allergens ?? []);
  if (algNorm.unknown.length > 0) {
    throw new DomainError(
      "INVALID_ALLERGEN",
      `Unrecognised allergen(s): ${algNorm.unknown.join(", ")}.`,
      "Use canonical allergens: peanut, dairy, gluten, soy, tree_nut, egg, shellfish.",
      400
    );
  }
  if (input.budget != null && (!Number.isFinite(input.budget) || input.budget < 0)) {
    throw new DomainError(
      "INVALID_BUDGET",
      "Budget must be a non-negative number in rupees.",
      "Pass a positive number or omit budget.",
      400
    );
  }

  const db = await getDb();
  const userId = newId("eval");
  const email = `${userId}@eval.twiggy-genie.local`;
  const passwordHash = await hashPassword(randomBytes(24).toString("base64url"));
  const coords = CITY_CENTROIDS[city];
  const token = generateBearerToken();

  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: userId,
      email,
      name: `Eval User (${city})`,
      passwordHash,
      isEval: true,
    });
    await tx.insert(profiles).values({
      userId,
      diet,
      allergens: algNorm.known,
      city,
      defaultBudgetPaise:
        input.budget != null ? Math.round(input.budget * 100) : null,
    });
    await tx.insert(addresses).values({
      id: newId("addr"),
      userId,
      label: "Eval Address",
      line1: `${city} City Center`,
      city,
      lat: coords.lat,
      lng: coords.lng,
      isDefault: true,
    });
    await tx.insert(apiTokens).values({
      id: newId("tok"),
      userId,
      name: "Eval bearer token",
      tokenHash: sha256Hex(token),
      tokenPrefix: token.slice(0, 8),
    });
  });

  return {
    userId,
    token,
    profile: {
      diet,
      allergens: algNorm.known,
      city,
      budgetRupees: input.budget ?? null,
    },
  };
}

export async function getUserProfile(userId: string): Promise<UserProfileView> {
  const db = await getDb();
  const rows = await db
    .select({
      userId: users.id,
      email: users.email,
      name: users.name,
      diet: profiles.diet,
      allergens: profiles.allergens,
      city: profiles.city,
      defaultBudgetPaise: profiles.defaultBudgetPaise,
    })
    .from(users)
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);

  const row = rows[0];
  if (!row) {
    throw new DomainError("PROFILE_NOT_FOUND", "User profile not found.", "Sign in again.", 404);
  }

  const addrRows = await db
    .select()
    .from(addresses)
    .where(eq(addresses.userId, userId))
    .orderBy(desc(addresses.isDefault), desc(addresses.createdAt))
    .limit(1);

  const addr = addrRows[0] ?? null;

  return {
    userId: row.userId,
    email: row.email,
    name: row.name,
    diet: (normalizeDiet(row.diet) ?? "veg") as Diet,
    allergens: row.allergens ?? [],
    city: (normalizeCity(row.city) ?? "Bengaluru") as City,
    defaultBudgetPaise: row.defaultBudgetPaise ?? null,
    defaultAddress: addr
      ? {
          id: addr.id,
          label: addr.label,
          line1: addr.line1,
          city: addr.city,
          lat: addr.lat,
          lng: addr.lng,
        }
      : null,
  };
}

export async function updateUserProfile(
  userId: string,
  input: {
    name?: string;
    diet?: string;
    allergens?: string[];
    city?: string;
    defaultBudgetRupees?: number | null;
    line1?: string;
  }
): Promise<UserProfileView> {
  const db = await getDb();
  const current = await getUserProfile(userId);

  const nextDiet = input.diet !== undefined ? normalizeDiet(input.diet) : current.diet;
  if (!nextDiet) {
    throw new DomainError("INVALID_DIET", `Unsupported diet "${input.diet}".`, "Use jain, veg, eggetarian, or nonveg.", 400);
  }

  const nextCity = input.city !== undefined ? normalizeCity(input.city) : current.city;
  if (!nextCity) {
    throw new DomainError("INVALID_CITY", `Unsupported city "${input.city}".`, "Use one of the 6 supported cities.", 400);
  }

  let nextAllergens = current.allergens;
  if (input.allergens !== undefined) {
    const algNorm = normalizeAllergens(input.allergens);
    if (algNorm.unknown.length > 0) {
      throw new DomainError(
        "INVALID_ALLERGEN",
        `Unrecognised allergen(s): ${algNorm.unknown.join(", ")}.`,
        "Use canonical allergens such as peanut, dairy, gluten, soy, tree_nut, egg, shellfish.",
        400
      );
    }
    nextAllergens = algNorm.known;
  }

  const nextBudgetPaise =
    input.defaultBudgetRupees === undefined
      ? current.defaultBudgetPaise
      : input.defaultBudgetRupees === null
        ? null
        : Math.max(0, Math.round(input.defaultBudgetRupees * 100));

  await db.transaction(async (tx) => {
    if (input.name !== undefined && input.name.trim()) {
      await tx
        .update(users)
        .set({ name: input.name.trim().slice(0, 80) })
        .where(eq(users.id, userId));
    }
    await tx
      .update(profiles)
      .set({
        diet: nextDiet,
        allergens: nextAllergens,
        city: nextCity,
        defaultBudgetPaise: nextBudgetPaise,
        updatedAt: new Date(),
      })
      .where(eq(profiles.userId, userId));

    if (input.line1 !== undefined || input.city !== undefined) {
      const coords = CITY_CENTROIDS[nextCity];
      if (current.defaultAddress) {
        await tx
          .update(addresses)
          .set({
            city: nextCity,
            line1: (input.line1?.trim() || current.defaultAddress.line1).slice(0, 160),
            lat: coords.lat,
            lng: coords.lng,
          })
          .where(and(eq(addresses.id, current.defaultAddress.id), eq(addresses.userId, userId)));
      } else {
        await tx.insert(addresses).values({
          id: newId("addr"),
          userId,
          label: "Home",
          line1: (input.line1?.trim() || `${nextCity} Central`).slice(0, 160),
          city: nextCity,
          lat: coords.lat,
          lng: coords.lng,
          isDefault: true,
        });
      }
    }
  });

  return getUserProfile(userId);
}

export async function getUserAddresses(userId: string) {
  const db = await getDb();
  return db
    .select()
    .from(addresses)
    .where(eq(addresses.userId, userId))
    .orderBy(desc(addresses.isDefault), desc(addresses.createdAt));
}

export function buildSessionCookieHeader(token: string, expiresAt: Date): string {
  const isProd = process.env.NODE_ENV === "production";
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Expires=${expiresAt.toUTCString()}`,
  ];
  if (isProd) parts.push("Secure");
  return parts.join("; ");
}

export function buildClearSessionCookieHeader(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
