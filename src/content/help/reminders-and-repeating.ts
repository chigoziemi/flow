import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "reminders-and-repeating",
  title: "Reminders and repeating items",
  summary: "Get a nudge about an item, and have routine work recreate itself.",
  category: "items",
  body: `
Both live on an item's **Schedule** tab.

## Remind me

A reminder is just for you: it arrives in your notifications (and on your phone if you use the Flow app). Nobody else sees it.

1. Open the item and go to **Schedule**.
2. Pick **In 1 hour**, **Tomorrow 9:00**, **Next Monday 9:00** or **Day before it's due**, or choose your own date and time.
3. Add a note if you like, then choose **Set reminder**.

Your upcoming reminders for the item are listed there; remove one with its ×.

## Repeat

For work that comes round again, such as a weekly report or monthly invoicing:

1. On the **Schedule** tab, choose **Make it repeat**.
2. Choose **Daily**, **Every weekday**, **Weekly** or **Monthly**, and how often (every 1 to 12 days, weeks or months).
3. Choose **First copy on**, and which date column each copy should get that day's date in (or **Don't set a date**).

On each repeat day, Flow adds a fresh copy of the item to the same group, with its statuses cleared, so the new round starts from scratch. Copies are made within the hour.

> Change or stop a repeat from the same tab. Stopping it leaves the copies already made.
`,
};
