import type { HelpArticle } from "@/lib/help";

export const article: HelpArticle = {
  slug: "dependencies",
  title: "Items that wait on others",
  summary: "Mark what has to finish first, and see it on the Timeline.",
  category: "items",
  body: `
Some work can't start until something else is done. Flow calls this **waiting on**.

## Add one

1. Open the item and go to the **Related** tab.
2. Under **Waiting on**, choose **Add what this waits on** and pick the item it depends on.

The other item lists this one under **Holding up**, so both sides can see the link.

## On the Timeline

The Timeline view draws an arrow from each item to the one waiting on it. If an item is planned to start before the thing it waits on has finished, the arrow turns red and loops back, so the clash stands out. See [Timeline and baselines](/help/timeline-and-baselines).

> Flow won't let you make a loop, such as A waiting on B while B waits on A.
`,
};
