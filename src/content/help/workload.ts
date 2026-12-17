import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "workload",
  title: "Workload",
  summary: "See how much each person has on each week, against how much they can take.",
  category: "views",
  body: `
The **Workload** view shows one row per person and one column per week, so you can spot who's overloaded before it becomes a problem.

## Set it up

- **People from** and **Dates from** choose the People column and the Date or Timeline column to read.
- **Measure** is either **Number of items**, or a Numbers column such as estimated hours or points.
- **Capacity** is how much one person can take in a week. Weeks over capacity are flagged **Over**.
- Use the arrows to move between weeks, and **This week** to come back.

## How the load is worked out

- An item's work is spread evenly over the weekdays in its dates. A two-week task counts half in each week.
- Everyone assigned to an item carries all of it.
- Items marked done are left out.
- Items with nobody assigned show under **Unassigned**.

Click a week's cell to see the items behind it, and open any of them.
`,
};
