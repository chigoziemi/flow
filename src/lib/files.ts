import { createClient } from "./supabase/client";
import type { FileValue } from "./types";

export const FILE_BUCKET = "board-files";
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** Keeps the original name readable while making it safe as a storage key. */
export function safeName(name: string) {
  const cleaned = name.normalize("NFKD").replace(/[^\w.\- ]+/g, "").replace(/\s+/g, "-").slice(-100);
  return cleaned || "file";
}

/** Uploads one file for an item. Storage policies check the board from the path. */
export async function uploadItemFile(boardId: string, itemId: string, file: File): Promise<FileValue> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is larger than 10 MB`);
  const path = `${boardId}/${itemId}/${crypto.randomUUID().slice(0, 8)}-${safeName(file.name)}`;
  const { error } = await createClient()
    .storage.from(FILE_BUCKET)
    .upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
  if (error) throw new Error(error.message);
  return { path, name: file.name.slice(0, 255), size: file.size, type: file.type };
}

/** A short-lived link to view or download a file. */
export async function fileUrl(path: string, download?: string) {
  const { data, error } = await createClient()
    .storage.from(FILE_BUCKET)
    .createSignedUrl(path, 60 * 10, download ? { download } : undefined);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

/** Signed URLs for many files at once (image previews). */
export async function fileUrls(paths: string[]) {
  if (!paths.length) return new Map<string, string>();
  const { data } = await createClient().storage.from(FILE_BUCKET).createSignedUrls(paths, 60 * 10);
  const urls = new Map<string, string>();
  for (const d of data ?? []) if (d.path && d.signedUrl) urls.set(d.path, d.signedUrl);
  return urls;
}

export async function removeStoredFiles(paths: string[]) {
  if (!paths.length) return;
  await createClient().storage.from(FILE_BUCKET).remove(paths);
}

export function isImage(f: FileValue) {
  return f.type.startsWith("image/") && !f.type.includes("svg");
}
