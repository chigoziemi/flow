import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "docs",
  title: "Docs",
  summary: "Write meeting notes, plans and briefs together, live, next to your boards.",
  category: "items",
  body: `
A doc is a page you write in, alone or with your team at the same time. Docs live in a workspace, in the sidebar under its boards and dashboards.

## Make a doc

Open the workspace's **⋯** menu in the sidebar and choose **New doc**. Give it a title, and an icon if you like, then press Enter to start writing.

## Write

Type **/** on an empty line to add a block: headings, bulleted, numbered and check lists, tables, quotes, code, images and more.

- Select text to make it bold or italic, add a link, or change its colour.
- Hover over a block and use the **⠿** handle to drag it somewhere else, or **+** to add a block below.
- Drop an image or file onto the page to upload it (up to 10 MB).

Everything saves as you type. The top of the page says **Saved**, or **Offline** if your connection drops; your changes save as soon as you're back.

## Write together

Everyone with the doc open sees each other's changes straight away, with a coloured cursor and name for each person. Their avatars show at the top of the page.

## Who can see a doc

Everyone in the workspace can open its docs. Members, admins and owners can edit; viewers can read.

To keep a doc to yourself, choose **⋯ › Make private**. A private doc can be seen by you and the workspace's owners and admins. Choose **Share with the workspace** to open it up again.

## Delete a doc

Choose **⋯ › Delete doc**. It goes to the [Trash](/help/trash-and-archive) for 30 days, and whoever deleted it, or an owner or admin, can restore it.

> Docs are searched too: press Ctrl K (⌘ K on a Mac) and type a word from a doc's title or text.
`,
};
