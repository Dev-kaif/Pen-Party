import { logger } from "@repo/backend/logger";

export type EmailSettings = { apiKey: string; from: string; baseUrl: string };

/**
 * Everything these emails can say. Nothing that a visitor typed is ever part
 * of them, not even a name: anyone can enter the address of someone else, and
 * would otherwise choose what we write to that person.
 */
const emails = {
  verify: {
    subject: "Confirm your email for Pen Party",
    title: "Confirm your email",
    text: "One more step and your canvases are ready. This link works for 24 hours.",
    button: "Confirm email",
    ignore:
      "Did you not sign up for Pen Party? Then do not confirm. Someone may have typed your address by mistake.",
  },
  reset: {
    subject: "Choose a new Pen Party password",
    title: "Choose a new password",
    text: "Use this link to set a new password. It works once, for one hour.",
    button: "Choose a password",
    ignore:
      "Did you not ask for this? Then ignore this email. Your password stays as it is.",
  },
  exists: {
    subject: "You already have a Pen Party account",
    title: "You already have an account",
    text: "Someone just tried to sign up with this address, which already has an account. If that was you, log in instead.",
    button: "Log in",
    ignore: "If that was not you, there is nothing you need to do.",
  },
};
export type EmailKind = keyof typeof emails;

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export function renderEmail(kind: EmailKind, url: string) {
  const { subject, title, text, button, ignore } = emails[kind];
  const link = escapeHtml(url);
  return {
    subject,
    text: `${title}\n\n${text}\n\n${button}: ${url}\n\n${ignore}\n\nPen Party`,
    html: `<!doctype html>
<html lang="en">
<body style="margin:0;padding:32px 16px;background:#f7f6f1;color:#111111;font-family:Helvetica,Arial,sans-serif">
<table role="presentation" align="center" width="100%" style="max-width:480px;margin:0 auto;border:3px solid #111111;background:#ffffff"><tr><td style="padding:32px">
<p style="margin:0 0 28px;font-size:18px;font-weight:bold"><span style="background:#ffeb3b;padding:4px 6px">Pen</span> Party</p>
<h1 style="margin:0 0 12px;font-size:28px;line-height:1.15">${title}</h1>
<p style="margin:0 0 24px;font-size:16px;line-height:1.5">${text}</p>
<p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#111111;color:#ffffff;padding:16px 24px;font-size:16px;font-weight:bold;text-decoration:none">${button}</a></p>
<p style="margin:0 0 24px;font-size:13px;line-height:1.5;color:#55554f">Or copy this address into your browser:<br><a href="${link}" style="color:#55554f;word-break:break-all">${link}</a></p>
<p style="margin:0;border-top:1px solid #dddcd6;padding-top:16px;font-size:13px;line-height:1.5;color:#55554f">${ignore}</p>
</td></tr></table>
</body>
</html>`,
  };
}

const ATTEMPTS = 3;

/** Sends it in the background, and tries again when Resend is busy. */
export async function sendEmail(
  { apiKey, from, baseUrl }: EmailSettings,
  kind: EmailKind,
  to: string,
  url: string,
) {
  const body = JSON.stringify({ from, to: [to], ...renderEmail(kind, url) });
  // The same for each attempt, so that it never arrives twice.
  const key = crypto.randomUUID();
  let problem = "";
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (attempt)
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    try {
      const response = await fetch(`${baseUrl}/emails`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) return;
      const details = (await response.json().catch(() => null)) as {
        name?: unknown;
      } | null;
      problem = `${response.status} ${String(details?.name ?? "")}`.trim();
      if (response.status !== 429 && response.status < 500) break;
    } catch (error) {
      problem = error instanceof Error ? error.name : "unknown";
    }
  }
  // Without the address, which does not belong in a log.
  logger.error("email not sent", { kind, problem });
}
