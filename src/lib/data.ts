// Read-side queries for pages. Falls back to sample data when Supabase isn't
// configured, so the UI can be developed before the database exists.

import { unstable_cache } from "next/cache";
import { isSupabaseConfigured, publicClient } from "./supabase/server";
import { SAMPLE_COMPANIES, SAMPLE_JOBS } from "./sample-data";
import type { RemoteType, RoleFamily, SalesMotion, SalesSegment, SelfSourcingLevel, Seniority } from "./ingest/types";
import type { Disclosures } from "./ingest/extract";
import type { Attainment } from "./attainment";
import type { TextHits } from "./match";

export interface JobView {
  id: string;
  slug: string;
  title_raw: string;
  role_family: RoleFamily;
  seniority: Seniority;
  sales_segment: SalesSegment;
  sales_motion: SalesMotion;
  self_sourcing_level: SelfSourcingLevel;
  customer_segment: SalesSegment;
  remote_type: RemoteType;
  location_raw: string | null;
  city: string | null;
  state: string | null;
  salary_min: number | null;
  salary_max: number | null;
  ote_min: number | null;
  ote_max: number | null;
  summary: string | null;
  description_raw: string | null;
  disclosures: Partial<Disclosures>;
  /** Red / green flag codes, see lib/flags.ts */
  flags?: string[];
  /** "USD", "CAD", "GBP" or "EUR" when pay is published. */
  currency?: string | null;
  /** Quota attainment the posting states about its team, if any. */
  attainment?: Attainment | null;
  /** Who the rep sells to and the customers' industry, as the posting states them (job page only). */
  buyer?: string | null;
  buyer_quote?: string | null;
  industry?: string | null;
  industry_quote?: string | null;
  /** Null until the AI has read the posting for the buyer. */
  buyer_checked_at?: string | null;
  /** Where the job is open: any of "US", "CA", "UK", "DE". */
  markets?: string[];
  apply_url: string;
  /** As the careers site wrote it, e.g. "FullTime" (job page only). */
  employment_type?: string | null;
  /** When the employer posted it (falls back to when we first saw it). */
  first_seen_at: string;
  /** Last time our crawler saw it live on the company's careers page (job page only). */
  last_seen_at?: string;
  company_id: string;
  company_name: string;
  company_slug: string;
  company_logo_url: string | null;
  company_domain: string | null;
  /** Size bucket of the company ("startup"...), when known. */
  company_size?: string | null;
  /** The company's sector, like "Fintech". Used to match a watch's industries. */
  company_sector?: string | null;
  /** Set on a copy of a role posted in several cities: the id of the role's first posting. */
  role_group?: string | null;
  /** The company's plain-English "what they sell" headline, when one's been written. */
  company_sells?: string | null;
  /** The job itself in plain English ("what you'd do"), job page only. */
  role_plain?: string | null;
  /** What a deal in this job is worth, when the posting says ("$50K–$500K"). */
  deal_size?: string | null;
  /** Open to a first-time AE, per the posting. */
  first_ae?: boolean;
  /** 2-3 word "Sells to" label for cards. */
  buyer_short?: string | null;
}

export interface CompanyView {
  id: string;
  slug: string;
  name: string;
  domain: string | null;
  logo_url: string | null;
  website_url: string | null;
  industry: string | null;
  size_bucket?: string | null;
  size_source?: string | null;
  size_quote?: string | null;
}

export interface JobFilters {
  q?: string;
  role?: RoleFamily;
  segment?: SalesSegment;
  motion?: SalesMotion;
  remote?: RemoteType;
  /** Only jobs open in at least one of these markets ("US", "CA", "UK", "DE"). */
  markets?: string[];
  minBase?: number;
  minOte?: number;
  postedWithinDays?: number;
  companySlug?: string;
  /** "startup", "growth", "large" or "enterprise". */
  size?: string;
  /** Only jobs open to a first-time AE. */
  firstAe?: boolean;
}

/** How long shared job and company lists are reused before asking the database again. */
const JOB_CACHE_SECONDS = 300;

