import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { unlockCredits, type UnlockCreditsInput } from "./credits.ts";
import { getEventBySlug } from "./load.ts";
import { verifyAttendee } from "./luma-going.ts";

const EXISTING = "https://credits.example/existing";
const NEXT = "https://credits.example/new";

function hashEmail(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase(), "utf8").digest("hex");
}

function assertNoLinks(result: unknown) {
  const json = JSON.stringify(result);
  assert.equal(json.includes("credits.example"), false);
  assert.equal(json.includes('"links"'), false);
}

function envKeys(slug: string) {
  const normalized = slug.replace(/-/g, "_").toUpperCase();
  return {
    code: `CREDITS_${normalized}_CODE`,
    existing: `CREDITS_${normalized}_LINK_EXISTING`,
    next: `CREDITS_${normalized}_LINK_NEW`,
  };
}

function withEnv(
  values: Record<string, string | undefined>,
  run: () => void,
) {
  const previous = Object.fromEntries(
    Object.keys(values).map((key) => [key, process.env[key]]),
  );

  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }

  try {
    run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function configuredInput(
  overrides: Partial<UnlockCreditsInput> = {},
): UnlockCreditsInput {
  return {
    slug: "meetup-prueba",
    code: "codigo-ok",
    email: "ana@example.com",
    sources: { emailsEnv: "ana@example.com" },
    eventExists: true,
    creditsEnabled: true,
    ...overrides,
  };
}

test("el paso 2 devuelve links solo si el correo Going y el código coinciden", () => {
  const keys = envKeys("meetup-prueba");
  withEnv(
    {
      [keys.code]: "codigo-ok",
      [keys.existing]: EXISTING,
      [keys.next]: NEXT,
    },
    () => {
      const step1 = verifyAttendee({
        email: "  Ana@Example.com ",
        slug: "meetup-prueba",
        eventExists: true,
        creditsEnabled: true,
        sources: { emailsEnv: "ana@example.com" },
      });
      const step2 = unlockCredits(
        configuredInput({ email: "  Ana@Example.com ", code: "  Codigo-OK " }),
      );

      assert.deepEqual(step1, { ok: true });
      assert.equal("links" in step1, false);
      assert.deepEqual(step2, {
        ok: true,
        links: { existing: EXISTING, new: NEXT },
      });
      assert.equal(JSON.stringify(step2).includes("ana@example.com"), false);
    },
  );
});

test("falla cerrado si falta el correo, el código o cualquiera de los dos no coincide", () => {
  const keys = envKeys("meetup-factores");
  withEnv(
    {
      [keys.code]: "codigo-ok",
      [keys.existing]: EXISTING,
      [keys.next]: NEXT,
    },
    () => {
      const cases: UnlockCreditsInput[] = [
        configuredInput({
          slug: "meetup-factores",
          email: "",
          code: "codigo-ok",
        }),
        configuredInput({
          slug: "meetup-factores",
          email: "ana@example.com",
          code: "   ",
        }),
        configuredInput({
          slug: "meetup-factores",
          email: undefined,
          code: "codigo-ok",
        }),
        configuredInput({
          slug: "meetup-factores",
          email: "ana@example.com",
          code: undefined,
        }),
        configuredInput({
          slug: "meetup-factores",
          email: "ana@example.com",
          code: "otro-codigo",
        }),
        configuredInput({
          slug: "meetup-factores",
          email: "otra@example.com",
          code: "codigo-ok",
        }),
        configuredInput({
          slug: "meetup-factores",
          email: "no-es-correo",
          code: "codigo-ok",
        }),
      ];

      for (const input of cases) {
        const result = unlockCredits(input);
        assert.equal(result.ok, false);
        assertNoLinks(result);
      }
    },
  );
});

test("falla cerrado si falta la lista Going, el código o alguno de los links", () => {
  const keys = envKeys("meetup-config");
  const ready = {
    [keys.code]: "codigo-ok",
    [keys.existing]: EXISTING,
    [keys.next]: NEXT,
  };

  withEnv({ ...ready, [keys.code]: undefined }, () => {
    const result = unlockCredits(
      configuredInput({ slug: "meetup-config", sources: { emailsEnv: "ana@example.com" } }),
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 503);
    assertNoLinks(result);
  });

  withEnv({ ...ready, [keys.existing]: undefined }, () => {
    const result = unlockCredits(configuredInput({ slug: "meetup-config" }));
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 503);
    assertNoLinks(result);
  });

  withEnv(ready, () => {
    const result = unlockCredits(
      configuredInput({ slug: "meetup-config", sources: {} }),
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 503);
    assertNoLinks(result);
  });

  withEnv(ready, () => {
    const result = unlockCredits(
      configuredInput({ slug: "meetup-config", creditsEnabled: false }),
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 404);
    assertNoLinks(result);
  });
});

