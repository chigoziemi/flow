import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./supabase/database.types";
import { FILE_BUCKET } from "./files";

/** Deletes every file stored for a board (they live under <board id>/<item id>/). */
export async function removeBoardFiles(supabase: SupabaseClient<Database>, boardId: string) {
  const bucket = supabase.storage.from(FILE_BUCKET);
  const { data: folders } = await bucket.list(boardId, { limit: 1000 });
  for (const folder of folders ?? []) {
    const prefix = `${boardId}/${folder.name}`;
    const { data: files } = await bucket.list(prefix, { limit: 1000 });
    const paths = (files ?? []).filter((f) => f.id).map((f) => `${prefix}/${f.name}`);
    if (paths.length) await bucket.remove(paths);
  }
}
