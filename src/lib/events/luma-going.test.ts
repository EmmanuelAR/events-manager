import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { getCreditsLinks } from "./credits.ts";
import { canonicalEventSlug } from "./slug-aliases.ts";
import { verifyAttendee } from "./luma-going.ts";

const NOT_FOUND =
  "No encontramos ese correo en la lista de confirmados de Luma. Revisá que sea el mismo con el que te registraste o hablá con el staff.";

function hashEmail(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase(), "utf8").digest("hex");
}

function baseInput(
  overrides: Partial<Parameters<typeof verifyAttendee>[0]> = {},
) {
  return {
    email: "ana@example.com",
    slug: "meetup-prueba",
    eventExists: true,
    creditsEnabled: true,
    sources: {},
    ...overrides,
  };
}

test("rechaza un correo que no está en la lista y no devuelve links", () => {
  const result = verifyAttendee(
    baseInput({
      email: "otra@example.com",
      sources: { emailsEnv: "ana@example.com" },
    }),
  );

  assert.deepEqual(result, { ok: false, status: 200, error: NOT_FOUND });
  assert.equal("links" in result, false);
});

test("el paso 1 acepta el correo con mayúsculas y espacios y no devuelve links", () => {
  const result = verifyAttendee(
    baseInput({
      email: "  Ana@Example.com  ",
      sources: { emailsEnv: "ana@example.com" },
    }),
  );

  assert.deepEqual(result, { ok: true });
  assert.equal("links" in result, false);
  assert.equal(JSON.stringify(result).includes("http"), false);
});

test("acepta correos separados por coma o salto de línea", () => {
  const result = verifyAttendee(
    baseInput({
      email: "sol@example.com",
      sources: { emailsEnv: "ana@example.com, luis@example.com\nsol@example.com" },
    }),
  );

  assert.equal(result.ok, true);
  assert.equal("links" in result, false);
});

test("el JSON por slug no habilita el correo en otro evento", () => {
  const emailsEnv = JSON.stringify({
    "evento-a": ["ana@example.com"],
    "evento-b": ["luis@example.com"],
  });

  const wrongEvent = verifyAttendee(
    baseInput({
      slug: "evento-b",
      email: "ana@example.com",
      sources: { emailsEnv },
    }),
  );
  const rightEvent = verifyAttendee(
    baseInput({
      slug: "evento-a",
      email: "  ANA@example.com ",
      sources: { emailsEnv },
    }),
  );

  assert.equal(wrongEvent.ok, false);
  if (!wrongEvent.ok) assert.equal(wrongEvent.error, NOT_FOUND);
  assert.equal("links" in wrongEvent, false);
  assert.deepEqual(rightEvent, { ok: true });
  assert.equal("links" in rightEvent, false);
});

test("acepta un hash SHA-256 y también el archivo de hashes", () => {
  const hash = hashEmail("ana@example.com");
  const fromEnv = verifyAttendee(
    baseInput({
      sources: { hashesEnv: hash.toUpperCase() },
    }),
  );
  const fromFile = verifyAttendee(
    baseInput({
      email: "bea@example.com",
      sources: {
        hashesFile: `# comentario\n${hashEmail("bea@example.com")}\n`,
      },
    }),
  );

  assert.deepEqual(fromEnv, { ok: true });
  assert.deepEqual(fromFile, { ok: true });
  assert.equal(JSON.stringify(fromEnv).includes("http"), false);
  assert.equal(JSON.stringify(fromFile).includes("http"), false);
});

test("en producción no libera links si no hay lista configurada", () => {
  const env = process.env as Record<string, string | undefined>;
  const previous = env.NODE_ENV;
  env.NODE_ENV = "production";

  try {
    const result = verifyAttendee(
      baseInput({
        email: "test@example.com",
        sources: {},
      }),
    );

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 503);
      assert.equal(result.error.includes("No encontramos"), false);
    }
    assert.equal(JSON.stringify(result).includes("credits.example"), false);
    assert.equal(JSON.stringify(result).includes("test@example.com"), false);
  } finally {
    env.NODE_ENV = previous;
  }
});

test("un JSON inválido no abre la lista", () => {
  const result = verifyAttendee(
    baseInput({
      sources: { emailsEnv: "{esto-no-es-json" },
    }),
  );

  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 503);
  assert.equal(JSON.stringify(result).includes("credits.example"), false);
});

