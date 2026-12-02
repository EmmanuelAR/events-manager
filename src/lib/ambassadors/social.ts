import type { AmbassadorSocial } from "./types";

const DISPLAY_ORDER = ["Instagram", "LinkedIn", "X"] as const;

export type ShareSocial = {
  label: string;
  url: string;
  handle: string | null;
};

function rank(label: string) {
  const index = DISPLAY_ORDER.indexOf(label as (typeof DISPLAY_ORDER)[number]);
  return index === -1 ? DISPLAY_ORDER.length : index;
}

function atHandle(url: string): string | null {
  try {
    const slug = new URL(url).pathname.split("/").filter(Boolean).at(-1);
    if (!slug) return null;
    return `@${decodeURIComponent(slug)}`;
  } catch {
    return null;
  }
}

export function shareSocials(socials: AmbassadorSocial[]): ShareSocial[] {
  return socials
    .filter(
      (social) =>
        DISPLAY_ORDER.includes(social.label as (typeof DISPLAY_ORDER)[number]) &&
        social.url.startsWith("https://"),
    )
    .sort((a, b) => rank(a.label) - rank(b.label))
    .map((social) => ({
      label: social.label,
      url: social.url,
      handle: social.label === "LinkedIn" ? null : atHandle(social.url),
    }));
}