const CARD_COLUMNS =
  "id, slug, title_raw, role_family, seniority, sales_segment, sales_motion, self_sourcing_level, customer_segment, remote_type, location_raw, city, state, salary_min, salary_max, ote_min, ote_max, summary, disclosures, apply_url, first_seen_at:posted_at, company_id, company_name, company_slug, company_logo_url, company_domain, flags, currency, markets, attainment, company_size, buyer, industry, role_group, company_sells, deal_size, buyer_short, company_sector, first_ae";

function applyFiltersLocal(jobs: JobView[], f: JobFilters): JobView[] {
  const since = f.postedWithinDays ? Date.now() - f.postedWithinDays * 86_400_000 : 0;
  return jobs.filter(
    (j) =>
      (!f.q || `${j.title_raw} ${j.company_name}`.toLowerCase().includes(f.q.toLowerCase())) &&
      (!f.role || j.role_family === f.role) &&
      (!f.segment || j.sales_segment === f.segment) &&
      (!f.motion || motionsFor(f.motion).includes(j.sales_motion)) &&
      (!f.remote || j.remote_type === f.remote) &&
      (!f.markets?.length || (j.markets ?? ["US"]).some((m) => f.markets!.includes(m))) &&
      (!f.minBase || (j.salary_max ?? j.salary_min ?? 0) >= f.minBase) &&
      (!f.minOte || (j.ote_max ?? j.ote_min ?? 0) >= f.minOte) &&
      (!f.companySlug || j.company_slug === f.companySlug) &&
      (!f.size || j.company_size === f.size) &&
      (!f.firstAe || !!j.first_ae) &&
      (!since || new Date(j.first_seen_at).getTime() >= since),
  );
}

export async function listJobs(f: JobFilters = {}, limit = 60, opts: { withDescription?: boolean } = {}): Promise<JobView[]> {
  return (await listJobsWithTotal(f, limit, opts)).jobs;
}

/** Same as listJobs, plus how many jobs match in total (not just the ones returned). */
export async function listJobsWithTotal(
  f: JobFilters = {},
  limit = 60,
  opts: { withDescription?: boolean; offset?: number } = {},
): Promise<{ jobs: JobView[]; total: number; roles: number }> {
  // Jobs only change when the crawler runs, so the same list is shared for a few minutes.
  // Skipped for free-text searches (too many variations) and big pulls (too large to cache).
  if (!isSupabaseConfigured() || f.q || limit > 200 || opts.withDescription) return fetchJobs(f, limit, opts);
  return cachedJobs(f, limit, opts);
}

const cachedJobs = unstable_cache(
  (f: JobFilters, limit: number, opts: { offset?: number }) => fetchJobs(f, limit, opts),
  ["jobs-v5"],
  { revalidate: JOB_CACHE_SECONDS, tags: ["jobs"] },
);

