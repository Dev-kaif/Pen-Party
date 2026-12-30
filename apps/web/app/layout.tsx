import type { Metadata } from "next";
import "./globals.css";
import { SessionGuard } from "../Component/auth/SessionGuard";
import { ConfirmProvider } from "../Component/confirm/confirm";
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
    <html lang="en">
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
