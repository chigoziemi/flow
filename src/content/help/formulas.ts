import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "formulas",
  title: "Formulas",
  summary: "Work out numbers, dates and text from an item's other columns.",
  category: "automate",
  body: `
A **Formula** column calculates a value for every item from its other columns, like a spreadsheet. You can't type in it; it updates as soon as the values it reads change.

## Add a formula

1. Choose **+** at the end of the header row and pick **Formula**.
2. Write the formula. Choose a column's name under the box to insert it, or type it in braces: \`{Budget}\`.
3. Check the preview, add a unit such as **£** if you like, and save.

Change it later from the column's **⋯** menu, **Column settings**. Renaming a column doesn't break formulas that use it.

## What you can use

- Columns: \`{Column name}\`. Numbers, Checkbox, Date, Timeline, Status, Text and Time tracking columns can all be read.
- Numbers, text in quotes such as \`"Over budget"\`, and \`+ - * / ( )\`.
- Comparisons: \`= <> < > <= >=\`. Join text with \`&\`.
- Functions: \`IF\`, \`SUM\`, \`AVG\`, \`MIN\`, \`MAX\`, \`ROUND\`, \`ROUNDUP\`, \`ROUNDDOWN\`, \`ABS\`, \`AND\`, \`OR\`, \`NOT\`, \`CONCAT\`, \`TODAY()\` and \`DAYS(a, b)\`.

Dates count in days, so subtracting one date from another gives the days between them.

## Examples

- Money left: \`{Budget} - {Spent}\`
- Days until due: \`{Due date} - TODAY()\`
- A warning: \`IF({Spent} > {Budget}, "Over budget", "OK")\`
- Average score: \`ROUND(AVG({Design}, {Content}, {Fit}), 1)\`

> If a formula has a mistake, its cells show a warning sign; point at it to see what's wrong. The group's summary row adds up a numeric formula.
`,
};
