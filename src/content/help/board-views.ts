import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "board-views",
  title: "Table, Kanban and Calendar views",
  summary: "Look at the same board as rows, as cards in lanes, or on a calendar.",
  category: "views",
  body: `
The tabs under a board's name show the same items in different ways. Changes in one view show in all of them, and search and filters carry across.

## Main table

Rows grouped by group, with a column for each detail. It's where you set up columns and do most of your editing. See [Add and organise items](/help/items-and-subitems).

## Kanban

Cards in lanes, one lane per status label.

- **Lanes from** picks which Status column makes the lanes, if the board has more than one.
- Drag a card to another lane to change its status. On a phone, press and hold the card, then drag.
- Choose **+ Add** at the bottom of a lane to add an item with that status.
- Tap or click a card to open it.

## Calendar

Items on their dates, month by month.

- **Dates from** picks the Date or Timeline column to use. Timeline items show on every day of their range.
- Drag an item to another day to change its date.
- Choose **+** on a day to add an item on that date.
- Use the arrows to change month, and **Today** to come back.

On a phone, the calendar shows a dot for each item; tap a day to list its items underneath.

> If a board has no Date column, the Calendar offers to add one.

## The other views

- **Timeline**: a Gantt chart of Timeline columns. See [Timeline and baselines](/help/timeline-and-baselines).
- **Workload**: how much each person has on, week by week. See [Workload](/help/workload).
- **Form**: collect requests from anyone with a link. See [Forms](/help/forms).
`,
};
