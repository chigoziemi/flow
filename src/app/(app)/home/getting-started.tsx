"use client";

import Link from "next/link";
import { useTransition } from "react";
import { Check, X } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { useShortcutsHelp } from "@/components/shortcuts";
import { useInstall } from "@/components/pwa";
import { dismissOnboarding } from "./actions";
import { HelpLink } from "@/components/help/help-link";

export type OnboardingStatus = {
  item: boolean;
  board: boolean;
  invite: boolean;
  update: boolean;
  automation: boolean;
};

const STEPS: { key: keyof OnboardingStatus; title: string; hint: string; onBoard: boolean }[] = [
  { key: "item", title: "Add your first item", hint: "Open a board and type in “+ Add item”, or press N.", onBoard: true },
  { key: "board", title: "Make another board", hint: "Use “New board” in any workspace below.", onBoard: false },
  { key: "invite", title: "Invite a teammate", hint: "Use Invite on a board or in the sidebar.", onBoard: true },
  { key: "update", title: "Post an update", hint: "Open an item and write an update for your team.", onBoard: true },
  { key: "automation", title: "Set up an automation", hint: "Use Automate on a board to save repeat work.", onBoard: true },
];

export function GettingStarted({ status, boardId }: { status: OnboardingStatus; boardId: string | null }) {
  const toast = useToast();
  const help = useShortcutsHelp();
  const install = useInstall();
  const [pending, start] = useTransition();
  const done = STEPS.filter((s) => status[s.key]).length;
  const allDone = done === STEPS.length;

  function dismiss() {
    start(async () => {
      const res = await dismissOnboarding();
      if (res.error) toast(res.error);
    });
  }

  return (
    <section aria-labelledby="getting-started" className="mt-8 rounded-lg border border-line bg-paper p-5">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <h2 id="getting-started" className="font-medium">
            {allDone ? "You're all set" : "Getting started"}
          </h2>
          <p className="text-sm text-grey">
            {allDone ? "You've tried everything on the list. Nice work." : `${done} of ${STEPS.length} done`}
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          disabled={pending}
          className="rounded-md p-1.5 text-grey hover:bg-wash hover:text-ink disabled:opacity-50"
          aria-label="Hide getting started"
          title="Hide"
        >
          <X size={16} />
        </button>
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-wash" aria-hidden>
        <div className="h-full rounded-full bg-ochre transition-[width]" style={{ width: `${(done / STEPS.length) * 100}%` }} />
      </div>

      <ol className="mt-4 divide-y divide-line">
        {STEPS.map((s) => {
          const ok = status[s.key];
          const href = s.onBoard && boardId ? `/boards/${boardId}` : null;
          return (
            <li key={s.key} className="flex items-center gap-3 py-2.5" data-step={s.key} data-done={ok || undefined}>
              <span
                className={
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border " +
                  (ok ? "border-ink bg-ink text-white" : "border-line")
                }
              >
                {ok && <Check size={12} strokeWidth={3} />}
                <span className="sr-only">{ok ? "Done:" : "To do:"}</span>
              </span>
              <div className="min-w-0 flex-1">
                <p className={ok ? "text-grey line-through" : "font-medium"}>{s.title}</p>
                {!ok && <p className="text-sm text-grey">{s.hint}</p>}
              </div>
              {!ok && href && (
                <Link href={href} className="shrink-0 rounded-md border border-line px-2.5 py-1 text-sm hover:border-ink">
                  Go
                </Link>
              )}
            </li>
          );
        })}
      </ol>

      <p className="mt-3 text-sm text-grey">
        New to Flow? <HelpLink article="flow-basics">Read Flow in five minutes</HelpLink>
      </p>
      <p className="mt-1 text-sm text-grey [@media(hover:none)]:hidden">
        Tip: press{" "}
        <button type="button" onClick={help} className="underline underline-offset-2 hover:text-ink">
          <kbd className="font-mono">?</kbd> for keyboard shortcuts
        </button>
        {install && (
          <>
            , or{" "}
            <button type="button" onClick={install} className="underline underline-offset-2 hover:text-ink">
              install Flow as an app
            </button>
          </>
        )}
        .
      </p>
    </section>
  );
}
