import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const COOKIE_NAME = "hvb_admin";
const SESSION_SECONDS = 30 * 60;

function secret() {
  return process.env.ADMIN_SECRET || "";
}

function signature(payload) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function cookieValue(request) {
  const cookies = request.headers.get("cookie") || "";
  const entry = cookies.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`));
  return entry ? entry.slice(COOKIE_NAME.length + 1) : "";
}

export function isAdminRequest(request) {
  const value = cookieValue(request);
  if (!secret() || !value) return false;

  const [payload, providedSignature] = value.split(".");
  if (!payload || !providedSignature) return false;

  const expectedSignature = signature(payload);
  const provided = Buffer.from(providedSignature);
  const expected = Buffer.from(expectedSignature);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return false;

  const issuedAt = Number(Buffer.from(payload, "base64url").toString("utf8").split(":")[0]);
  return Number.isFinite(issuedAt)
    && issuedAt > Math.floor(Date.now() / 1000) - SESSION_SECONDS
    && issuedAt <= Math.floor(Date.now() / 1000);
}

export function createAdminCookie() {
  if (!secret()) return "";
  const payload = Buffer.from(
    `${Math.floor(Date.now() / 1000)}:${randomBytes(18).toString("base64url")}`,
  ).toString("base64url");
  return `${COOKIE_NAME}=${payload}.${signature(payload)}; Max-Age=${SESSION_SECONDS}; Path=/api; HttpOnly; Secure; SameSite=Strict`;
}

export function clearAdminCookie() {
  return `${COOKIE_NAME}=; Max-Age=0; Path=/api; HttpOnly; Secure; SameSite=Strict`;
}
