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
  // The hosts are for the pictures on the login and signup pages. Freepik
  // redirects to Magnific.
  "img-src 'self' data: blob: https://img.freepik.com https://img.magnific.com https://assets.weforum.org https://www.nasa.gov https://nationaltoday.com",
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
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "Content-Security-Policy", value: contentSecurityPolicy },
      ],
    },
  ],
};

export default nextConfig;
