import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "timeline-and-baselines",
  title: "Timeline and baselines",
  summary: "Plan with a Gantt chart, and see how far work has slipped from the plan.",
  category: "views",
  body: `
The **Timeline** view draws each item's Timeline column as a bar, so you can see what happens when, and what overlaps.

## Plan on the Timeline

- **Days**, **Weeks** and **Months** zoom in and out. **Today** scrolls back to today, which is marked by a red line.
- Drag a bar to move it. Drag either end to make it longer or shorter.
- Click an empty row to give an item dates.
- Click an item's name to open it.

If the board has more than one Timeline column, **Dates from** picks which one to draw. Arrows link items that wait on others; see [Items that wait on others](/help/dependencies).

## Baselines: plan against actual

A baseline is a snapshot of the plan. Save one when you agree the plan, then compare as work moves.

1. Choose **Save baseline** and give it a name, such as "Agreed plan" (or leave it, and it's named after today's date).
2. Pick the baseline in the list next to the button (**No baseline** hides it). Each bar gets a faint "ghost" bar showing where it was planned.
3. Items that have moved show how many days they've slipped, such as **+3d**. Items added since show **New**.

The header counts how many items are **running late** against the baseline. A board can keep up to 20 baselines; delete the one showing with the bin next to the list. Saving or deleting a baseline never changes the board's dates.
`,
};
