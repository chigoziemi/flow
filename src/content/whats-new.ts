import type { WhatsNewEntry } from "@/lib/help";

/**
 * What's new in Flow, newest first. Add an entry with every feature people would notice; the
 * newest date lights the "new" dot on the Help link for anyone who hasn't read it yet.
 */
export const WHATS_NEW: WhatsNewEntry[] = [
  {
    date: "2026-12-18",
    title: "Version history for docs",
    body: `Choose the **clock** at the top of a doc to see its earlier versions and who wrote in each. Look at any version, name the important ones, and restore one with a tap. Everyone sees the restore at once, and nothing is lost: the version you replaced stays in the history.`,
    article: "docs",
  },
  {
    date: "2026-12-18",
    title: "Comment on docs",
    body: `Select text in a doc and choose **Comment** to discuss it right where it's written. Reply in threads, react, and resolve when it's done. Everyone sees comments live, the speech bubble at the top lists them all, and replies notify the people in the thread.`,
    article: "docs",
  },
  {
    date: "2026-12-18",
    title: "Made for every phone and tablet",
    body: `Flow now fits every screen, from small Android phones and iPhones to tablets and folding phones, open or closed:
- the page always fits between the browser bars, and the installed app keeps clear of the notch, camera and home bar,
- tapping a text box no longer zooms the page in on iPhone,
- bigger buttons for fingers in the top bar and board header,
- dialogs sit higher on phones so the keyboard doesn't hide them,
- on small phones the table shows more columns next to the name,
- docs are always on a light page, use the full phone width, and long docs scroll to the end.`,
    article: "install-and-shortcuts",
  },
  {
    date: "2026-12-18",
    title: "Light, dark, and your own accent colour",
    body: `Flow no longer has to follow your device's dark mode. Open the menu under your initials and choose **Light**, **Dark** or **Auto**, or go to **Account settings → Appearance** to also pick an accent colour: ochre, forest, slate blue, plum, teal or terracotta. Your choice follows you to every device.`,
    article: "account-settings",
  },
  {
    date: "2026-12-18",
    title: "Docs: write together, live",
    body: `Workspaces now have **docs** for meeting notes, plans and briefs. Choose **New doc** from a workspace's **⋯** menu, type **/** to add headings, lists, tables and images, and write with your team at the same time, with everyone's cursor on the page.
- **@mention** people to notify them.
- Show a **live board** with **/board**, or link single items with **/item**.
- Select lines and choose **Create items** to turn notes into work on a board.
- Open an item's new **Docs** tab to give it a doc of its own.`,
    article: "docs",
  },
  {
    date: "2026-12-17",
    title: "A Help centre, and this page",
    body: `Every feature now has a short guide, with search. Look for **Learn how** links in Flow's dialogs, or open **Help** from the sidebar. New features will be announced here, with a dot on **Help** until you've seen them.`,
    article: "flow-basics",
  },
  {
    date: "2026-12-17",
    title: "Flow fits your phone and tablet",
    body: `Boards are easier to use on small screens:
- a shorter board header, so more of your work fits on screen,
- table columns that make room for Status and Owner next to the name,
- a phone calendar with a dot for each item, and the day's items listed underneath,
- press and hold a Kanban card to drag it to another lane,
- buttons that used to need a mouse pointer now always show on touch screens.`,
    article: "install-and-shortcuts",
  },
  {
    date: "2026-12-16",
    title: "Plans, billing and the audit log",
    body: `Workspaces can now move to **Pro** or **Business**. Free stays free, with up to 3 members and 5 boards. Business adds Slack, webhooks, the API and an **audit log** of who changed members, access, boards and billing.`,
    article: "plans-and-billing",
  },
  {
    date: "2026-12-16",
    title: "Hand over a workspace, or delete your account",
    body: `Owners can make someone else the owner from the members list. You can also delete your account from **Account settings**; your updates stay on shared boards without your name.`,
    article: "account-settings",
  },
  {
    date: "2026-12-16",
    title: "Reminders, repeating items, Workload and baselines",
    body: `- **Remind me** about any item, from its new **Schedule** tab.
- Make routine items **repeat** daily, on weekdays, weekly or monthly.
- The **Workload** view shows each person's load per week against their capacity.
- Save a **baseline** on the Timeline to see how far work has slipped from the plan.`,
    article: "reminders-and-repeating",
  },
  {
    date: "2026-12-16",
    title: "Install Flow, and keyboard shortcuts",
    body: `Install Flow as an app on your computer or phone. Press **?** for keyboard shortcuts, such as **G** then **M** for My work and **N** for a new item. New workspaces get a **Getting started** checklist on Home.`,
    article: "install-and-shortcuts",
  },
  {
    date: "2026-12-16",
    title: "Slack, webhooks and an API",
    body: `Post board changes to a Slack channel, send signed webhooks to your own systems, or read and change boards with the REST API and a personal token.`,
    article: "integrations",
  },
  {
    date: "2026-12-15",
    title: "Trash, archive, private boards and view-only access",
    body: `Deleted items, groups and boards wait in the **Trash** for 30 days. **Archive** finished boards to keep them out of the way. Make a board **private**, or give people **view-only** access.`,
    article: "trash-and-archive",
  },
  {
    date: "2026-12-15",
    title: "Import, formulas, connected boards and time tracking",
    body: `Import a CSV or Excel file into a board. New columns: **Formula**, **Connect boards**, **Mirror** and **Time tracking**.`,
    article: "formulas",
  },
  {
    date: "2026-12-15",
    title: "Subitems, guests, dependencies and a daily email",
    body: `Break items into **subitems**, invite **guests** to a single board, mark items that **wait on** others (with arrows on the Timeline), and get a morning email of anything you've missed.`,
    article: "private-boards-and-guests",
  },
  {
    date: "2026-12-15",
    title: "My work, search and item history",
    body: `**My work** lists everything assigned to you across boards. **Search** (Ctrl K) finds boards, items and updates. Each item has an **Activity** tab, and boards can be duplicated or exported to CSV.`,
    article: "my-work-and-search",
  },
  {
    date: "2026-12-15",
    title: "Automations, dashboards, forms and templates",
    body: `Let **automations** do routine steps, see several boards on a **dashboard**, collect requests with a **form**, attach **files**, and start boards from **templates**.`,
    article: "automations",
  },
  {
    date: "2026-12-15",
    title: "Kanban, Calendar and Timeline views",
    body: `See a board as cards in lanes, on a calendar, or as a Gantt chart, with filters and sorting that carry across every view.`,
    article: "board-views",
  },
  {
    date: "2026-12-15",
    title: "Updates, @mentions and live changes",
    body: `Talk about work on each item, @mention teammates, and see everyone's changes the moment they happen.`,
    article: "updates-and-files",
  },
];

/** Date of the newest entry: people who haven't seen it get the "new" dot. */
export const LATEST_NEWS = WHATS_NEW[0].date;
