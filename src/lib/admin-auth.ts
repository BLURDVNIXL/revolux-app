import crypto from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "rvx_admin_session";
export const ADMIN_COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // 7 jours

function getAdminPin(): string {
  return (process.env.ADMIN_PIN || "2026").trim();
}

function getSigningSecret(): string {
  // Dérive un secret serveur stable même sans variable supplémentaire dédiée
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY || "revolux-local-dev-secret";
  return crypto.createHash("sha256").update(`${base}::${getAdminPin()}`).digest("hex");
}

export function verifyPin(inputPin: string): boolean {
  const expected = Buffer.from(getAdminPin(), "utf-8");
  const candidate = Buffer.from((inputPin || "").trim(), "utf-8");
  if (expected.length !== candidate.length) {
    // Compare quand même deux buffers de taille égale pour limiter les fuites de timing
    crypto.timingSafeEqual(expected, Buffer.alloc(expected.length));
    return false;
  }
  return crypto.timingSafeEqual(expected, candidate);
}

export function createSessionToken(): string {
  const payload = Buffer.from(
    JSON.stringify({ role: "admin", exp: Date.now() + ADMIN_COOKIE_MAX_AGE * 1000 })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");

  const a = Buffer.from(sig, "utf-8");
  const b = Buffer.from(expectedSig, "utf-8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8")) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === "admin" && typeof decoded.exp === "number" && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function shouldUseSecureCookie(request: Request): boolean {
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto === "https";
  return request.url.startsWith("https://");
}
