import crypto from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "ga_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;

function getAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD ?? "").trim();
}

function signPayload(payload: string, secret: string): string {
  return crypto
    .createHmac("sha256", `ga-admin:${secret}`)
    .update(payload)
    .digest("hex");
}

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isAdminConfigured(): boolean {
  return getAdminPassword().length > 0;
}

export function verifyAdminPassword(candidate: string): boolean {
  const expected = getAdminPassword();
  if (!expected) return false;
  return safeEqualText(candidate.trim(), expected);
}

export function createAdminSessionToken(): string {
  const secret = getAdminPassword();
  if (!secret) {
    throw new Error("ADMIN_PASSWORD is not configured.");
  }
  const issuedAt = String(Date.now());
  const sig = signPayload(issuedAt, secret);
  return `${issuedAt}.${sig}`;
}

export function verifyAdminSessionToken(token: string | undefined): boolean {
  const secret = getAdminPassword();
  if (!secret || !token) return false;

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;

  const issuedAt = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!/^\d+$/.test(issuedAt) || !/^[a-f0-9]{64}$/i.test(sig)) {
    return false;
  }

  const ageMs = Date.now() - Number(issuedAt);
  if (ageMs < 0 || ageMs > SESSION_TTL_MS) {
    return false;
  }

  const expectedSig = signPayload(issuedAt, secret);
  return safeEqualText(sig, expectedSig);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminSessionToken(token);
}

export function getAdminCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  };
}
