import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "audit-log",
  title: "The audit log",
  summary: "See who changed members, access, boards, integrations and billing, and when.",
  category: "account",
  body: `
The audit log is a record of the important changes in a workspace. It's part of the **Business** plan, and only owners and admins can read it.

Open the workspace's **⋯** menu in the sidebar and choose **Audit log**.

## What's recorded

- **Members**: people added or removed, and role changes.
- **Guests**: guests added to or removed from boards, and changes to their access.
- **Boards**: created, renamed, archived and restored, made private or shared, moved to the trash, restored or deleted.
- **The workspace**: renamed.
- **Integrations**: Slack channels and webhooks added or removed.
- **Billing**: plan changes.

Each entry says who did it and when. Changes made by Flow itself, such as a plan update from the payment provider, show as **Flow**.

Entries are kept for a year. The newest 100 show first; choose **Older changes** to go further back.

> Flow records these changes on every plan, so if you upgrade to Business you can see what happened before.
`,
};
