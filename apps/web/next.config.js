const isDev = process.env.NODE_ENV === "development";

/** Scheme, host and port of an address from the settings. */
function origin(address) {
  try {
    return new URL(address?.trim()).origin;
  } catch {
    return "";
  }
}

/*
 * Limits where pages can load from and send data to, so that a script that
 * does not belong here cannot simply send a personal AI key to its own server.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js starts pages with inline scripts. Only development needs eval.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  [
    "connect-src 'self' data: blob:",
    origin(process.env.NEXT_PUBLIC_BACKEND_URL),
    origin(process.env.NEXT_PUBLIC_WS_URL),
    // People with their own AI key talk to these directly.
    "https://openrouter.ai https://generativelanguage.googleapis.com",
  ].join(" "),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // "standalone" in the Dockerfile: a server with only the files it needs.
  output: process.env.NEXT_OUTPUT,
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "Content-Security-Policy", value: contentSecurityPolicy },
      ],
    },
    // Not for search engines: these belong to people, or carry a secret.
    ...[
      "/Dashboard/:path*",
      "/canvas/:path*",
      "/join/:path*",
      "/auth/:page(forgot|reset|verify)",
    ].map((source) => ({
      source,
      headers: [{ key: "X-Robots-Tag", value: "noindex" }],
    })),
  ],
};

export default nextConfig;
