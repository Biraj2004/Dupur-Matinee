/**
 * Cryptographic installation token & poster signature helpers.
 * Mirrors UnifiedMeta's stateless security architecture:
 * - HKDF-SHA-256 key derivation + AES-256-GCM encrypted `dm1.` tokens (1-year TTL)
 * - Timing-safe SHA-256 validation for optional static operator `INSTALL_TOKEN`
 * - Domain-separated HMAC-SHA-256 signatures for short-lived web poster URLs
 */

export const INSTALL_LIFETIME_SECONDS = 365 * 24 * 60 * 60; // 1 year (31,536,000 s)
export const WEB_POSTER_TTL_SECONDS = 24 * 60 * 60; // 24 hours
export const MAX_INSTALL_TOKEN_LENGTH = 512;

const STATIC_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43,128}$/;
const B64_URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });

const AAD_V1 = TEXT_ENCODER.encode("dupurmatinee:install:v1");
const HKDF_SALT = TEXT_ENCODER.encode("dupurmatinee:hkdf:v1");
const HKDF_INSTALL_INFO = TEXT_ENCODER.encode("dupurmatinee:install:aes-gcm:v1");
const HKDF_POSTER_INFO = TEXT_ENCODER.encode("dupurmatinee:poster:hmac:v1");

export interface DupurSecurityKeys {
  readonly installAesKey: CryptoKey;
  readonly posterHmacKey: CryptoKey;
}

export interface VerifiedInstall {
  readonly tenant: string;
  readonly issuedAt: number;
  readonly expires: number;
  readonly token?: string;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function base64UrlDecode(value: string): Uint8Array | undefined {
  const mod = value.length % 4;
  if (!/^[A-Za-z0-9_-]+$/.test(value) || mod === 1) return undefined;
  const last = B64_URL_ALPHABET.indexOf(value.charAt(value.length - 1));
  if ((mod === 2 && (last & 0x0f) !== 0) || (mod === 3 && (last & 0x03) !== 0)) {
    return undefined;
  }
  const padded = value + "=".repeat((4 - mod) % 4);
  const binary = atob(padded.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (left: BufferSource, right: BufferSource) => boolean;
  };
  if (typeof subtle.timingSafeEqual === "function") {
    return subtle.timingSafeEqual(a, b);
  }
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

const KEY_CACHE = new Map<string, DupurSecurityKeys>();

export async function deriveSecurityKeys(secret?: string): Promise<DupurSecurityKeys | undefined> {
  const trimmed = secret?.trim();
  if (!trimmed || !/^[a-f0-9]{64}$/i.test(trimmed) || /^0{64}$/.test(trimmed)) {
    return undefined;
  }
  const normalized = trimmed.toLowerCase();
  const cached = KEY_CACHE.get(normalized);
  if (cached) {
    return cached;
  }
  const rawBytes = Uint8Array.from(normalized.match(/.{2}/g) ?? [], (hex) => parseInt(hex, 16));
  const masterKey = await crypto.subtle.importKey("raw", rawBytes, "HKDF", false, ["deriveKey"]);
  const [installAesKey, posterHmacKey] = await Promise.all([
    crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: HKDF_SALT, info: HKDF_INSTALL_INFO },
      masterKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    ),
    crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: HKDF_SALT, info: HKDF_POSTER_INFO },
      masterKey,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign", "verify"],
    ),
  ]);
  const derived = { installAesKey, posterHmacKey };
  if (KEY_CACHE.size >= 4) {
    KEY_CACHE.clear();
  }
  KEY_CACHE.set(normalized, derived);
  return derived;
}