test("el paso 1 confirma el correo Going y no devuelve links", () => {
  const result = verifyAttendee(
    baseInput({
      sources: { emailsEnv: "ana@example.com" },
    }),
  );

  assert.deepEqual(result, { ok: true });
  assert.equal("links" in result, false);
  assert.equal(JSON.stringify(result).includes("example.com"), false);
});

test("la lista Going del alias grok-bot-101 confirma el meetup y no devuelve links", () => {
  const emailsEnv = JSON.stringify({
    "grok-bot-101": ["ana@example.com"],
  });

  const meetup = verifyAttendee(
    baseInput({
      slug: "grok-bot-meetup-san-jose",
      email: "  ANA@example.com ",
      sources: { emailsEnv },
    }),
  );
  const legacy = verifyAttendee(
    baseInput({
      slug: "grok-bot-101",
      sources: { emailsEnv },
    }),
  );
  const other = verifyAttendee(
    baseInput({
      slug: "otro-evento",
      sources: { emailsEnv },
    }),
  );

  assert.deepEqual(meetup, { ok: true });
  assert.deepEqual(legacy, { ok: true });
  assert.equal("links" in meetup, false);
  assert.equal(other.ok, false);
  assert.equal(JSON.stringify(other).includes("http"), false);
});

test("rechaza un correo con formato inválido", () => {
  const result = verifyAttendee(
    baseInput({
      email: "no-es-un-correo",
      sources: { emailsEnv: "ana@example.com" },
    }),
  );

  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 400);
});

test("no consulta la lista si el evento no tiene créditos", () => {
  const result = verifyAttendee(
    baseInput({
      creditsEnabled: false,
      sources: { emailsEnv: "ana@example.com" },
    }),
  );

  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 404);
  assert.equal(JSON.stringify(result).includes("credits.example"), false);
});

test("getCreditsLinks usa el slug del evento y no un slug fijo", () => {
  const slug = "evento-de-prueba";
  const existingKey = "CREDITS_EVENTO_DE_PRUEBA_LINK_EXISTING";
  const newKey = "CREDITS_EVENTO_DE_PRUEBA_LINK_NEW";
  const previousExisting = process.env[existingKey];
  const previousNew = process.env[newKey];

  process.env[existingKey] = "https://credits.example/slug-existing";
  process.env[newKey] = "https://credits.example/slug-new";

  try {
    assert.deepEqual(getCreditsLinks(slug), {
      existing: "https://credits.example/slug-existing",
      new: "https://credits.example/slug-new",
    });
    assert.equal(getCreditsLinks("otro-evento-sin-config"), null);
  } finally {
    if (previousExisting === undefined) delete process.env[existingKey];
    else process.env[existingKey] = previousExisting;
    if (previousNew === undefined) delete process.env[newKey];
    else process.env[newKey] = previousNew;
  }
});

test("el meetup lee sus links y, si faltan, usa el alias grok-bot-101", () => {
  const keys = [
    "CREDITS_GROK_BOT_MEETUP_SAN_JOSE_LINK_EXISTING",
    "CREDITS_GROK_BOT_MEETUP_SAN_JOSE_LINK_NEW",
    "CREDITS_GROK_BOT_101_LINK_EXISTING",
    "CREDITS_GROK_BOT_101_LINK_NEW",
  ] as const;
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

  for (const key of keys) delete process.env[key];
  process.env.CREDITS_GROK_BOT_101_LINK_EXISTING = "https://credits.example/old-existing";
  process.env.CREDITS_GROK_BOT_101_LINK_NEW = "https://credits.example/old-new";

  const legacyLinks = {
    existing: "https://credits.example/old-existing",
    new: "https://credits.example/old-new",
  };

  try {
    assert.equal(canonicalEventSlug("grok-bot-101"), "grok-bot-meetup-san-jose");
    assert.deepEqual(getCreditsLinks("grok-bot-meetup-san-jose"), legacyLinks);
    assert.deepEqual(getCreditsLinks("grok-bot-101"), legacyLinks);

    process.env.CREDITS_GROK_BOT_MEETUP_SAN_JOSE_LINK_EXISTING =
      "https://credits.example/meetup-existing";
    process.env.CREDITS_GROK_BOT_MEETUP_SAN_JOSE_LINK_NEW =
      "https://credits.example/meetup-new";

    const meetupLinks = {
      existing: "https://credits.example/meetup-existing",
      new: "https://credits.example/meetup-new",
    };
    assert.deepEqual(getCreditsLinks("grok-bot-meetup-san-jose"), meetupLinks);
    assert.deepEqual(getCreditsLinks("grok-bot-101"), meetupLinks);
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
