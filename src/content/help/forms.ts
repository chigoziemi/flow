import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "forms",
  title: "Forms",
  summary: "Share a link, and every answer becomes a new item on your board.",
  category: "views",
  body: `
A form collects requests, bug reports or sign-ups from anyone, even people without a Flow account. Each answer becomes a new item on the board.

## Make a form

1. Open the board's **Form** tab.
2. Give the form a title and, if you like, a description.
3. Under **Questions**, add the columns you want people to fill in. Each question is one of the board's columns; mark the ones people must answer. The item's name is always required.
4. Choose which group new answers go into (the first group, unless you pick another).
5. Write the message people see after sending.
6. Turn on **Accept responses** and copy the link.

## Share and stop

Anyone with the link can send an answer while the form is on. Turn **Accept responses** off to stop taking answers; the link then says the form is closed.

> Answers arrive as normal items, so automations run on them. For example, notify someone whenever a new item is created.
`,
};
