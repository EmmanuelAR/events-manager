/**
 * Slugs que ya se compartieron y ahora apuntan al slug canónico.
 * La clave es la ruta vieja; el valor es la ruta pública actual.
 */
export const LEGACY_EVENT_SLUGS = {
  "grok-bot-101": "grok-bot-meetup-san-jose",
} as const;

const LEGACY_EVENT_PATHS = ["", "/bingo"] as const;
const LEGACY_EVENT_PREFIXES = ["", "/en"] as const;

export function canonicalEventSlug(slug: string): string {
  const legacy: Record<string, string> = LEGACY_EVENT_SLUGS;
  return legacy[slug] ?? slug;
}

export function legacySlugsFor(slug: string): string[] {
  const canonical = canonicalEventSlug(slug);
  return Object.entries(LEGACY_EVENT_SLUGS)
    .filter(([, target]) => target === canonical)
    .map(([legacy]) => legacy);
}

/** Reescribe `/eventos/<slug-viejo>` y sus subrutas al slug canónico. */
export function rewriteLegacyEventPath(pathname: string): string {
  const match = pathname.match(/^\/eventos\/([^/]+)(\/.*)?$/);
  if (!match) return pathname;

  const slug = match[1];
  const rest = match[2] ?? "";
  const next = canonicalEventSlug(slug);
  if (next === slug) return pathname;
  return `/eventos/${next}${rest}`;
}

export function legacyEventRedirectPaths(): { source: string; destination: string }[] {
  return Object.entries(LEGACY_EVENT_SLUGS).flatMap(([from, to]) =>
    LEGACY_EVENT_PREFIXES.flatMap((prefix) =>
      LEGACY_EVENT_PATHS.map((suffix) => ({
        source: `${prefix}/eventos/${from}${suffix}`,
        destination: `/eventos/${to}${suffix}`,
      })),
    ),
  );
}
