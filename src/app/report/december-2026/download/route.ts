// Sends the December report PDF to people who gave an email, and counts the download.
// No email yet? Back to the form. Counting never blocks the download.
import { gatedFile } from "@/lib/gated-file";
import { NextResponse, type NextRequest } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { REPORT_COOKIE, REPORT_FROM, REPORT_PDF } from "@/lib/report-gate";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("from") ?? "";
  const from = REPORT_FROM.has(raw) ? raw : "other";

  if (req.cookies.get(REPORT_COOKIE)?.value !== "1") {
    const to = new URL("/report/december-2026", req.url);
    if (from !== "other" && from !== "report-page") to.searchParams.set("from", from);
    to.hash = "get-report";
    return NextResponse.redirect(to, 302);
  }

  const isHealthCheck = req.headers.get("user-agent") === "BraunBoard-HealthCheck";
  if (isSupabaseConfigured() && !isHealthCheck) {
    try {
      await adminClient().from("kit_downloads").insert({ source: `report-2026-12:${from}` });
    } catch (e) {
      console.error("report download count failed", (e as Error).message);
    }
  }

  const pdf = await gatedFile(REPORT_PDF);
  if (!pdf) return new NextResponse("The report didn't load. Give it a minute and try again.", { status: 503, headers: { "cache-control": "no-store" } });
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${REPORT_PDF}"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
