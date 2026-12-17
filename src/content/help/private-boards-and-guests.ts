import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "private-boards-and-guests",
  title: "Private boards and guests",
  summary: "Keep a board to a few people, or share one board with someone outside your team.",
  category: "people",
  body: `
## Guests: share one board

Invite a client, freelancer or partner to a single board without showing them the rest of your workspace.

1. On the board, choose **Invite**.
2. Enter their email, and pick **This board only: can edit** or **This board only: view only**.

Guests see only that board, under **Shared with you** in their sidebar. They can be @mentioned and assigned on it. Change a guest's access or remove them from the same list. Guests are free on every plan.

## Private boards

A private board is hidden from the rest of the workspace. Only owners, admins and the people you add can see it.

1. Open **⋯** next to the board's name and choose **Make private**.
2. Use **Invite** on the board to add people from the workspace (or guests) to it, with edit or view-only access.

Choose **Make visible to workspace** to open it up again. A lock next to the board's name shows it's private.

## View-only access

Viewers (a workspace role) and view-only guests can open a board, filter it and export it, but not change it. Everything they can't use is hidden or greyed out.
`,
};
