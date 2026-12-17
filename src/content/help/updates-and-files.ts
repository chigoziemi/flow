import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "updates-and-files",
  title: "Updates, @mentions and files",
  summary: "Talk about an item where the work is, bring people in, and attach files.",
  category: "items",
  body: `
Every item has its own conversation, so questions and decisions stay next to the work.

## Post an update

1. Open the item (choose the speech bubble at the end of its name).
2. On the **Updates** tab, write your update and choose **Update**. On a computer, Ctrl+Enter (⌘+Enter on a Mac) posts it.

You can edit or delete your own updates; workspace owners and admins can delete anyone's. The speech bubble on the board shows how many updates an item has.

## Mention someone

Type **@** and pick a person to mention them. They get a notification, and an email in their daily digest if they haven't seen it. Only people who can see the board can be mentioned.

## Attach files

Files are kept in a **Files** column, so they show right on the board.

1. If the board has no Files column, open an item's **Files** tab and choose **Add a Files column** (or add one from the **+** at the end of the header row).
2. Click the item's Files cell, or use the **Files** tab, and choose the files to upload.

The **Files** tab shows image previews and every file attached to the item. Choose a file to download it.

## See what changed

The **Activity** tab lists every change to the item (values, names, groups) with who made it and when.
`,
};
