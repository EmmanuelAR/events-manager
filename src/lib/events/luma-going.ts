import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { canonicalEventSlug, legacySlugsFor } from "./slug-aliases.ts";

/**
 * Lista Going de Luma. Solo servidor: usa node:fs y no debe importarse
 * desde componentes cliente. No incluye correos ni links de créditos.
 */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/;
const MAX_HASH_FILE_BYTES = 1_000_000;

export const NOT_ON_LIST_MESSAGE =
  "No encontramos ese correo en la lista de confirmados de Luma. Revisá que sea el mismo con el que te registraste o hablá con el staff.";

const UNAVAILABLE = "Los créditos no están disponibles ahora.";
const INVALID_EMAIL = "Ingresá un correo válido.";
const MISSING_FIELDS = "Falta el correo o el evento.";
const NO_CREDITS = "Este evento no tiene créditos activos.";

export type GoingSources = {
  emailsEnv?: string | null;
  hashesEnv?: string | null;
  hashesFile?: string | null;
};

export type VerifyAttendeeInput = {
  email: unknown;
  slug: unknown;
  eventExists: boolean;
  creditsEnabled: boolean;
  sources: GoingSources;
};

export type VerifyAttendeeResult =
  | { ok: true }
  | { ok: false; status: number; error: string };

export type GoingCheck = {
  configured: boolean;
  match: boolean;
};

type ParsedList =
  | { state: "missing" }
  | { state: "invalid" }
  | { state: "global"; values: string[] }
  | { state: "by-slug"; values: Map<string, string[]> };

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return normalized.length <= 254 && EMAIL_PATTERN.test(normalized);
}

export function hashEmail(email: string): string {
  return createHash("sha256").update(normalizeEmail(email), "utf8").digest("hex");
}

export function lumaHashesFilePath(): string {
  return path.join(process.cwd(), "data", "luma-going.hashes");
}

export function readOptionalTextFile(filePath: string): string | undefined {
  try {
    if (!existsSync(filePath)) return undefined;
    const stat = statSync(filePath);
    if (!stat.isFile() || stat.size > MAX_HASH_FILE_BYTES) {
      console.error("[luma] El archivo de hashes no se puede usar.");
      return undefined;
    }
    return readFileSync(filePath, "utf8");
  } catch {
    console.error("[luma] No se pudo leer el archivo de hashes.");
    return undefined;
  }
}

function splitTokens(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function parseConfiguredList(raw: string | null | undefined): ParsedList {
  if (raw == null) return { state: "missing" };
  const trimmed = raw.trim();
  if (!trimmed) return { state: "missing" };

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return {
          state: "global",
          values: parsed.filter((item): item is string => typeof item === "string"),
        };
      }
      if (parsed && typeof parsed === "object") {
        const values = new Map<string, string[]>();
        for (const [key, value] of Object.entries(parsed)) {
          const slug = key.trim();
          if (!slug) continue;
          if (typeof value === "string") {
            values.set(slug, splitTokens(value));
          } else if (Array.isArray(value)) {
            values.set(
              slug,
              value.filter((item): item is string => typeof item === "string"),
            );
          }
        }
        return { state: "by-slug", values };
      }
      return { state: "invalid" };
    } catch {
      return { state: "invalid" };
    }
  }

  return { state: "global", values: splitTokens(trimmed) };
}

function valuesForSlug(
  parsed: ParsedList,
  slug: string,
): { applies: boolean; values: string[] } {
  if (parsed.state === "missing" || parsed.state === "invalid") {
    return { applies: false, values: [] };
  }
  if (parsed.state === "global") {
    return { applies: true, values: parsed.values };
  }
  if (!parsed.values.has(slug)) return { applies: false, values: [] };
  return { applies: true, values: parsed.values.get(slug) ?? [] };
}

function hashesForSlug(slug: string, sources: GoingSources): {
  configured: boolean;
  hashes: string[];
} {
  const emailList = parseConfiguredList(sources.emailsEnv);
  const hashEnvList = parseConfiguredList(sources.hashesEnv);
  const hashFileList = parseConfiguredList(sources.hashesFile);
  const parts = [emailList, hashEnvList, hashFileList].map((list) =>
    valuesForSlug(list, slug),
  );
  const hashes = new Set<string>();

  for (const value of parts[0]?.values ?? []) {
    const normalized = normalizeEmail(value);
    if (!isValidEmail(normalized)) continue;
    hashes.add(hashEmail(normalized));
  }

  for (const value of [...(parts[1]?.values ?? []), ...(parts[2]?.values ?? [])]) {
    const normalized = value.trim().toLowerCase();
    if (!HASH_PATTERN.test(normalized)) continue;
    hashes.add(normalized);
  }

  return {
    configured: parts.some((part) => part.applies),
    hashes: [...hashes],
  };
}

function hashesMatch(candidate: string, hashes: string[]): boolean {
  const left = Buffer.from(candidate, "hex");
  let found = false;

  for (const hash of hashes) {
    const right = Buffer.from(hash, "hex");
    if (left.length === 0 || left.length !== right.length) continue;
    if (timingSafeEqual(left, right)) found = true;
  }

  return found;
}

/**
 * Confirma si el correo está en la lista Going del evento.
 * También mira el slug anterior (grok-bot-101 → grok-bot-meetup-san-jose).
 * No devuelve links ni correos.
 */
export function checkGoingEmail(
  slug: string,
  email: string,
  sources: GoingSources,
): GoingCheck {
  const canonical = canonicalEventSlug(slug.trim());
  const slugs = [...new Set([canonical, ...legacySlugsFor(canonical)])];
  const hashes = new Set<string>();
  let configured = false;

  for (const candidate of slugs) {
    const list = hashesForSlug(candidate, sources);
    if (!list.configured) continue;
    configured = true;
    for (const hash of list.hashes) hashes.add(hash);
  }

  if (!configured) return { configured: false, match: false };

  return {
    configured: true,
    match: hashesMatch(hashEmail(email), [...hashes]),
  };
}

export function verifyAttendee(input: VerifyAttendeeInput): VerifyAttendeeResult {
  if (typeof input.email !== "string" || typeof input.slug !== "string") {
    return { ok: false, status: 400, error: MISSING_FIELDS };
  }

  const slug = input.slug.trim();
  if (!slug || !input.email.trim()) {
    return { ok: false, status: 400, error: MISSING_FIELDS };
  }

  if (!isValidEmail(input.email)) {
    return { ok: false, status: 400, error: INVALID_EMAIL };
  }

  if (!input.eventExists || !input.creditsEnabled) {
    return { ok: false, status: 404, error: NO_CREDITS };
  }

  const going = checkGoingEmail(slug, input.email, input.sources);
  if (!going.configured) {
    return { ok: false, status: 503, error: UNAVAILABLE };
  }

  if (!going.match) {
    return { ok: false, status: 200, error: NOT_ON_LIST_MESSAGE };
  }

  return { ok: true };
}
