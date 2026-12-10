"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { subscribe } from "@/lib/picks-subscribe";
import { REPORT_COOKIE, REPORT_FROM } from "@/lib/report-gate";

/** Email in, report unlocked. They also join Braun's Picks (the form says so). */
export async function getReport(formData: FormData) {
  const rawFrom = String(formData.get("from") ?? "");
  const from = REPORT_FROM.has(rawFrom) ? rawFrom : "report-page";
  const back = `/report/december-2026${from === "report-page" ? "" : `?from=${from}`}`;
  const sep = back.includes("?") ? "&" : "?";

  // Honeypot: real people never fill this hidden field. Pretend it worked, unlock nothing.
  if (String(formData.get("website") ?? "")) redirect(`${back}${sep}report=ok#get-report`);

  const r = await subscribe(String(formData.get("email") ?? ""), `report-2026-12:${from}`);
  if (r !== "ok") redirect(`${back}${sep}report=invalid#get-report`);

  (await cookies()).set(REPORT_COOKIE, "1", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect(`${back}${sep}report=ok#get-report`);
}
