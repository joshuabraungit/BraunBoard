// One-time move: copies the email-gated PDFs into a private Supabase Storage bucket,
// so they can come out of this public repo. Safe to run more than once.
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const BUCKET = "gated";
const FILES = ["before-you-say-yes.pdf", "braun-board-job-market-report-december-2026.pdf"];

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  const db = createClient(url, key, { auth: { persistSession: false } });

  const { data: existing } = await db.storage.getBucket(BUCKET);
  if (!existing) {
    const { error } = await db.storage.createBucket(BUCKET, { public: false, fileSizeLimit: 20 * 1024 * 1024 });
    if (error) throw error;
    console.log(`created private bucket "${BUCKET}"`);
  } else if (existing.public) {
    throw new Error(`bucket "${BUCKET}" exists and is public; refusing to upload gated files to it`);
  }

  for (const name of FILES) {
    const body = await readFile(`private/${name}`);
    const { error } = await db.storage.from(BUCKET).upload(name, body, { contentType: "application/pdf", upsert: true });
    if (error) throw error;
    console.log(`uploaded ${name} (${body.length} bytes)`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
