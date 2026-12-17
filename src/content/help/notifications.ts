import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "notifications",
  title: "Notifications and the daily email",
  summary: "What Flow tells you about, where, and how to turn the email off.",
  category: "account",
  body: `
## The bell

The bell at the top shows a count of unread notifications. You get one when:

- someone **@mentions** you in an update,
- someone **assigns** you to an item,
- you're **invited** to a workspace or board,
- an **automation** notifies you,
- one of your **reminders** is due.

Choose a notification to open the item it's about; it's marked as read. **Unread** shows only the ones you haven't seen, and **Mark all as read** clears the count.

## The daily email

Each morning Flow emails you a summary of unread mentions, assignments and invites you haven't been emailed about. Nothing is sent on days with nothing new.

Turn it off or on in **Account settings**, under **Email**: **Daily email digest**.

> Updates and changes on boards appear for everyone straight away, without refreshing.
`,
};