test("el paso 2 acepta el hash Going y normaliza el código con timingSafeEqual", () => {
  const keys = envKeys("meetup-hash");
  withEnv(
    {
      [keys.code]: "codigo secreto",
      [keys.existing]: EXISTING,
      [keys.next]: NEXT,
    },
    () => {
      const result = unlockCredits(
        configuredInput({
          slug: "meetup-hash",
          code: "  Codigo   Secreto ",
          sources: { hashesEnv: hashEmail("ana@example.com").toUpperCase() },
        }),
      );

      assert.deepEqual(result, {
        ok: true,
        links: { existing: EXISTING, new: NEXT },
      });
    },
  );
});

test("grok-bot-101 sirve de alias para el código y los links del meetup", () => {
  const keys = [
    "CREDITS_GROK_BOT_MEETUP_SAN_JOSE_CODE",
    "CREDITS_GROK_BOT_MEETUP_SAN_JOSE_LINK_EXISTING",
    "CREDITS_GROK_BOT_MEETUP_SAN_JOSE_LINK_NEW",
    "CREDITS_GROK_BOT_101_CODE",
    "CREDITS_GROK_BOT_101_LINK_EXISTING",
    "CREDITS_GROK_BOT_101_LINK_NEW",
  ];

  withEnv(
    {
      [keys[0]]: undefined,
      [keys[1]]: undefined,
      [keys[2]]: undefined,
      [keys[3]]: "codigo-viejo",
      [keys[4]]: "https://credits.example/old-existing",
      [keys[5]]: "https://credits.example/old-new",
    },
    () => {
      const legacyLinks = {
        existing: "https://credits.example/old-existing",
        new: "https://credits.example/old-new",
      };
      const fromMeetup = unlockCredits(
        configuredInput({ slug: "grok-bot-meetup-san-jose", code: "codigo-viejo" }),
      );
      const fromAlias = unlockCredits(
        configuredInput({ slug: "grok-bot-101", code: "Codigo-Viejo" }),
      );
      const emailOnly = unlockCredits(
        configuredInput({
          slug: "grok-bot-101",
          code: "codigo-viejo",
          email: "intruso@example.com",
        }),
      );

      assert.deepEqual(fromMeetup, { ok: true, links: legacyLinks });
      assert.deepEqual(fromAlias, { ok: true, links: legacyLinks });
      assert.equal(emailOnly.ok, false);
      assertNoLinks(emailOnly);
    },
  );

  withEnv(
    {
      [keys[0]]: "codigo-nuevo",
      [keys[1]]: EXISTING,
      [keys[2]]: NEXT,
      [keys[3]]: "codigo-viejo",
      [keys[4]]: "https://credits.example/old-existing",
      [keys[5]]: "https://credits.example/old-new",
    },
    () => {
      const preferred = unlockCredits(
        configuredInput({ slug: "grok-bot-meetup-san-jose", code: "codigo-nuevo" }),
      );
      const legacyCode = unlockCredits(
        configuredInput({ slug: "grok-bot-meetup-san-jose", code: "codigo-viejo" }),
      );

      assert.deepEqual(preferred, {
        ok: true,
        links: { existing: EXISTING, new: NEXT },
      });
      assert.equal(legacyCode.ok, false);
      assertNoLinks(legacyCode);
    },
  );
});

