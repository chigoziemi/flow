import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "account-settings",
  title: "Your account",
  summary: "Your name and colour, light or dark theme, password, daily email, API tokens, and deleting your account.",
  category: "account",
  body: `
Open **Account settings** from your initials at the top right.

## Profile

Your name and avatar colour show on boards, updates and mentions. Your email address is the one you sign in with.

## Appearance

Choose **Light**, **Dark** or **Auto**. Auto follows your phone or computer, so Flow turns dark when your device does. You can also switch it from the menu under your initials.

Pick an **accent colour** for highlights, selected rows and links. Only you see your choice, and it's saved to your account, so it follows you to every device you sign in on.

## Password

Enter your current password, then the new one. Forgot it? Choose **Forgot password?** on the sign-in page and Flow emails you a link.

## Email

Turn the **Daily email digest** on or off. See [Notifications and the daily email](/help/notifications).

## API tokens

Make a token to use the Flow API from your own code or tools. A token acts as you, so keep it secret, and revoke it here if it leaks. See [Integrations, webhooks and the API](/help/integrations).

## Delete your account

**Delete account** removes your account for good. You'll be asked for your password. Before you can delete it:

- hand over any workspace you own that has other people in it (see [Invite people and choose their roles](/help/invite-and-roles)),
- cancel any paid plan on a workspace only you are in.

Your updates and the items you made stay on shared boards, without your name.
`,
};
