/**
 * The Help centre's content model. Articles live in src/content/help, one file each, written in a
 * small Markdown subset (see src/components/help/markdown.tsx). Add a new file there and list it in
 * src/content/help/index.ts; ship a What's new entry (src/content/whats-new.ts) with each feature.
 */

export type HelpCategory = "start" | "items" | "views" | "automate" | "people" | "account";

export const CATEGORIES: { id: HelpCategory; title: string; blurb: string }[] = [
  { id: "start", title: "Getting started", blurb: "Workspaces, boards, columns and the basics." },
  { id: "items", title: "Items and updates", blurb: "Add work, talk about it and keep it moving." },
  { id: "views", title: "Views", blurb: "See a board as a table, cards, a calendar, a timeline or a load chart." },
  { id: "automate", title: "Automate and connect", blurb: "Let Flow do the routine work, and link it to other tools." },
  { id: "people", title: "People and access", blurb: "Invite your team, share boards and control who can change what." },
  { id: "account", title: "Account and plans", blurb: "Your settings, notifications, plans and billing." },
];

export type HelpArticle = {
  slug: string;
  title: string;
  /** One sentence, shown in lists and search results. */
  summary: string;
  category: HelpCategory;
  /** Markdown subset: ## and ### headings, paragraphs, - and 1. lists, > tips, **bold**, `code`, [links](/path). */
  body: string;
};

export type WhatsNewEntry = {
  /** YYYY-MM-DD. The newest entry decides whether people see the "new" dot. */
  date: string;
  title: string;
  /** Markdown subset, as for articles. */
  body: string;
  /** Help article to read more. */
  article?: string;
};

/** Plain text of an article's Markdown, for search. */
export function plainText(md: string): string {
  return md
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#>*`_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Heading text to an anchor id: "Add a column" -> "add-a-column". */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
