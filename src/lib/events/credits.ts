import { timingSafeEqual } from "node:crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { checkGoingEmail, isValidEmail } from "./luma-going.ts";
import type { GoingSources } from "./luma-going.ts";
import { canonicalEventSlug, legacySlugsFor } from "./slug-aliases.ts";
import type { CreditsLinks } from "./types";

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 5;

type AttemptRecord = {
  count: number;
  firstAttempt: number;
};

const rateLimitStore = new Map<string, AttemptRecord>();

function getRateLimitKey(ip: string, slug: string): string {
  return `${ip}:${slug}`;
}

function getUpstashUrl(): string | undefined {
  return process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
}

function getUpstashToken(): string | undefined {
  return process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
}

function createUpstashLimiter(): Ratelimit | null {
  const url = getUpstashUrl();
  const token = getUpstashToken();

  if (url && token) {
    try {
      const redis = new Redis({ url, token });
      return new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(RATE_LIMIT_MAX_ATTEMPTS, "10 m"),
        analytics: false,
        prefix: "credits-rl",
      });
    } catch {
      return null;
    }
  }
  return null;
}

const upstashLimiter = createUpstashLimiter();

export async function checkRateLimitAsync(
  ip: string,
  slug: string,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const key = getRateLimitKey(ip, slug);

  if (upstashLimiter) {
    const result = await upstashLimiter.limit(key);
    if (!result.success) {
      const retryAfterSeconds = Math.ceil((result.reset - Date.now()) / 1000);
      return { allowed: false, retryAfterSeconds: Math.max(retryAfterSeconds, 1) };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  return checkRateLimit(ip, slug);
}

export function checkRateLimit(
  ip: string,
  slug: string,
): { allowed: boolean; retryAfterSeconds: number } {
  const key = getRateLimitKey(ip, slug);
  const now = Date.now();
  const record = rateLimitStore.get(key);

  if (!record) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const elapsed = now - record.firstAttempt;
  if (elapsed >= RATE_LIMIT_WINDOW_MS) {
    rateLimitStore.delete(key);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (record.count >= RATE_LIMIT_MAX_ATTEMPTS) {
    const remaining = RATE_LIMIT_WINDOW_MS - elapsed;
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(remaining / 1000),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordAttempt(ip: string, slug: string): void {
  if (upstashLimiter) {
    return;
  }

  const key = getRateLimitKey(ip, slug);
  const now = Date.now();
  const existing = rateLimitStore.get(key);

  if (!existing || now - existing.firstAttempt >= RATE_LIMIT_WINDOW_MS) {
    rateLimitStore.set(key, { count: 1, firstAttempt: now });
  } else {
    existing.count += 1;
  }
}

function envKey(slug: string, suffix: string): string {
  const normalized = slug.replace(/-/g, "_").toUpperCase();
  return `CREDITS_${normalized}_${suffix}`;
}

/**
 * El slug público puede cambiar sin renombrar variables en Vercel.
 * Primero se lee CREDITS_<SLUG_ACTUAL>_*. Si falta, se prueban los
 * slugs anteriores de ese mismo evento (por ejemplo grok-bot-101).
 */
function lookupCreditEnv(
  slug: string,
  suffix: string,
): { key: string; value: string | undefined } {
  const canonical = canonicalEventSlug(slug);
  const keys = [canonical, ...legacySlugsFor(canonical)].map((candidate) =>
    envKey(candidate, suffix),
  );

  for (const key of keys) {
    const value = process.env[key];
    if (value) return { key, value };
  }

  return { key: keys[0] ?? envKey(slug, suffix), value: undefined };
}

function safeEqual(a: string, b: string): boolean {
  const normalizedA = a.trim().toLowerCase().replace(/\s+/g, "");
  const normalizedB = b.trim().toLowerCase().replace(/\s+/g, "");

  const left = Buffer.from(normalizedA);
  const right = Buffer.from(normalizedB);

  if (left.length !== right.length) {
    const maxLen = Math.max(left.length, right.length);
    const paddedLeft = Buffer.alloc(maxLen, 0);
    const paddedRight = Buffer.alloc(maxLen, 0);
    left.copy(paddedLeft);
    right.copy(paddedRight);
    timingSafeEqual(paddedLeft, paddedRight);
    return false;
  }

  return timingSafeEqual(left, right);
}

type CreditsConfig = {
  code: string;
  links: CreditsLinks;
};

export function getCreditsLinks(slug: string): CreditsLinks | null {
  const existing = lookupCreditEnv(slug, "LINK_EXISTING");
  const next = lookupCreditEnv(slug, "LINK_NEW");

  if (!existing.value || !next.value) {
    return null;
  }

  return { existing: existing.value, new: next.value };
}

function getCreditsConfig(slug: string): CreditsConfig | null {
  const code = lookupCreditEnv(slug, "CODE");
  const existing = lookupCreditEnv(slug, "LINK_EXISTING");
  const next = lookupCreditEnv(slug, "LINK_NEW");
  const links = getCreditsLinks(slug);

  if (!code.value || !links) {
    if (!code.value) console.error(`[credits] Missing env: ${code.key}`);
    if (!existing.value) console.error(`[credits] Missing env: ${existing.key}`);
    if (!next.value) console.error(`[credits] Missing env: ${next.key}`);
    return null;
  }

  return { code: code.value, links };
}

const MISSING_FACTORS = "Falta el correo, el código o el evento.";
const INVALID_EMAIL = "Ingresá un correo válido.";
const NO_CREDITS = "Este evento no tiene créditos activos.";
const UNAVAILABLE = "Los créditos no están disponibles ahora.";
const REJECTED = "El correo o el código no coinciden.";

export type UnlockCreditsInput = {
  slug: unknown;
  code: unknown;
  email: unknown;
  sources: GoingSources;
  eventExists: boolean;
  creditsEnabled: boolean;
};

export type UnlockCreditsResult =
  | { ok: true; links: CreditsLinks }
  | {
      ok: false;
      status: number;
      error: string;
      reason:
        | "missing_fields"
        | "invalid_email"
        | "no_credits"
        | "config_missing"
        | "rejected";
    };

/**
 * Paso 2: el correo tiene que seguir en Going y el código tiene que
 * coincidir. Los links salen solo si los dos pasan. Si falta la lista,
 * el código o alguno de los links, no devuelve nada.
 */
export function unlockCredits(input: UnlockCreditsInput): UnlockCreditsResult {
  if (
    typeof input.slug !== "string" ||
    typeof input.code !== "string" ||
    typeof input.email !== "string"
  ) {
    return {
      ok: false,
      status: 400,
      error: MISSING_FACTORS,
      reason: "missing_fields",
    };
  }

  const slug = canonicalEventSlug(input.slug.trim());
  const code = input.code;
  const email = input.email;

  if (!slug || !code.trim() || !email.trim()) {
    return {
      ok: false,
      status: 400,
      error: MISSING_FACTORS,
      reason: "missing_fields",
    };
  }

  if (!isValidEmail(email)) {
    return {
      ok: false,
      status: 400,
      error: INVALID_EMAIL,
      reason: "invalid_email",
    };
  }

  if (!input.eventExists || !input.creditsEnabled) {
    return { ok: false, status: 404, error: NO_CREDITS, reason: "no_credits" };
  }

  const config = getCreditsConfig(slug);
  const going = checkGoingEmail(slug, email, input.sources);

  if (!config || !going.configured) {
    return {
      ok: false,
      status: 503,
      error: UNAVAILABLE,
      reason: "config_missing",
    };
  }

  const codeOk = safeEqual(code, config.code);
  if (!going.match || !codeOk) {
    return { ok: false, status: 401, error: REJECTED, reason: "rejected" };
  }

  return {
    ok: true,
    links: { existing: config.links.existing, new: config.links.new },
  };
}