test("ningún endpoint devuelve links con un solo factor", () => {
  const verifySource = readFileSync(
    fileURLToPath(new URL("../../app/api/verify-attendee/route.ts", import.meta.url)),
    "utf8",
  );
  const unlockSource = readFileSync(
    fileURLToPath(new URL("../../app/api/credits/unlock/route.ts", import.meta.url)),
    "utf8",
  );

  assert.equal(verifySource.includes("links"), false);
  assert.match(verifySource, /ok:\s*true/);
  assert.match(unlockSource, /rawEmail/);
  assert.match(unlockSource, /email/);
  assert.doesNotMatch(unlockSource, /unlockCredits\(\s*slug\s*,\s*code\s*\)/);

  const keys = envKeys("meetup-bypass");
  withEnv(
    {
      [keys.code]: "codigo-ok",
      [keys.existing]: EXISTING,
      [keys.next]: NEXT,
    },
    () => {
      const emailOnly = verifyAttendee({
        email: "ana@example.com",
        slug: "meetup-bypass",
        eventExists: true,
        creditsEnabled: true,
        sources: { emailsEnv: "ana@example.com" },
      });
      const codeOnly = unlockCredits(
        configuredInput({
          slug: "meetup-bypass",
          email: "ana@example.com",
          code: "codigo-ok",
          sources: {},
        }),
      );
      const wrongEmail = unlockCredits(
        configuredInput({
          slug: "meetup-bypass",
          email: "no-esta@example.com",
          code: "codigo-ok",
        }),
      );

      assert.deepEqual(emailOnly, { ok: true });
      assert.equal("links" in emailOnly, false);
      assert.equal(codeOnly.ok, false);
      assert.equal(wrongEmail.ok, false);
      assertNoLinks(emailOnly);
      assertNoLinks(codeOnly);
      assertNoLinks(wrongEmail);
    },
  );
});

test("el meetup de San José finalizado no entrega links de créditos", async () => {
  const event = await getEventBySlug("grok-bot-meetup-san-jose");
  assert.ok(event);
  assert.equal(event.status, "past");
  assert.equal(event.creditsEnabled, false);
  assert.equal(event.wifiPassword, undefined);

  const raw = readFileSync(
    fileURLToPath(
      new URL("../../../content/events/grok-bot-meetup-san-jose.json", import.meta.url),
    ),
    "utf8",
  );
  assert.equal(raw.includes("wifiPassword"), false);
  assert.equal(raw.includes("canjear"), false);
  assert.equal(raw.includes("Reclamar"), false);
  assert.equal(raw.includes("Cupo limitado"), false);
  assert.equal(/registrate/i.test(raw), false);

  const keys = envKeys("grok-bot-meetup-san-jose");
  const legacy = envKeys("grok-bot-101");
  withEnv(
    {
      [keys.code]: "codigo-secreto",
      [keys.existing]: EXISTING,
      [keys.next]: NEXT,
      [legacy.code]: "codigo-viejo",
      [legacy.existing]: EXISTING,
      [legacy.next]: NEXT,
    },
    () => {
      for (const slug of ["grok-bot-meetup-san-jose", "grok-bot-101"]) {
        const unlocked = unlockCredits(
          configuredInput({
            slug,
            code: "codigo-secreto",
            creditsEnabled: event.creditsEnabled,
          }),
        );
        assert.equal(unlocked.ok, false);
        if (!unlocked.ok) {
          assert.equal(unlocked.status, 404);
          assert.equal(unlocked.reason, "no_credits");
        }
        assertNoLinks(unlocked);

        const verified = verifyAttendee({
          email: "ana@example.com",
          slug,
          eventExists: true,
          creditsEnabled: event.creditsEnabled,
          sources: { emailsEnv: "ana@example.com" },
        });
        assert.equal(verified.ok, false);
        if (!verified.ok) assert.equal(verified.status, 404);
        assertNoLinks(verified);
      }
    },
  );
});
