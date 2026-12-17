import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "integrations",
  title: "Integrations, webhooks and the API",
  summary: "Post board changes to Slack, send webhooks to your systems, or use the REST API.",
  category: "automate",
  body: `
Integrations work on boards in workspaces on the **Business** plan. See [Plans and billing](/help/plans-and-billing).

## Slack

Post a message to a Slack channel when things change on a board.

1. In Slack, add an **Incoming Webhook** for the channel and copy its URL. It starts with https://hooks.slack.com/services/.
2. In Flow, open the board's **⋯** menu and choose **Integrations**. Pick **A Slack channel** and paste the URL.
3. Under **Send when**, choose which changes to post.

## Webhooks

Send each change to your own system as a signed JSON request.

1. In **Integrations**, add a webhook with an https:// address.
2. Under **Send when**, choose the events: **An item is added**, **An item changes**, **Someone posts an update**, **An item is moved to the trash**, **An item is restored from the trash**, or **Every change**.
3. Use the **Signing secret** to check that requests really come from Flow.

Failed deliveries are retried. **Recent deliveries** shows the last 20 (kept for 14 days) with their status, and you can send one again or send a test.

## The API

Make a personal API token in **Account settings** and read or change boards from your own code. The [API and webhooks reference](/developers) lists every endpoint and the webhook format.

> Only workspace owners and admins can add integrations to a board.
`,
};
