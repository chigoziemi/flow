import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "dashboards",
  title: "Dashboards",
  summary: "Progress, workload and deadlines across several boards on one page.",
  category: "views",
  body: `
A dashboard pulls numbers from one or more boards in a workspace, so you can see the big picture without opening each board.

## Make a dashboard

Open the workspace's **⋯** menu in the sidebar and choose **New dashboard**. It appears in the sidebar under the workspace's boards. Rename it by clicking its title.

## Widgets

Choose **Add widget**, pick a type and the boards to read from:

- **Number**: how many items there are, or the total or average of a Numbers column.
- **Breakdown**: items per status, person or group, as a chart or a table.
- **Progress**: how much is done, as one bar.
- **Deadlines**: items overdue and due in the next 7 days.

Each widget can be half or full width. Use a widget's menu to edit or remove it; removing a widget never changes your boards.

> Dashboards only count items you can see, so two people may see different numbers.
`,
};
