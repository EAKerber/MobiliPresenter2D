import { createHash, randomBytes, randomUUID } from "node:crypto";
import { ACCESS_COOKIE_NAME, ACCESS_SCOPE, ACCESS_TTL_SECONDS } from "./constants.mjs";

export { ACCESS_COOKIE_NAME, ACCESS_SCOPE, ACCESS_TTL_SECONDS };

export function createOpaqueToken() {
  return randomBytes(32).toString("base64url");
}

export function hashOpaqueToken(token) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function createId() {
  return randomUUID();
}

export function normalizeRecipientEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  const parts = email.split("@");
  if (email.length > 254 || parts.length !== 2) return null;
  const [local, domain] = parts;
  const labels = domain.split(".");
  // Accept unquoted mailbox addresses only; never pass header syntax to the mail adapter.
  if (!local || local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")
    || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)
    || labels.length < 2 || labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
    || !/^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(labels.at(-1))) return null;
  return email;
}

export function cookieForSession(token, maxAgeSeconds = ACCESS_TTL_SECONDS) {
  const safeMaxAge = Math.max(0, Math.floor(maxAgeSeconds));
  return `${ACCESS_COOKIE_NAME}=${token}; Path=/; Max-Age=${safeMaxAge}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearSessionCookie() {
  return `${ACCESS_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}
