import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createHash } from "node:crypto";
import { approvedEmails, formatForVercel } from "./luma-going.mjs";

const CSV = [
  "name,email,approval_status",
  '"Pérez, Ana",  Ana@Example.com ,approved',
  '"Pérez, Ana",ana@example.com,approved',
  "Luis,luis@example.com,pending_approval",
  "Sol,sol@example.com,declined",
  "Mal,no-es-correo,approved",
  "Bea,bea@example.com,Approved",
  "",
].join("\n");

test("se queda solo con correos approved, normalizados y sin duplicados", () => {
  const result = approvedEmails(CSV);

  assert.deepEqual(result.emails, ["ana@example.com", "bea@example.com"]);
  assert.equal(result.skipped, 4);
});

test("sin slug arma correos separados por coma", () => {
  const output = formatForVercel(["ana@example.com", "bea@example.com"], {});
  assert.match(output, /^LUMA_GOING_EMAILS=ana@example.com,bea@example.com/m);
  assert.doesNotMatch(output, /"ana@example.com"/);
});

test("arma la variable de Vercel y los hashes SHA-256", () => {
  const emails = ["ana@example.com", "bea@example.com"];
  const output = formatForVercel(emails, { slug: "meetup-prueba" });
  const anaHash = createHash("sha256").update("ana@example.com", "utf8").digest("hex");

  assert.match(output, /LUMA_GOING_EMAILS=/);
  assert.match(output, /"meetup-prueba"/);
  assert.match(output, /ana@example.com/);
  assert.match(output, new RegExp(anaHash));
  assert.doesNotMatch(output, /grok-bot-101/);
});

test("el comando imprime la salida y no corre al importarse", () => {
  const dir = mkdtempSync(join(tmpdir(), "luma-going-"));
  const csvPath = join(dir, "invitados.csv");
  writeFileSync(csvPath, CSV);

  const run = spawnSync(
    process.execPath,
    ["scripts/luma-going.mjs", csvPath, "--slug", "meetup-prueba"],
    { encoding: "utf8" },
  );

  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /LUMA_GOING_EMAIL_HASHES=/);
  assert.match(run.stderr, /No subas/);
  assert.match(run.stdout, /ana@example.com/);
});
