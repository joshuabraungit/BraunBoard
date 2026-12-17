"use server";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { adminClient } from "@/lib/supabase/admin";
import { serverClient } from "@/lib/supabase/server";
import { isEmail } from "@/lib/picks-subscribe";
import { botReason, overLimit } from "@/lib/signin-guard";

export type SendLinkResult = "sent" | "blocked" | "error";

/** Is this a Tor exit? List is cached for an hour. If it can't be fetched, assume not. */
async function isTor(ip: string): Promise<boolean> {
  if (!ip) return false;
  try {
    const r = await fetch("https://check.torproject.org/torbulkexitlist", { next: { revalidate: 3600 }, signal: AbortSignal.timeout(2000) });
    return r.ok && (await r.text()).split("\n").some((l) => l.trim() === ip);
  } catch {
    return false;
  }
}

export async function sendSigninLink(input: { email: string; callback: string; trap: string; elapsedMs: number }): Promise<SendLinkResult> {
  const email = String(input?.email ?? "").trim().toLowerCase();
  if (!isEmail(email)) return "error";
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const why = botReason({
    email,
    userAgent: h.get("user-agent") ?? "",
    trap: String(input.trap ?? ""),
    elapsedMs: Number(input.elapsedMs),
    tor: await isTor(ip),
  });
  if (why) {
    console.warn(`[signin] blocked: ${why}`);
    return "blocked";
  }

  try {
    const db = adminClient();
    const ipHash = createHash("sha256").update(`signin:${ip || "unknown"}`).digest("hex").slice(0, 32);
    const since = new Date(Date.now() - 3600_000).toISOString();
    const [byIp, site] = await Promise.all([
      db.from("signin_requests").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", since),
      db.from("signin_requests").select("id", { count: "exact", head: true }).gte("created_at", since),
    ]);
    if (byIp.error || site.error) throw byIp.error ?? site.error;
    if (overLimit(byIp.count ?? 0, site.count ?? 0)) {
      console.warn("[signin] blocked: rate limit");
      return "blocked";
    }
    // The database only lets a new email account in if this row exists (migration 0075).
    const { error: logged } = await db.from("signin_requests").insert({ email, ip_hash: ipHash });
    if (logged) throw logged;
    // Supabase checks the callback against its own allowlist, so a made-up address goes nowhere.
    const { error } = await (await serverClient()).auth.signInWithOtp({ email, options: { emailRedirectTo: String(input.callback) } });
    if (error) throw error;
    return "sent";
  } catch (e) {
    console.error("[signin] couldn't send link:", e instanceof Error ? e.message : e);
    return "error";
  }
}
