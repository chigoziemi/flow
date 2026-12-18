import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "trash-and-archive",
  title: "Trash and archive",
  summary: "Get back things you deleted, and put finished boards away without losing them.",
  category: "people",
  body: `
## Trash

Deleted items (with their subitems), groups, boards and docs go to the **Trash** for 30 days. After that they're deleted for good, with their files.

- Straight after deleting items, a message at the bottom offers **Undo**.
- Open **Trash** in the sidebar to see what's there and choose **Restore**. Things come back where they were.
- Choose **Delete forever** to remove something for good sooner.

Anyone who can edit a board can restore its items and groups. A deleted board or doc can be restored by whoever deleted it, or by an owner or admin.

Moving a board to the trash is for owners and admins, from the **⋯** menu next to the board's name.

## Archive

Archive a board when its work is done but you want to keep it for reference. Archived boards leave the sidebar and can't be changed, but everything is kept and anyone who could see the board can still open it.

- Open **⋯** next to the board's name and choose **Archive board** (owners and admins).
- Find archived boards under **Archive** in the sidebar. Open one and choose **Restore from archive** to bring it back.
`,
};