/** New Business and Account Growth each include the jobs that do both. */
export function motionsFor(m: SalesMotion): SalesMotion[] {
  return m === "New Logo" || m === "Expansion" ? [m, "Mixed"] : [m];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function withFilters<Q extends { or: any; eq: any; in: any; overlaps: any; gte: any }>(q: Q, f: JobFilters): Q {
  if (f.q) q = q.or(`title_raw.ilike.%${f.q.replace(/[%,()]/g, "")}%,company_name.ilike.%${f.q.replace(/[%,()]/g, "")}%`);
  if (f.role) q = q.eq("role_family", f.role);
  if (f.segment) q = q.eq("sales_segment", f.segment);
  if (f.motion) q = q.in("sales_motion", motionsFor(f.motion));
  if (f.remote) q = q.eq("remote_type", f.remote);
  if (f.markets?.length) q = q.overlaps("markets", f.markets);
  // Pay filters are in USD; Canadian pay is compared at a conservative USD value.
  if (f.minBase) q = q.gte("salary_max_usd", f.minBase);
  if (f.minOte) q = q.gte("ote_max_usd", f.minOte);
  if (f.companySlug) q = q.eq("company_slug", f.companySlug);
  if (f.size) q = q.eq("company_size", f.size);
  if (f.firstAe) q = q.eq("first_ae", true);
  if (f.postedWithinDays) q = q.gte("posted_at", new Date(Date.now() - f.postedWithinDays * 86_400_000).toISOString());
  return q;
}

async function fetchJobs(
  f: JobFilters,
  limit: number,
  opts: { withDescription?: boolean; offset?: number },
): Promise<{ jobs: JobView[]; total: number; roles: number }> {
  const offset = Math.max(0, opts.offset ?? 0);
  if (!isSupabaseConfigured()) {
    const all = applyFiltersLocal(SAMPLE_JOBS, f);
    return { jobs: all.slice(offset, offset + limit), total: all.length, roles: all.filter((j) => !j.role_group).length };
  }

  const db = publicClient();
  const run = () => {
    const q = withFilters(
      db
        .from("visible_jobs")
        .select(opts.withDescription ? `${CARD_COLUMNS}, description_raw` : CARD_COLUMNS, { count: "exact" })
        .order("posted_at", { ascending: false })
        .order("id")
        .range(offset, offset + limit - 1),
      f,
    );
    // Distinct roles: a role posted in six cities counts once.
    const rq = withFilters(db.from("visible_jobs").select("id", { count: "exact", head: true }).is("role_group", null), f);
    return Promise.all([q, rq]);
  };
  // These queries take ~50ms. A statement timeout means the database was briefly busy (e.g. the
  // crawler kicking off), so wait a beat and try again instead of showing an error page.
  // Busy spells sometimes last ~10s, so the second retry waits longer.
  let [{ data, error, count }, { count: roles }] = await run();
  for (const wait of [1500, 4000]) {
    if (error?.code !== "57014") break;
    await new Promise((r) => setTimeout(r, wait));
    [{ data, error, count }, { count: roles }] = await run();
  }
  // Asking for a page past the end is not an error, just an empty page.
  if (error && error.code === "PGRST103") return { jobs: [], total: count ?? 0, roles: roles ?? count ?? 0 };
  if (error) throw error;
  const jobs = (data ?? []) as unknown as JobView[];
  return { jobs, total: count ?? jobs.length, roles: roles ?? count ?? jobs.length };
}

/**
 * The jobs For You ranks: the newest 1,000 in the person's countries, without the full
 * descriptions (those were ~6 MB per page load). The three checks that read the description
 * (commission only, greenfield, keywords) run in the database and come back as text_hits.
 */
/** Jobs open longer than this are kept off lists. They still show on the company's own page, marked as old. */
export const STALE_DAYS = 90;

export async function listJobsForWatch(markets: string[], keywords: string[] = []): Promise<(JobView & { text_hits?: TextHits })[]> {
  if (!isSupabaseConfigured()) return listJobs({ markets }, 1000, { withDescription: true });
  // Both pieces are shared for a few minutes: the newest 1,000 jobs per country set, and the
  // description checks per keyword set. Sorted so ["UK","US"] and ["US","UK"] share a cache entry.
  const m = [...markets].sort();
  const k = [...new Set(keywords.map((w) => w.trim().toLowerCase()).filter(Boolean))].sort();
  const jobs = await cachedWatchJobs(m);
  if (!jobs.length) return jobs;
  // A failed check is usually the database being briefly busy, and the fallback below is the
  // heaviest query on the site, so wait a beat and try the light one again first.
  const hitRows =
    (await cachedTextHits(m, k).catch(() => null)) ??
    (await new Promise((r) => setTimeout(r, 1500)).then(() => cachedTextHits(m, k)).catch(() => null));
  // If the check fails, fall back to the old way rather than show wrong matches.
  if (!hitRows) return listJobs({ markets, postedWithinDays: STALE_DAYS }, 1000, { withDescription: true });
  const hits = new Map(hitRows.map(([id, c, g, kw]) => [id, { commission_only: c, greenfield: g, keyword: kw }]));
  const none: TextHits = { commission_only: false, greenfield: false, keyword: false };
  return jobs.map((j) => ({ ...j, text_hits: hits.get(j.id) ?? none }));
}

// 1,000 jobs as objects is ~1.4MB, close to Vercel's 2MB cache limit. Stored as plain rows
// (no repeated field names) it's well under, so it actually gets cached.
const CARD_KEYS = CARD_COLUMNS.split(",").map((c) => c.trim().replace(/:.*$/, "")) as (keyof JobView)[];

const cachedWatchJobRows = unstable_cache(
  async (markets: string[]): Promise<unknown[][]> => {
    const { jobs } = await fetchJobs({ markets, postedWithinDays: STALE_DAYS }, 1000, {});
    return jobs.map((j) => CARD_KEYS.map((key) => j[key] ?? null));
  },
  ["watch-job-rows-v3"],
  { revalidate: JOB_CACHE_SECONDS, tags: ["jobs"] },
);

async function cachedWatchJobs(markets: string[]): Promise<JobView[]> {
  const rows = await cachedWatchJobRows(markets);
  return rows.map((r) => Object.fromEntries(CARD_KEYS.map((key, i) => [key, r[i]])) as unknown as JobView);
}

/** [id, commission only, greenfield, keyword] for the jobs that hit any of them. */
const cachedTextHits = unstable_cache(
  async (markets: string[], keywords: string[]): Promise<[string, boolean, boolean, boolean][]> => {
    const jobs = await cachedWatchJobs(markets);
    const { data, error } = await publicClient().rpc("job_text_hits", { p_ids: jobs.map((j) => j.id), p_keywords: keywords });
    if (error) throw error;
    return ((data ?? []) as ({ id: string } & TextHits)[]).map((h) => [h.id, h.commission_only, h.greenfield, h.keyword]);
  },
  ["watch-text-hits-v1"],
  { revalidate: JOB_CACHE_SECONDS, tags: ["jobs"] },
);

export async function getJob(slug: string): Promise<JobView | null> {
  if (!isSupabaseConfigured()) return SAMPLE_JOBS.find((j) => j.slug === slug) ?? null;
  return cachedJob(slug);
}

const cachedJob = unstable_cache(fetchJob, ["job-v4"], { revalidate: JOB_CACHE_SECONDS, tags: ["jobs"] });

async function fetchJob(slug: string): Promise<JobView | null> {
  const db = publicClient();
  const { data, error } = await db.from("visible_jobs").select(`${CARD_COLUMNS}, description_raw, employment_type, last_seen_at, buyer, buyer_quote, industry, industry_quote, buyer_checked_at, role_plain`).eq("slug", slug).maybeSingle();
  // A database hiccup is not "this job doesn't exist". Throwing keeps it out of the cache,
  // so the next visitor gets a fresh try instead of an empty page for 5 minutes.
  if (error) throw error;
  return (data as unknown as JobView) ?? null;
}

/** The same role open in other cities, for "Also open in" on a job page. */
export async function getRoleSiblings(job: Pick<JobView, "id" | "role_group">): Promise<Pick<JobView, "slug" | "city" | "state" | "remote_type" | "location_raw" | "markets">[]> {
  if (!isSupabaseConfigured()) return [];
  const root = job.role_group ?? job.id;
  const db = publicClient();
  const { data } = await db
    .from("visible_jobs")
    .select("slug, city, state, remote_type, location_raw, markets")
    .or(`id.eq.${root},role_group.eq.${root}`)
    .neq("id", job.id)
    .limit(30);
  return (data ?? []) as never;
}

export async function getCompany(slug: string): Promise<{ company: CompanyView; jobs: JobView[]; added7: number; added30: number } | null> {
  let company: CompanyView | null;
  if (!isSupabaseConfigured()) {
    company = SAMPLE_COMPANIES.find((c) => c.slug === slug) ?? null;
  } else {
    const db = publicClient();
    const { data } = await db.from("companies").select("id, slug, name, domain, logo_url, website_url, industry, size_bucket, size_source, size_quote").eq("slug", slug).maybeSingle();
    company = data as CompanyView | null;
  }
  if (!company) return null;
  const jobs = await listJobs({ companySlug: slug }, 200);
  const ago = (d: number) => Date.now() - d * 86_400_000;
  return {
    company,
    jobs,
    added7: jobs.filter((j) => new Date(j.first_seen_at).getTime() >= ago(7)).length,
    added30: jobs.filter((j) => new Date(j.first_seen_at).getTime() >= ago(30)).length,
  };
}

export type HiringTrend = "ramping" | "steady" | "pulling_back";

export interface CompanyStats {
  open_roles: number;
  new_7d: number;
  new_30d: number;
  new_prev_30d: number;
  closed_30d: number;
  median_days_open: number | null;
  open_roles_30d_ago: number | null;
  trend: HiringTrend;
}

export interface CompanyListItem extends CompanyView, CompanyStats {}

const STATS_COLUMNS = "open_roles, new_7d, new_30d, new_prev_30d, closed_30d, median_days_open, open_roles_30d_ago, trend";

export async function getCompanyStats(companyId: string): Promise<CompanyStats | null> {
  if (!isSupabaseConfigured()) return null;
  const db = publicClient();
  const { data } = await db.from("company_stats").select(STATS_COLUMNS).eq("company_id", companyId).maybeSingle();
  return (data as CompanyStats | null) ?? null;
}

/** Companies with open sales roles, with hiring velocity. Sorted by the caller. */
export async function listCompanies(): Promise<CompanyListItem[]> {
  if (!isSupabaseConfigured()) {
    const by = new Map<string, CompanyListItem>();
    for (const j of SAMPLE_JOBS) {
      const c = by.get(j.company_slug) ?? {
        id: j.company_id, slug: j.company_slug, name: j.company_name, domain: j.company_domain, logo_url: j.company_logo_url,
        website_url: null, industry: null, open_roles: 0, new_7d: 0, new_30d: 0, new_prev_30d: 0, closed_30d: 0,
        median_days_open: null, open_roles_30d_ago: null, trend: "steady" as HiringTrend,
      };
      c.open_roles++;
      by.set(j.company_slug, c);
    }
    return [...by.values()];
  }
  return cachedCompanies();
}

const cachedCompanies = unstable_cache(fetchCompanies, ["companies-v1"], { revalidate: 600, tags: ["jobs"] });

async function fetchCompanies(): Promise<CompanyListItem[]> {
  const db = publicClient();
  const { data } = await db
    .from("company_stats")
    .select(`${STATS_COLUMNS}, companies!inner(id, slug, name, domain, logo_url, website_url, industry, is_disabled)`)
    .gt("open_roles", 0)
    .eq("companies.is_disabled", false)
    .limit(2000);
  type Row = CompanyStats & { companies: CompanyView };
  return ((data ?? []) as unknown as Row[]).map(({ companies, ...stats }) => ({ ...companies, ...stats }));
}

const TREND_RANK: Record<HiringTrend, number> = { ramping: 0, steady: 1, pulling_back: 2 };
export const byHiringFastest = (a: CompanyListItem, b: CompanyListItem) =>
  TREND_RANK[a.trend] - TREND_RANK[b.trend] || b.new_30d - a.new_30d || b.open_roles - a.open_roles;
export const byMostOpen = (a: CompanyListItem, b: CompanyListItem) => b.open_roles - a.open_roles || b.new_30d - a.new_30d;
export const byPullingBack = (a: CompanyListItem, b: CompanyListItem) =>
  TREND_RANK[b.trend] - TREND_RANK[a.trend] || b.closed_30d - a.closed_30d;

/** Jobs by id, for the saved-jobs list. */
export async function getJobsByIds(ids: string[]): Promise<JobView[]> {
  if (!ids.length) return [];
  if (!isSupabaseConfigured()) return SAMPLE_JOBS.filter((j) => ids.includes(j.id));
  const db = publicClient();
  const { data } = await db.from("visible_jobs").select(CARD_COLUMNS).in("id", ids);
  return (data ?? []) as unknown as JobView[];
}
