import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "invite-and-roles",
  title: "Invite people and choose their roles",
  summary: "Bring your team into a workspace, and decide who can change what.",
  category: "people",
  body: `
## Invite people

1. Choose **Invite** at the top of a board, or **Invite members** in the workspace's **⋯** menu in the sidebar.
2. Type one or more email addresses (up to 20 at a time).
3. Pick a role and choose **Invite**.

People who already use Flow are added straight away. Everyone else gets an email with a link to set a password and join.

## Roles

- **Owner**: everything an admin can do, plus handing the workspace on to someone else. Each workspace has one owner.
- **Admin**: invites and removes people, changes roles, chooses the plan, and manages every board (private boards, archive, trash, integrations).
- **Member**: sees and edits every board in the workspace (except private ones they're not on), and makes new boards.
- **Viewer**: opens every board but can't change anything.
- **Guest**: sees one board only. See [Private boards and guests](/help/private-boards-and-guests).

## Change or remove someone

Open the members list (the same **Invite** dialog). Owners and admins can change a person's role with the menu next to their name, or remove them. Anyone can leave a workspace from there.

## Hand over a workspace

The owner can choose **Make owner…** next to another person. They become the owner and you become an admin. You'll need to do this before deleting your account if the workspace has other people in it.

> On the Free plan a workspace can have up to 3 members. Guests don't count. See [Plans and billing](/help/plans-and-billing).
`,
};
