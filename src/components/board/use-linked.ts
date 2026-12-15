"use client";

import { useEffect, useState } from "react";
import { NO_LINKED, type Linked } from "@/lib/computed";
import { createClient } from "@/lib/supabase/client";
import { byPosition } from "@/lib/position";
import type { Column, Item } from "@/lib/types";

/**
 * Items and columns of the boards that this board's connect columns point at, for
 * connect pickers and mirror columns. Reloaded when the tab regains focus. Only
 * boards the signed-in person can open come back (RLS).
 */
export function useLinked(boardIds: string[]): Linked {
  const key = [...new Set(boardIds.filter(Boolean))].sort().join(",");
  const [state, setState] = useState<{ key: string; data: Linked }>({ key: "", data: NO_LINKED });

  useEffect(() => {
    if (!key) return;
    const ids = key.split(",");
    let cancelled = false;
    const load = async () => {
      const supabase = createClient();
      const [boards, columns, items] = await Promise.all([
        supabase.from("boards").select("id, name").in("id", ids),
        supabase.from("board_columns").select("*").in("board_id", ids).order("position"),
        supabase.from("items").select("*").in("board_id", ids).is("parent_id", null).order("position"),
      ]);
      if (cancelled || boards.error || columns.error || items.error) return;
      setState({
        key,
        data: {
          boards: boards.data ?? [],
          columns: ((columns.data ?? []) as Column[]).sort(byPosition),
          items: (items.data ?? []) as Item[],
        },
      });
    };
    void load();
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
    };
  }, [key]);

  return key && state.key === key ? state.data : NO_LINKED;
}
