import type { NextConfig } from "next";
import { legacyEventRedirectPaths } from "./src/lib/events/slug-aliases";

const securityHeaders = [
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "X-Frame-Options",
    value: "SAMEORIGIN",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://embed.lu.ma https://luma.com https://*.luma.com",
      "style-src 'self' 'unsafe-inline' https://embed.lu.ma https://luma.com https://*.luma.com",
      "img-src 'self' data: blob: https://images.lumacdn.com https://*.lu.ma https://luma.com https://*.luma.com",
      "font-src 'self' data:",
      "connect-src 'self' https://api.lu.ma https://*.lu.ma https://luma.com https://*.luma.com",
      "frame-src 'self' https://lu.ma https://*.lu.ma https://luma.com https://*.luma.com",
      "frame-ancestors 'self'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  turbopack: {
    root: process.cwd(),
  },
  images: {
    dangerouslyAllowSVG: true,
    contentDispositionType: "inline",
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
  async redirects() {
    return legacyEventRedirectPaths().map((redirect) => ({
      ...redirect,
      permanent: true,
    }));
  },
};

export default nextConfig;
