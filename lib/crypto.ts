import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";

export const newId = (n = 9) => randomBytes(n).toString("base64url");
export const orderRef = (prefix = "ORD") => `${prefix}${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${randomBytes(4).toString("hex").toUpperCase()}`;

/** Indian-script and full-width digits (૧૨૩, १२३, １２３) → 123: phone keyboards in Gujarati/Hindi type these in web password boxes. */
const DIGIT_ZEROS = [0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0xff10];
export const asciiDigits = (s: string) => s.replace(/\p{Nd}/gu, (ch) => {
  const cp = ch.codePointAt(0)!, z = DIGIT_ZEROS.find((b) => cp >= b && cp <= b + 9);
  return z === undefined ? ch : String(cp - z);
});

export function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(asciiDigits(pw), salt, 64).toString("hex")}`;
}

export function verifyPassword(pw: string, stored?: string): boolean {
  // Normalised first (how new hashes are made); raw as fallback for any hash made before normalising.
  const n = asciiDigits(pw);
  return checkHash(n, stored) || (n !== pw && checkHash(pw, stored));
}

/** Same as verifyPassword but off the event loop: use it on request paths so a burst of logins can't stall the server. */
export async function verifyPasswordAsync(pw: string, stored?: string): Promise<boolean> {
  const n = asciiDigits(pw);
  return (await checkHashAsync(n, stored)) || (n !== pw && (await checkHashAsync(pw, stored)));
}

function checkHashAsync(pw: string, stored?: string) {
  const [salt, hash] = stored?.includes(":") ? stored.split(":") : [];
  if (!salt || !hash) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    try {
      scrypt(pw, Buffer.from(salt, "hex"), 64, (err, b) => {
        const a = Buffer.from(hash, "hex");
        resolve(!err && a.length === b.length && timingSafeEqual(a, b));
      });
    } catch { resolve(false); }
  });
}

function checkHash(pw: string, stored?: string) {
  if (!stored || !stored.includes(":")) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  try {
    const a = Buffer.from(hash, "hex");
    const b = scryptSync(pw, Buffer.from(salt, "hex"), 64);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/** Meta's appsecret_proof: HMAC-SHA256 of the access token keyed with the app secret, as hex. */
export const appSecretProof = (token: string, secret: string) => createHmac("sha256", secret).update(token).digest("hex");
export const hmac = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("base64url");

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/* Refresh tokens are kept encrypted (AES-256-GCM); the key comes from YT_TOKEN_KEY or SESSION_SECRET. */
const key = (secret: string) => createHash("sha256").update(`yt-token:${secret}`).digest();

export function sealToken(plain: string, secret: string): string {
  if (!secret) throw new Error("Set SESSION_SECRET (or YT_TOKEN_KEY) before connecting YouTube");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(secret), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** Empty string when the token was sealed with another key or was changed. */
export function openToken(sealed: string, secret: string): string {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !data || !secret) return "";
  try {
    const d = createDecipheriv("aes-256-gcm", key(secret), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
  } catch {
    return "";
  }
}
