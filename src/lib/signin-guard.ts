// Keeps bots from using the sign-in form to email strangers ("list bombing").
// Pure checks, so they're easy to test. The server action in app/login/actions.ts runs them.

export type SigninSignals = { email: string; userAgent: string; trap: string; elapsedMs: number; tor: boolean };

export const SIGNIN_PER_IP_HOUR = 10;
export const SIGNIN_SITE_PER_HOUR = 100;
export const MIN_FILL_MS = 1500;

/** Gmail ignores dots, so bots scatter them to reuse one inbox: j.o.h.n.s@gmail.com. */
export function dottedGmail(email: string): boolean {
  const [local = "", domain = ""] = email.trim().toLowerCase().split("@");
  return (domain === "gmail.com" || domain === "googlemail.com") && local.split("+")[0].split(".").length > 3;
}

/** Real browsers never wrap their name in quotes. The bot that hit us did, every time. */
export function botUserAgent(ua: string): boolean {
  const s = ua.trim();
  return !s || /^["']/.test(s) || /headless|phantomjs|python|curl|wget|go-http|node-fetch|axios/i.test(s);
}

/** Why a request looks automated, or null if it looks like a person. */
export function botReason(s: SigninSignals): string | null {
  if (s.trap) return "trap";
  if (botUserAgent(s.userAgent)) return "user-agent";
  if (s.tor) return "tor";
  if (dottedGmail(s.email)) return "dotted-gmail";
  if (!Number.isFinite(s.elapsedMs) || s.elapsedMs < MIN_FILL_MS) return "too-fast";
  return null;
}

export const overLimit = (byIpLastHour: number, siteLastHour: number) =>
  byIpLastHour >= SIGNIN_PER_IP_HOUR || siteLastHour >= SIGNIN_SITE_PER_HOUR;
