import { NextResponse } from "next/server";
import { unlockCredits, checkRateLimitAsync, recordAttempt } from "@/lib/events/credits";
import { getEventBySlug } from "@/lib/events/load";
import { lumaHashesFilePath, readOptionalTextFile } from "@/lib/events/luma-going";
import { canonicalEventSlug } from "@/lib/events/slug-aliases";

export const runtime = "nodejs";

const CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

function jsonResponse(
  data: object,
  status: number,
  extraHeaders?: Record<string, string>,
) {
  return NextResponse.json(data, {
    status,
    headers: { ...CACHE_HEADERS, ...extraHeaders },
  });
}

function getClientIp(request: Request): string {
  const headers = request.headers;

  const realIp = headers.get("x-real-ip");
  if (realIp) return realIp.trim();

  const vercelForwarded = headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) return vercelForwarded.split(",")[0].trim();

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();

  return "unknown";
}

export async function POST(request: Request) {
  const ip = getClientIp(request);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Pedido inválido." }, 400);
  }

  if (
    body === null ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return jsonResponse({ ok: false, error: "Pedido inválido." }, 400);
  }

  const bodyObj = body as Record<string, unknown>;
  const rawSlug = bodyObj.slug;
  const rawCode = bodyObj.code;
  const rawEmail = bodyObj.email;

  if (
    typeof rawSlug !== "string" ||
    typeof rawCode !== "string" ||
    typeof rawEmail !== "string"
  ) {
    return jsonResponse(
      { ok: false, error: "Falta el correo, el código o el evento." },
      400,
    );
  }

  const slug = canonicalEventSlug(rawSlug.trim());
  const code = rawCode;
  const email = rawEmail;

  if (!slug || !code.trim() || !email.trim()) {
    return jsonResponse(
      { ok: false, error: "Falta el correo, el código o el evento." },
      400,
    );
  }

  const rateCheck = await checkRateLimitAsync(ip, slug);
  if (!rateCheck.allowed) {
    return jsonResponse(
      { ok: false, error: "Demasiados intentos. Esperá un rato." },
      429,
      { "Retry-After": String(rateCheck.retryAfterSeconds) },
    );
  }

  const event = await getEventBySlug(slug);
  const result = unlockCredits({
    slug,
    code,
    email,
    eventExists: Boolean(event),
    creditsEnabled: Boolean(event?.creditsEnabled),
    sources: {
      emailsEnv: process.env.LUMA_GOING_EMAILS,
      hashesEnv: process.env.LUMA_GOING_EMAIL_HASHES,
      hashesFile: readOptionalTextFile(lumaHashesFilePath()),
    },
  });

  if (!result.ok) {
    if (result.reason === "rejected") recordAttempt(ip, slug);
    if (result.reason === "config_missing") {
      console.error(`[credits] Faltan variables para el evento: ${slug}`);
    }
    return jsonResponse({ ok: false, error: result.error }, result.status);
  }

  return jsonResponse(
    { ok: true, links: { existing: result.links.existing, new: result.links.new } },
    200,
  );
}
