import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "connect-and-mirror",
  title: "Connect boards and mirror columns",
  summary: "Link items across boards, and show the linked items' details where you need them.",
  category: "automate",
  body: `
Some work spans boards: a client on one board and their projects on another, or a feature and the bugs filed against it.

## Connect boards

1. Add a **Connect boards** column and choose the board to link to.
2. Click a cell and pick one or more items from that board.

Linked items show as chips in the cell. You can only link to boards you can see.

## Mirror

A **Mirror** column shows a column from the linked items, such as their Status or Owner, without copying it. When the item on the other board changes, the mirror changes too.

1. The board needs a **Connect boards** column first.
2. Add a **Mirror** column. Under **Through**, pick the Connect boards column, then pick which column of the linked board to show.

Mirror values are read-only here; change them on their own board. They're included when you export the board to CSV.
`,
};
