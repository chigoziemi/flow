import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "flow-basics",
  title: "Flow in five minutes",
  summary: "How workspaces, boards, groups, items and columns fit together.",
  category: "start",
  body: `
Flow keeps your team's work on **boards**. Each board is a list of **items** (the things you're tracking: tasks, posts, bugs, deals), sorted into **groups**, with **columns** for the details.

## The building blocks

- **Workspace**: your team's space. Everyone in a workspace can see its boards (unless a board is private). You can belong to several workspaces; they're listed in the sidebar.
- **Board**: one piece of work, such as a project, a content plan or a hiring pipeline.
- **Group**: a section of a board, such as "This week" or "Delivery". Each group has a colour.
- **Item**: one row. A board can call its items something else: a project board says "Task", a bug tracker says "Bug".
- **Column**: a detail every item has, such as Status, Owner or Due date. See [Columns](/help/columns).

## Your first board

1. In the sidebar, point at your workspace and choose **+** (New board), or use **Make another board** on Home.
2. Pick a template, or start with the **Starter board**, and give it a name.
3. Type in **+ Add item** at the bottom of a group to add your first item.
4. Click a cell to fill it in: choose a status, assign someone, set a date.
5. Choose **Invite** at the top of the board to bring in your team. See [Invite people and choose their roles](/help/invite-and-roles).

## Finding your way around

- **Home** shows your boards and a Getting started checklist.
- **My work** lists every item you're assigned to, across all boards. See [My work and search](/help/my-work-and-search).
- **Search** at the top (or Ctrl K, ⌘ K on a Mac) finds boards, items and updates.
- The **bell** shows your notifications. See [Notifications and the daily email](/help/notifications).

> On a phone, the sidebar opens from the menu button at the top left. Flow can also be installed like an app: see [Use Flow on your phone or desktop](/help/install-and-shortcuts).
`,
};
