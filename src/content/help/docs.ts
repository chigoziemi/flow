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

Docs are always written on a light page, even when Flow is in dark mode. On a phone, the text uses the full width of the screen, so use **/** to add blocks there.

Everything saves as you type. The top of the page says **Saved**, or **Offline** if your connection drops; your changes save as soon as you're back.

## Write together

Everyone with the doc open sees each other's changes straight away, with a coloured cursor and name for each person. Their avatars show at the top of the page.

## Comments

Select some text and choose **Comment** to start a discussion about it. The text is highlighted for everyone, and the comment stays with the text even as the doc is edited around it.

- Tap highlighted text to read its comments and reply. Press **Enter** to post, **Shift+Enter** for a new line.
- React with an emoji, edit or delete your own comments, and choose **✓** to resolve a thread when it's settled.
- Choose the **speech bubble** at the top of the doc to see every comment, open or resolved. On a phone they slide up from the bottom.
- Starting a comment tells the doc's creator; replying tells everyone already in that thread.
- Anyone who can edit the doc can comment. People with view-only access can read the comments.

## Version history

Flow keeps earlier versions of every doc as you write. Choose the **clock** at the top of the doc to see them, newest first, with who wrote in each.

- Choose a version to see the doc as it was. The doc is read-only while you look; close the history to go back to writing.
- A new version starts when nobody has written for 10 minutes, after an hour of writing, or when someone else picks the doc up after a short pause, so one person's changes can be undone without losing another's.
- To mark a moment, such as "Sent to the client", choose **⋯ → Name this version** on the current version or any earlier one. Choose the **bookmark** to see only the named ones. Named versions are kept for good; Flow keeps the latest 200 others.
- Choose **⋯ → Restore** to bring a version back. Everyone in the doc sees it at once, and the history shows it as restored, so the version you replaced is still there if you change your mind.
- People with view-only access can look through versions but can't name or restore them.

## Mention people

Type **@** and pick someone to mention them. They get a notification in Flow, by email in their daily digest, and on their phone. People who can't open the doc (because it's private) aren't notified, and Flow tells you so.

## Boards and items in a doc

- Type **/board** to show a live table of one of the workspace's boards. It updates as people change the board. Choose a row to open that item.
- Type **/item** to link one item. The link shows the item's name and status, and stays up to date.
- Turn notes into work: select some lines, then choose **Create items** in the toolbar that appears. Pick a board and group, and each line becomes an item, with the line turned into a link to it.

Someone who can't open a board sees "You don't have access to this board" instead of its contents.

## Docs on items

Open an item and choose the **Docs** tab to make a new doc for it, or attach one that already exists. The doc stays in the workspace's list too.

## Who can see a doc

Everyone in the workspace can open its docs. Members, admins and owners can edit; viewers can read.

To keep a doc to yourself, choose **⋯ › Make private**. A private doc can be seen by you and the workspace's owners and admins. Choose **Share with the workspace** to open it up again.

## Delete a doc

Choose **⋯ › Delete doc**. It goes to the [Trash](/help/trash-and-archive) for 30 days, and whoever deleted it, or an owner or admin, can restore it.

> Docs are searched too: press Ctrl K (⌘ K on a Mac) and type a word from a doc's title or text.
`,
};
