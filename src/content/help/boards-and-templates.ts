import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "boards-and-templates",
  title: "Create, copy and organise boards",
  summary: "Start a board from a template, duplicate one, and keep the sidebar tidy.",
  category: "start",
  body: `
## Start a board

In the sidebar, point at a workspace and choose **+**, or open the workspace's **⋯** menu. Pick a template, name the board and choose **Create board**. Templates come with groups, columns and a few example items you can delete:

- **Starter board**: owner, status, due date and priority.
- **Project plan**: phases, owners and a timeline you can see as a Gantt chart.
- **Content calendar**: posts from idea to published, with publish dates.
- **Bug tracker**: report, triage and fix bugs.
- **Sales pipeline**, **Hiring** and **Team requests** for those jobs.

## Rename a board, or add a description

Click the board's name at the top to rename it. Click **Add a board description** under it to say what the board is for.

## Board options

The **⋯** next to the board's name holds:

- **Duplicate board**: copy the structure only, or the structure and every item. Attached files aren't copied.
- **Import from CSV or Excel**: see [Import and export](/help/import-and-export).
- **Export to CSV**.
- **Integrations** (owners and admins): see [Integrations and the API](/help/integrations).
- **Make private**, **Archive board** and **Move to trash** (owners and admins). See [Private boards and guests](/help/private-boards-and-guests) and [Trash and archive](/help/trash-and-archive).

## Groups

Click a group's name to rename it. Its **⋯** menu changes the colour, collapses or expands it, moves it up or down, or deletes it. Use the arrow next to **New item** to add a new group. Drag items between groups to move them.

## Workspaces

Choose **Add workspace** in the sidebar to start another one, for another team or client. The workspace's **⋯** menu has **Invite members**, **New dashboard**, **Plan and billing**, **Audit log** (owners and admins) and **Rename workspace**.

> On the Free plan a workspace can have up to 5 boards. Boards in the trash don't count. See [Plans and billing](/help/plans-and-billing).
`,
};
