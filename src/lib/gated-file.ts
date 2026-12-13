// Email-gated downloads (the kit, the December report). The PDFs live in a private
// Supabase Storage bucket, not in this public repo, so the email gate can't be skipped.
import "server-only";
import { adminClient } from "./supabase/admin";

export const GATED_BUCKET = "gated";

/** The file's bytes, or null if storage couldn't hand it over. */
export async function gatedFile(name: string): Promise<Uint8Array | null> {
  try {
    const { data, error } = await adminClient().storage.from(GATED_BUCKET).download(name);
    if (error || !data) {
      console.error("[gated] download failed", name, error?.message);
      return null;
    }
    return new Uint8Array(await data.arrayBuffer());
  } catch (e) {
    console.error("[gated] download failed", name, (e as Error).message);
    return null;
  }
}
