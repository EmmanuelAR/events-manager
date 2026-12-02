import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/**
 * Arma la lista Going de Luma para Vercel.
 *
 * Uso:
 *   node scripts/luma-going.mjs invitados.csv
 *   node scripts/luma-going.mjs invitados.csv --slug tu-slug
 *
 * Lee el CSV exportado de Luma, deja approval_status approved,
 * normaliza el correo (trim + minúsculas), quita duplicados
 * y escribe LUMA_GOING_EMAILS y los hashes SHA-256.
 * No subas el CSV, los correos ni los hashes al repositorio.
 */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

export function isValidEmail(email) {
  const normalized = normalizeEmail(email);
  return normalized.length <= 254 && EMAIL_PATTERN.test(normalized);
}

export function sha256Hex(email) {
  return createHash("sha256").update(normalizeEmail(email), "utf8").digest("hex");
}

export function parseCsv(text) {
  const input = String(text).replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];

    if (inQuotes) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }

    if (char === ",") {
      row.push(field);
      field = "";
      continue;
    }

    if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index += 1;
      row.push(field);
      field = "";
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      continue;
    }

    field += char;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }

  return rows;
}

export function approvedEmails(csvText) {
  const rows = parseCsv(csvText);
  if (rows.length === 0) {
    throw new Error("El CSV está vacío.");
  }

  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const emailIndex = header.indexOf("email");
  const statusIndex = header.indexOf("approval_status");
  if (emailIndex < 0 || statusIndex < 0) {
    throw new Error(
      "El CSV tiene que incluir las columnas email y approval_status.",
    );
  }

  const emails = [];
  const seen = new Set();
  let skipped = 0;

  for (const row of rows.slice(1)) {
    const status = (row[statusIndex] ?? "").trim().toLowerCase();
    const email = normalizeEmail(row[emailIndex] ?? "");
    if (status !== "approved" || !isValidEmail(email) || seen.has(email)) {
      skipped += 1;
      continue;
    }
    seen.add(email);
    emails.push(email);
  }

  return { emails, skipped };
}

export function formatForVercel(emails, options = {}) {
  const slug = String(options.slug ?? "").trim();
  const hashes = emails.map((email) => sha256Hex(email));
  const emailValue = slug
    ? JSON.stringify({ [slug]: emails })
    : emails.join(",");
  const hashValue = slug
    ? JSON.stringify({ [slug]: hashes })
    : hashes.join(",");

  return [
    `LUMA_GOING_EMAILS=${emailValue}`,
    `LUMA_GOING_EMAIL_HASHES=${hashValue}`,
    "",
    "# Archivo server-only data/luma-going.hashes (un hash por línea)",
    ...hashes,
    "",
  ].join("\n");
}

function printHelp() {
  console.error(`Uso:
  node scripts/luma-going.mjs <invitados.csv> [--slug tu-slug]

Lee el CSV exportado de Luma, deja solo approval_status approved,
normaliza los correos y escribe la variable para Vercel.

No subas el CSV, los correos ni los hashes al repositorio.`);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    printHelp();
    process.exit(args.length === 0 ? 1 : 0);
  }

  let slug = "";
  const positional = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--slug") {
      slug = args[index + 1] ?? "";
      index += 1;
      continue;
    }
    if (arg.startsWith("--slug=")) {
      slug = arg.slice("--slug=".length);
      continue;
    }
    positional.push(arg);
  }

  const missingSlugValue = args.includes("--slug") && !slug.trim();
  if (positional.length !== 1 || missingSlugValue) {
    printHelp();
    process.exit(1);
  }

  return { csvPath: positional[0], slug: slug.trim() };
}

function isDirectRun() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

function main() {
  const { csvPath, slug } = parseArgs(process.argv);
  let csv;
  try {
    csv = readFileSync(csvPath, "utf8");
  } catch {
    console.error(`No se pudo leer el CSV: ${csvPath}`);
    process.exit(1);
  }

  let parsed;
  try {
    parsed = approvedEmails(csv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "No se pudo leer el CSV.");
    process.exit(1);
  }

  console.error(
    [
      `Correos aprobados: ${parsed.emails.length}`,
      `Descartados: ${parsed.skipped}`,
      "",
      "Pegá UNA sola variable en Vercel → Settings → Environment Variables.",
      "No subas el CSV, los correos ni los hashes al repositorio.",
      "Si no querés guardar correos en claro, usá LUMA_GOING_EMAIL_HASHES",
      "o copiá los hashes a data/luma-going.hashes en el servidor.",
      "Ese archivo no se importa desde el cliente.",
    ].join("\n"),
  );
  process.stdout.write(formatForVercel(parsed.emails, { slug }));
}

if (isDirectRun()) {
  main();
}
