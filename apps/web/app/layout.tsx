import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SessionGuard } from "../Component/auth/SessionGuard";
import { ConfirmProvider } from "../Component/confirm/confirm";
import { themeScript } from "../Component/theme/script";
import { QueryProvider } from "../Component/QueryProvider";
import { NotificationProvider } from "../Component/notification/notification";
import {
  sharedAs,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TITLE,
  SITE_URL,
} from "../lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: { default: SITE_NAME, template: `${SITE_NAME} — %s` },
  description: SITE_DESCRIPTION,
  ...sharedAs(SITE_TITLE, SITE_DESCRIPTION),
  // Coordinates and sums on a canvas are not phone numbers.
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#111110" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The script below sets the theme on it before React runs.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: our own fixed script, with nothing from people in it. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`text-white `}>
        <NotificationProvider>
          <ConfirmProvider>
            <QueryProvider>
              <SessionGuard>{children}</SessionGuard>
            </QueryProvider>
          </ConfirmProvider>
        </NotificationProvider>
      </body>
    </html>
  );
}