export async function mintInstallToken(
  keys: DupurSecurityKeys,
  nowMs: number = Date.now(),
): Promise<{ readonly token: string; readonly install: VerifiedInstall }> {
  const issuedAt = Math.floor(nowMs / 1000);
  const expires = issuedAt + INSTALL_LIFETIME_SECONDS;
  const tenant = crypto.randomUUID();
  const payload = TEXT_ENCODER.encode(
    JSON.stringify({ v: 1, t: tenant, i: issuedAt, e: expires }),
  );

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: AAD_V1 },
      keys.installAesKey,
      payload,
    ),
  );
  const envelope = new Uint8Array(iv.byteLength + ciphertext.byteLength);
  envelope.set(iv, 0);
  envelope.set(ciphertext, iv.byteLength);

  const token = `dm1.${base64UrlEncode(envelope)}`;
  return {
    token,
    install: { tenant, issuedAt, expires, token },
  };
}

export async function verifyInstallToken(
  token: string,
  keys: DupurSecurityKeys,
  nowMs: number = Date.now(),
): Promise<VerifiedInstall | undefined> {
  if (!token.startsWith("dm1.") || token.length < 43 || token.length > MAX_INSTALL_TOKEN_LENGTH) {
    return undefined;
  }
  try {
    const bytes = base64UrlDecode(token.slice(4));
    if (!bytes || bytes.byteLength < 28) return undefined;
    const iv = bytes.slice(0, 12);
    const body = bytes.slice(12);
    const plaintext = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv, additionalData: AAD_V1 },
        keys.installAesKey,
        body,
      ),
    );
    const parsed = JSON.parse(TEXT_DECODER.decode(plaintext)) as Record<string, unknown>;
    const nowSec = nowMs / 1000;
    if (
      parsed.v !== 1 ||
      typeof parsed.t !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(parsed.t) ||
      typeof parsed.i !== "number" ||
      typeof parsed.e !== "number" ||
      parsed.e <= nowSec ||
      parsed.e < parsed.i
    ) {
      return undefined;
    }
    return {
      tenant: parsed.t,
      issuedAt: parsed.i,
      expires: parsed.e,
      token,
    };
  } catch {
    return undefined;
  }
}

export async function authenticatedStaticToken(
  received: string,
  configured: string | undefined,
): Promise<boolean> {
  const token = configured?.trim();
  if (!token || !STATIC_TOKEN_PATTERN.test(token) || !STATIC_TOKEN_PATTERN.test(received)) {
    return false;
  }
  const [receivedDigest, configuredDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", TEXT_ENCODER.encode(received)),
    crypto.subtle.digest("SHA-256", TEXT_ENCODER.encode(token)),
  ]);
  return constantTimeEqual(new Uint8Array(receivedDigest), new Uint8Array(configuredDigest));
}

export async function signPosterId(
  posterHmacKey: CryptoKey,
  id: string,
  nowMs: number = Date.now(),
): Promise<{ readonly exp: number; readonly sig: string }> {
  const exp = Math.floor(nowMs / 1000) + WEB_POSTER_TTL_SECONDS;
  const msg = TEXT_ENCODER.encode(`poster:${id}|${exp}`);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", posterHmacKey, msg));
  return { exp, sig: base64UrlEncode(mac.slice(0, 16)) };
}

export async function verifySignedPoster(
  posterHmacKey: CryptoKey,
  id: string,
  expRaw: string | null,
  sigRaw: string | null,
  nowMs: number = Date.now(),
): Promise<boolean> {
  if (!expRaw || !sigRaw || !/^\d{10,12}$/.test(expRaw)) return false;
  const exp = Number(expRaw);
  if (!Number.isSafeInteger(exp) || exp <= Math.floor(nowMs / 1000)) return false;
  const sigBytes = base64UrlDecode(sigRaw);
  if (!sigBytes || sigBytes.byteLength !== 16) return false;
  const msg = TEXT_ENCODER.encode(`poster:${id}|${exp}`);
  const expectedMac = new Uint8Array(await crypto.subtle.sign("HMAC", posterHmacKey, msg)).slice(0, 16);
  return constantTimeEqual(sigBytes, expectedMac);
}

export function formatIstExpiryTimestamp(expiresUnixSeconds: number): string {
  const istMs = expiresUnixSeconds * 1000 + 330 * 60 * 1000;
  return `${new Date(istMs).toISOString().replace("T", " ").slice(0, 19)} IST`;
}
