import type { Metadata } from "next";
import "./globals.css";
import { SessionGuard } from "../Component/auth/SessionGuard";
import { ConfirmProvider } from "../Component/confirm/confirm";
import { themeScript } from "../Component/theme/script";
import { NotificationProvider } from "../Component/notification/notification";

export const metadata: Metadata = {
  title: "SketchWiz",
  description: "AI Powered Canvas",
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
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`text-white `}>
        <NotificationProvider>
          <ConfirmProvider>
            <SessionGuard>{children}</SessionGuard>
          </ConfirmProvider>
        </NotificationProvider>
      </body>
    </html>
  );
}
