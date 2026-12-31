import type { Metadata } from "next";
import "./globals.css";
import { SessionGuard } from "../Component/auth/SessionGuard";
import { ConfirmProvider } from "../Component/confirm/confirm";
import { themeScript } from "../Component/theme/script";
import { QueryProvider } from "../Component/QueryProvider";
import { NotificationProvider } from "../Component/notification/notification";

export const metadata: Metadata = {
  title: { default: "Pen Party", template: "Pen Party — %s" },
  description:
    "A live canvas for planning, sketching and explaining things together.",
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
