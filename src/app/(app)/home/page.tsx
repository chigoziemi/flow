import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Gauge, LayoutGrid } from "lucide-react";
import { colorVar } from "@/lib/colors";
import { getShell } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { GettingStarted, type OnboardingStatus } from "./getting-started";
import { NewBoardCard } from "./new-board-card";

export const metadata: Metadata = { title: "Home" };

export default function HomePage() {
  return (
    <div className="scroll-quiet h-full overflow-y-auto">
      <Suspense fallback={<div className="mx-auto max-w-5xl px-4 md:px-8 py-10 text-grey">Loading…</div>}>
        <HomeContent />
      </Suspense>
    </div>
  );
}

async function HomeContent() {
  const shell = await getShell();
  if (!shell) return null;
  const firstName = shell.profile.full_name?.split(" ")[0];
  let onboarding: OnboardingStatus | null = null;
  if (!shell.profile.onboarding_dismissed_at) {
    const { data } = await (await createClient()).rpc("onboarding_status");
    if (data && typeof data === "object" && !Array.isArray(data)) onboarding = data as OnboardingStatus;
  }
  const firstBoardId = shell.workspaces.find((w) => w.boards.length > 0)?.boards[0]?.id ?? shell.sharedBoards[0]?.id ?? null;

  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8 py-10">
      <h1 className="font-serif text-4xl">Welcome back{firstName ? `, ${firstName}` : ""}.</h1>
      <p className="mt-1 text-grey">Pick up a board, or start a new one.</p>

      {onboarding && <GettingStarted status={onboarding} boardId={firstBoardId} />}

      {shell.workspaces.map((ws) => (
        <section key={ws.id} className="mt-10">
          <div className="mb-3 flex items-center gap-2.5 border-b border-line pb-2">
            <span
              className="flex h-6 w-6 items-center justify-center rounded-md text-xs font-semibold text-white"
              style={{ background: colorVar(ws.color) }}
            >
              {ws.name[0]?.toUpperCase()}
            </span>
            <h2 className="font-medium">{ws.name}</h2>
            <span className="text-sm text-grey">
              {ws.boards.length} {ws.boards.length === 1 ? "board" : "boards"}
              {ws.dashboards.length > 0 && ` · ${ws.dashboards.length} ${ws.dashboards.length === 1 ? "dashboard" : "dashboards"}`}
            </span>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
            {ws.boards.map((b) => (
              <Link
                key={b.id}
                href={`/boards/${b.id}`}
                className="group flex flex-col rounded-lg border border-line bg-paper p-4 transition-colors hover:border-ink"
              >
                <span className="mb-6 flex h-9 w-9 items-center justify-center rounded-md bg-ochre-tint text-ochre">
                  <LayoutGrid size={18} />
                </span>
                <span className="font-medium group-hover:underline group-hover:underline-offset-2">{b.name}</span>
                <span className="text-sm text-grey">{ws.name}</span>
              </Link>
            ))}
            {ws.dashboards.map((d) => (
              <Link
                key={d.id}
                href={`/dashboards/${d.id}`}
                className="group flex flex-col rounded-lg border border-line bg-paper p-4 transition-colors hover:border-ink"
              >
                <span className="mb-6 flex h-9 w-9 items-center justify-center rounded-md bg-wash text-grey">
                  <Gauge size={18} />
                </span>
                <span className="font-medium group-hover:underline group-hover:underline-offset-2">{d.name}</span>
                <span className="text-sm text-grey">Dashboard</span>
              </Link>
            ))}
            <NewBoardCard workspaceId={ws.id} workspaceName={ws.name} />
          </div>
        </section>
      ))}

      {shell.sharedBoards.length > 0 && (
        <section className="mt-10">
          <div className="mb-3 flex items-center gap-2.5 border-b border-line pb-2">
            <h2 className="font-medium">Shared with me</h2>
            <span className="text-sm text-grey">
              {shell.sharedBoards.length} {shell.sharedBoards.length === 1 ? "board" : "boards"}
            </span>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
            {shell.sharedBoards.map((b) => (
              <Link
                key={b.id}
                href={`/boards/${b.id}`}
                className="group flex flex-col rounded-lg border border-line bg-paper p-4 transition-colors hover:border-ink"
              >
                <span className="mb-6 flex h-9 w-9 items-center justify-center rounded-md bg-ochre-tint text-ochre">
                  <LayoutGrid size={18} />
                </span>
                <span className="font-medium group-hover:underline group-hover:underline-offset-2">{b.name}</span>
                <span className="text-sm text-grey">Shared with you</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
