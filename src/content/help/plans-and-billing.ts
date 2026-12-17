import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "plans-and-billing",
  title: "Plans and billing",
  summary: "What each plan includes, how seats are counted, and how to change or cancel.",
  category: "account",
  body: `
Plans are per workspace and charged per member. Open the workspace's **⋯** menu in the sidebar and choose **Plan and billing** to see your plan, how much of the Free limits you're using, and the options.

## The plans

- **Free**: every view, automation and column type, for up to **3 members** and **5 boards** per workspace.
- **Pro**: £8 per member a month, or £80 a year. No member or board limits.
- **Business**: £16 per member a month, or £160 a year. Everything in Pro, plus Slack, webhooks, the API and the workspace [audit log](/help/audit-log).

Paying yearly gets you two months free. Guests invited to a single board are always free.

## Upgrade

Owners and admins can choose a plan on the **Plan and billing** page. You pay by card through Stripe's secure checkout; Flow never sees your card details. The new plan starts as soon as the payment goes through.

## Seats

You pay for the workspace's members (not guests). When you add or remove people, your bill adjusts automatically, part-month changes included.

## Manage billing

**Manage billing** opens Stripe's billing page, where you can:

- update your card,
- download invoices,
- switch between monthly and yearly,
- cancel. The plan carries on until the end of the period you've paid for, then the workspace moves to Free.

> Moving to Free never deletes anything. If you have more than 3 members or 5 boards, everything stays, but you can't add more until you're under the limits again.
`,
};
