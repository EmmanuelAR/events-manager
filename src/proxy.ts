import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { rewriteLegacyEventPath } from "@/lib/events/slug-aliases";

function toSpanishPath(pathname: string): string {
  let next = pathname;

  while (/^\/en(\/|$)/i.test(next)) {
    next = next.replace(/^\/en/i, "") || "/";
  }

  if (!next.startsWith("/")) next = `/${next}`;
  return rewriteLegacyEventPath(next);
}

export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  const spanishPath = toSpanishPath(url.pathname);
  const hadLang = url.searchParams.has("lang");

  if (spanishPath === url.pathname && !hadLang) {
    return NextResponse.next();
  }

  url.pathname = spanishPath;
  url.searchParams.delete("lang");
  return NextResponse.redirect(url, 308);
}

export const config = {
  matcher: [
    "/en",
    "/en/:path*",
    "/EN",
    "/EN/:path*",
    {
      source: "/((?!_next/static|_next/image|api|assets|favicon.ico).*)",
      has: [{ type: "query", key: "lang" }],
    },
  ],
};
