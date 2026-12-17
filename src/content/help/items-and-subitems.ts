import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "items-and-subitems",
  title: "Add and organise items",
  summary: "Add items and subitems, move them around, and change many at once.",
  category: "items",
  body: `
## Add an item

- Type in **+ Add item** at the bottom of any group and press Enter. (On a board that calls its items "Task", it says **+ Add task**.)
- Or choose **New item** above the board to add one at the top of the first group. On a computer, press **N**.

Click an item's name to rename it. Click any cell to fill it in.

## Open an item

Choose the speech bubble at the end of the item's name. The item opens in a panel with five tabs: **Updates**, **Files**, **Related**, **Schedule** and **Activity**. Activity lists every change made to the item and who made it.

## Subitems

Break a big item into steps. Choose the subitem icon in front of the item's name, or **+ Add subitem** on the item's Related tab. Subitems have the same columns as the board and show indented under their parent. The icon shows how many there are; choose it to show or hide them.

## Move items

- On a computer, drag the handle at the left of a row to reorder items or move them to another group.
- Or select items and use **Move to** (below).

## Change many items at once

Tick the boxes at the left of the rows (or the box in a group's header to select the whole group). A bar appears at the bottom with **Duplicate**, **Move to** (another group) and **Delete**.

> Deleted items go to the trash, with their subitems. A message offers **Undo** straight away, and you can restore them from Trash for 30 days. See [Trash and archive](/help/trash-and-archive).
`,
};
