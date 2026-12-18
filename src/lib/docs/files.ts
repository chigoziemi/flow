"use client";

import { MAX_FILE_BYTES, safeName } from "@/lib/files";
import { createClient } from "@/lib/supabase/client";

export const DOC_FILE_BUCKET = "doc-files";
/** Doc content stores this instead of a URL; resolveDocFileUrl turns it into a signed link. */
const PREFIX = "flow-doc-file:";

/** Uploads an image or file dropped into a doc. Storage policies check the doc from the path. */
export async function uploadDocFile(docId: string, file: File) {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is larger than 10 MB`);
  const path = `${docId}/${crypto.randomUUID().slice(0, 8)}-${safeName(file.name)}`;
  const { error } = await createClient()
    .storage.from(DOC_FILE_BUCKET)
    .upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
  if (error) throw new Error(error.message);
  return PREFIX + path;
}

const cache = new Map<string, { url: string; until: number }>();

export async function resolveDocFileUrl(url: string) {
  if (!url.startsWith(PREFIX)) return url;
  const path = url.slice(PREFIX.length);
  const hit = cache.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data, error } = await createClient().storage.from(DOC_FILE_BUCKET).createSignedUrl(path, 60 * 60);
  if (error || !data) return "";
  cache.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}
