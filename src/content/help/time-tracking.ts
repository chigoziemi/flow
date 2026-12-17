import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "time-tracking",
  title: "Track time",
  summary: "Time how long work takes with a start/stop timer on each item.",
  category: "automate",
  body: `
Add a **Time tracking** column to log time spent on each item.

- Choose **Start timer** (the play button) in a cell to start. The time counts up while it runs, even if you close the board.
- Choose it again (**Stop timer**) to stop. Start and stop as often as you like; the time adds up.
- Choose **Reset timer** on a stopped timer to clear it.

Each group's summary row shows the total time for the group, and a Formula column can read it: \`{Time tracking}\` counts in hours.

> A timer belongs to the item, not to you: anyone who can edit the board can start or stop it.
`,
};
