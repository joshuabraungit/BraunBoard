import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { PeekerOwl } from "@/components/PeekerOwl";
import { REPORT_COOKIE, REPORT_FROM } from "@/lib/report-gate";
import { getReport } from "./actions";

// Braun Board Job Market Report #2. The landing page teases it; the PDF is behind an email.
// Numbers come from reading all 3,061 live rep postings on Dec 10, 2026 (quote-backed AI read,
// quota and team-result quotes reviewed by hand). Postings change; this page doesn't.

export const metadata: Metadata = {
  alternates: { canonical: "/report/december-2026" },
  title: "Job Market Report, December 2026 · Braun Board",
  description:
    "Braun Board read 3,061 live sales job postings from 738 companies. 60% showed a pay number. 16 gave a dollar quota. Not one said how many reps hit quota.",
};

const INSIDE = [
  ["What 3,061 postings told you about pay", "and how often you get both the base and the commission."],
  ["What changed since October", "fewer pay numbers, more quota numbers, and why."],
  ["The details that decide if the pay is reachable", "quota, ramp, deal size, sales cycle, accelerators, clawbacks."],
  ["The ones that said it", "four postings that told you the quota, the ramp or how the team does."],
  ["Who's hiring", "the companies adding the most sales roles, and what the middle posting pays by role."],
] as const;

export default async function DecemberReport({ searchParams }: { searchParams: Promise<{ report?: string; from?: string }> }) {
  const { report, from } = await searchParams;
  const source = from && REPORT_FROM.has(from) ? from : "report-page";
  const unlocked = (await cookies()).get(REPORT_COOKIE)?.value === "1";
  return (
    <article className="mx-auto max-w-2xl">
      <p className="text-xs font-bold uppercase tracking-wide text-accent">Braun Board Job Market Report · No. 2 · December 2026</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
        3,061 sales jobs. <span className="text-accent">Not one said how many reps hit quota.</span>
      </h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
        Every live SDR, AE and account manager posting on Braun Board, from 738 companies in the US, Canada, the UK and Germany. What they told
        you about pay, what they left out, what changed since October, and who&apos;s still hiring. By Josh Braun, December 10, 2026.
      </p>

      <div className="mt-6 grid grid-cols-3 gap-3">
        {[
          ["60%", "showed a pay number"],
          ["16", "gave a dollar quota (0 in October)"],
          ["0", "said how many reps hit quota"],
        ].map(([n, t]) => (
          <div key={t} className="rounded-xl border border-line bg-surface p-4">
            <p className="text-2xl font-bold tracking-tight">{n}</p>
            <p className="mt-0.5 text-sm text-ink-2">{t}</p>
          </div>
        ))}
      </div>

      <div id="get-report" className="mt-6 scroll-mt-24 rounded-2xl border border-line bg-surface p-5 sm:p-6">
        {unlocked ? (
          <>
            <h2 className="font-bold">{report === "ok" ? "You’re in. Here’s the report." : "Your report"}</h2>
            {/* A plain link, not <Link>, so prefetching never counts as a download. */}
            <a
              href={`/report/december-2026/download?from=${source}`}
              target="_blank"
              rel="nofollow noopener"
              className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-ink px-5 text-sm font-semibold text-white hover:opacity-90"
            >
              Download the report (PDF) →
            </a>
            <p className="mt-2 text-xs text-ink-3">6 pages.</p>
            {report === "ok" && (
              <p className="mt-3 text-sm text-ink-2">Braun&apos;s Picks lands Tuesday morning: sales jobs worth a look, and why.</p>
            )}
          </>
        ) : (
          <>
            <h2 className="font-bold">Get the full report</h2>
            <p className="mt-1 text-[15px] text-ink-2">Tell me where to send things and the PDF&apos;s yours.</p>
            <form action={getReport} className="mt-4 flex flex-col gap-2 sm:flex-row">
              <input type="hidden" name="from" value={source} />
              <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
              <label className="sr-only" htmlFor="report-email">Email</label>
              <input id="report-email" name="email" type="email" required placeholder="you@company.com" className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 py-2.5 text-sm" />
              <button className="rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90">Send me the report</button>
            </form>
            {report === "invalid" && <p className="mt-2 text-sm text-red">That email doesn&apos;t look right. Try again?</p>}
            <p className="mt-2 text-xs text-ink-3">
              Free. You&apos;ll also get Braun&apos;s Picks, 5 sales jobs worth a look every Tuesday. Unsubscribe in one click.
            </p>
          </>
        )}
      </div>

      <section className="mt-10 grid items-center gap-6 sm:grid-cols-[1fr_180px]">
        <div>
          <h2 className="text-xl font-bold tracking-tight">What&apos;s inside</h2>
          <ul className="mt-3 space-y-2.5">
            {INSIDE.map(([t, d]) => (
              <li key={t} className="text-[15px]">
                <span className="font-semibold">{t}:</span> <span className="text-ink-2">{d}</span>
              </li>
            ))}
          </ul>
        </div>
        <PeekerOwl className="hidden w-44 sm:block" />
      </section>

      <p className="mt-10 text-sm text-ink-2">
        Missed the first one?{" "}
        <Link href="/report/october-2026" className="font-semibold text-ink underline underline-offset-2">Read the October report →</Link>
      </p>
    </article>
  );
}
