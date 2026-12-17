import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "automations",
  title: "Automations",
  summary: "When something happens on a board, let Flow do the follow-up for you.",
  category: "automate",
  body: `
An automation is a rule: **when** something happens, **then** Flow does something. Use them for the routine steps people forget, such as moving finished work out of the way or telling someone a task is theirs.

## Make an automation

1. Choose **Automate** at the top of the board, then **New automation**.
2. Pick what starts it (the **when**), and what Flow should do (the **then**).
3. Choose **Create automation**. It runs from now on, for everyone's changes.

Anyone who can edit the board can add automations. Turn one off and on again, or delete it, from the same list.

## When…

- **a new item is created**, including items from forms and the API.
- **a column changes**: a Status, Checkbox, Date or other column changes, either to a particular value (such as Status changes to **Done**) or to anything.
- **a date arrives**: on the day in a Date column. These run once each morning.

## Then…

- **move it to a group**, such as a Done group.
- **set a column** to a value, or clear it.
- **assign someone** in a People column.
- **notify people**: chosen people, and/or whoever is in a People column. They get a notification in Flow.

## Ideas

- When Status changes to Done, move it to the **Done** group.
- When a new item is created, assign the team lead and notify them.
- When the Due date arrives, notify the people in Owner.
- When Priority changes to High, notify the manager.

> Formula and Mirror columns are worked out on screen and never saved, so they can't start an automation.
`,
};
