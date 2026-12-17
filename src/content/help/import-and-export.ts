import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "import-and-export",
  title: "Import and export",
  summary: "Bring a spreadsheet into a board, or take a board out as a CSV.",
  category: "automate",
  body: `
## Import a spreadsheet

1. On the board, open **⋯** next to its name and choose **Import from CSV or Excel**.
2. Choose a **.csv** or **.xlsx** file. The first row should be the column names.
3. Flow shows each column of the file. Match it to one of the board's columns, make it a **New column** (Flow guesses the type, and you can change it), or choose **Don't import**. One column becomes the item names.
4. Pick the group the rows go into, or a new group named after the file, and choose **Import**.

Up to 5,000 rows at a time. Dates written day-first (31/01/2027) are read the UK way. Names in People columns are matched to people on the board by name or email.

## Export to CSV

Open **⋯** next to the board's name and choose **Export to CSV**. You get every item with its group and all its columns, including formula and mirror values, ready for Excel or Google Sheets.

> Copying a whole board inside Flow is quicker with **Duplicate board**. See [Create, copy and organise boards](/help/boards-and-templates).
`,
};
