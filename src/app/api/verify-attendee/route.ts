import { NextResponse } from "next/server";
import { checkRateLimitAsync, getCreditsLinks, recordAttempt } from "@/lib/events/credits";
import { getEventBySlug } from "@/lib/events/load";
import { canonicalEventSlug } from "@/lib/events/slug-aliases";
import {
  NOT_ON_LIST_MESSAGE,
  isValidEmail,
  lumaHashesFilePath,
  readOptionalTextFile,
  verifyAttendee,
} from "@/lib/events/luma-going";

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

  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ ok: false, error: "Pedido inválido." }, 400);
  }

  const bodyObj = body as Record<string, unknown>;
  const rawSlug = bodyObj.slug;
  const rawEmail = bodyObj.email;

  if (typeof rawSlug !== "string" || typeof rawEmail !== "string") {
    return jsonResponse(
      { ok: false, error: "Falta el correo o el evento." },
      400,
    );
  }

  const slug = canonicalEventSlug(rawSlug.trim());
  if (!slug || !rawEmail.trim()) {
    return jsonResponse(
      { ok: false, error: "Falta el correo o el evento." },
      400,
    );
  }

  if (!isValidEmail(rawEmail)) {
    return jsonResponse({ ok: false, error: "Ingresá un correo válido." }, 400);
  }

  const rateKey = `${slug}:luma`;
  const rateCheck = await checkRateLimitAsync(ip, rateKey);
  if (!rateCheck.allowed) {
    return jsonResponse(
      { ok: false, error: "Demasiados intentos. Esperá un rato." },
      429,
      { "Retry-After": String(rateCheck.retryAfterSeconds) },
    );
  }

  const event = await getEventBySlug(slug);
  const links = event?.creditsEnabled ? getCreditsLinks(slug) : null;
  if (event?.creditsEnabled && !links) {
    console.error(`[luma] Faltan los links de créditos para el evento: ${slug}`);
  }

  const result = verifyAttendee({
    email: rawEmail,
    slug,
    eventExists: Boolean(event),
    creditsEnabled: Boolean(event?.creditsEnabled),
    sources: {
      emailsEnv: process.env.LUMA_GOING_EMAILS,
      hashesEnv: process.env.LUMA_GOING_EMAIL_HASHES,
      hashesFile: readOptionalTextFile(lumaHashesFilePath()),
    },
    links,
  });

  if (!result.ok) {
    if (result.error === NOT_ON_LIST_MESSAGE) {
      recordAttempt(ip, rateKey);
    }
    return jsonResponse({ ok: false, error: result.error }, result.status);
  }

  return jsonResponse({ ok: true, links: result.links }, 200);
}
