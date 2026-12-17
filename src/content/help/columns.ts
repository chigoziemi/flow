import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "columns",
  title: "Columns",
  summary: "Every column type, and how to add, rename, move and remove columns.",
  category: "start",
  body: `
Columns hold the details of each item. Choose **+** at the right end of a group's header row to add one.

## Column types

- **Status**: coloured labels such as Working on it, Stuck and Done. Click a cell to pick one; edit the labels and colours from the same picker.
- **People**: who owns the item. You can assign several people.
- **Date**: a deadline or milestone.
- **Timeline**: a start and end date. The Timeline view draws these as bars.
- **Text**, **Numbers**, **Checkbox**, **Email** and **Link**: what they say. Email and link cells are clickable.
- **Files**: attach documents and images to an item.
- **Formula**: works out a number (or text) from other columns. See [Formulas](/help/formulas).
- **Connect boards** and **Mirror**: link items on another board and show their details here. See [Connect boards and mirror columns](/help/connect-and-mirror).
- **Time tracking**: a start/stop timer that adds up time spent. See [Track time](/help/time-tracking).

## Change a column

Choose **⋯** on a column's header for **Rename column**, **Column settings** (formula, connect and mirror columns), **Move left**, **Move right** and **Delete column**. Drag the edge of a header to make the column wider or narrower.

## The summary row

Under each group, Flow sums up its columns: a colour bar of statuses, how many people are assigned, totals for numbers, formulas and tracked time, and the dates covered.

> Deleting a column removes its values from every item, so Flow asks first.
`,
};
