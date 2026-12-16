/** The slices of Flow's schema the app uses. The web app's database types are the source of truth. */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type StatusLabel = { id: string; text: string; color: string };

export type Item = {
  id: string;
  board_id: string;
  group_id: string;
  name: string;
  data: Record<string, Json | undefined>;
  updated_at: string;
};

export type Column = {
  id: string;
  board_id: string;
  title: string;
  type: string;
  position: number;
  settings: { labels?: StatusLabel[] };
};

export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_color: string;
};

/** Status labels that mean "finished", as on the web. */
export const DONE_RE = /\b(done|complete|completed|closed|finished|shipped|resolved|fixed|won|hired|published)\b/i;
