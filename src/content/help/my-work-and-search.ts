import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "my-work-and-search",
  title: "My work, search and filters",
  summary: "See everything you're assigned to, and find anything fast.",
  category: "items",
  body: `
## My work

**My work** in the sidebar lists every open item where you're in a People column, from every board you can see. Items are grouped by when they're due: **Overdue**, **Today**, **This week**, **Next week**, **Later** and **No date**. Change an item's status or dates right there, or open it. Tick **Show done** to include finished ones.

## Search everything

Use **Search** at the top of the screen (Ctrl K, or ⌘ K on a Mac) to find boards, docs, items and updates across everything you can see.

## Search and filter a board

The bar above a board narrows what you see. Filters only change your view; they don't change the board for anyone else.

- **Search** finds items by name, and by what's in their Text, Email and Link columns. On a computer, press **/** to jump to it.
- **Person** shows only items assigned to one person.
- **Filter** builds rules, such as "Status is Done" or "Due date is before…". Add several rules; an item must match them all.
- **Sort** orders items inside each group, by one or more columns.

The number of matching items shows next to the buttons, with **Clear filters**.

> Filters and sort apply to the Kanban, Calendar, Timeline and Workload views too.
`,
};
