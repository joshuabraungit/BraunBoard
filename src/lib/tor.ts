// Is this visitor on a Tor exit? Used by the sign-in bot filter.
// The list is kept in memory, not in Next's fetch cache: once a cached copy is an hour old, Next
// refreshes it in the background without our timeout or try/catch, and a failed refresh made the
// whole sign-in action fail.

const HOUR = 3600_000;
let list: { ips: Set<string>; at: number } | null = null;

/** Never throws. If the list can't be fetched, use the last one we had, or assume not. */
export async function isTor(ip: string): Promise<boolean> {
  if (!ip) return false;
  if (!list || Date.now() - list.at > HOUR) {
    try {
      const r = await fetch("https://check.torproject.org/torbulkexitlist", { cache: "no-store", signal: AbortSignal.timeout(2000) });
      if (r.ok) list = { ips: new Set((await r.text()).split("\n").map((l) => l.trim())), at: Date.now() };
    } catch {
      // Keep the old list.
    }
  }
  return list?.ips.has(ip) ?? false;
}
