"use client";

import { AlarmClock, AtSign, Bell, CheckCheck, MessageSquare, UserPlus, UserRoundCheck, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { colorVar } from "@/lib/colors";
import { plain } from "@/lib/mentions";
import { createClient } from "@/lib/supabase/client";
import { openChannel } from "@/lib/supabase/live";
import { timeAgo } from "@/lib/time";
import type { Member, NotificationKind } from "@/lib/types";
import { Avatar } from "./ui/avatar";
import { Popover } from "./ui/popover";

type Notification = {
  id: string;
  kind: NotificationKind;
  created_at: string;
  read_at: string | null;
  board_id: string | null;
  item_id: string | null;
  doc_id: string | null;
  actor: Member | null;
  board: { name: string } | null;
  item: { name: string } | null;
  update: { body: string } | null;
  workspace: { name: string } | null;
  doc: { title: string } | null;
  message: string | null;
};

const SELECT =
  "id, kind, message, created_at, read_at, board_id, item_id, doc_id, doc:docs(title), actor:profiles(id, full_name, email, avatar_color), board:boards(name), item:items(name), update:item_updates(body), workspace:workspaces(name)";

/** Bell in the top bar: mentions, assignments and invites, live. */
export function NotificationBell({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Notification[]>([]);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const anchor = useRef<HTMLButtonElement>(null);
  const router = useRouter();

  const load = useCallback(
    () =>
      createClient()
        .from("notifications")
        .select(SELECT)
        .order("created_at", { ascending: false })
        .limit(50)
        .then(({ data }) => setList((data as unknown as Notification[] | null) ?? [])),
    [],
  );

  useEffect(() => {
    void load();
    return openChannel(`notifications:${userId}`, undefined, (channel) =>
      channel.on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        () => {
          void load();
          router.refresh(); // an invite adds a workspace to the sidebar
        },
      ),
    );
  }, [userId, load, router]);

  const unread = list.filter((n) => !n.read_at).length;
  const shown = filter === "unread" ? list.filter((n) => !n.read_at) : list;

  async function markRead(ids: string[]) {
    if (!ids.length) return;
    const read_at = new Date().toISOString();
    setList((l) => l.map((n) => (ids.includes(n.id) ? { ...n, read_at } : n)));
    await createClient().from("notifications").update({ read_at }).in("id", ids);
  }

  function openNotification(n: Notification) {
    void markRead(n.read_at ? [] : [n.id]);
    setOpen(false);
    if (n.doc_id) router.push(`/docs/${n.doc_id}`);
    else if (n.board_id) router.push(n.item_id ? `/boards/${n.board_id}?item=${n.item_id}` : `/boards/${n.board_id}`);
    else router.push("/home");
  }

  return (
    <>
      <button
        ref={anchor}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="tap relative flex items-center justify-center rounded-md p-1.5 hover:bg-white/10"
      >
        <Bell size={19} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-oxblood px-1 text-center text-[10px] font-semibold leading-[18px] text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} align="end" className="w-[400px] max-w-[calc(100vw-16px)]">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="font-serif text-xl">Notifications</h2>
          <button
            type="button"
            onClick={() => void markRead(list.filter((n) => !n.read_at).map((n) => n.id))}
            disabled={!unread}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-grey hover:bg-wash disabled:opacity-40"
          >
            <CheckCheck size={14} /> Mark all as read
          </button>
        </div>
        <div className="flex gap-1 px-3 pt-2 text-sm">
          {(["all", "unread"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-md px-2.5 py-1 capitalize ${filter === f ? "bg-wash font-medium" : "text-grey hover:bg-wash"}`}
            >
              {f}
              {f === "unread" && unread > 0 && ` (${unread})`}
            </button>
          ))}
        </div>
        <ul className="scroll-quiet max-h-[60dvh] overflow-y-auto p-2">
          {shown.length === 0 && (
            <li className="px-3 py-10 text-center text-sm text-grey">
              {filter === "unread" ? "You're all caught up." : "Nothing yet. Mentions, assignments, invites and automation alerts show up here."}
            </li>
          )}
          {shown.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => openNotification(n)}
                className={`flex w-full gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-wash ${n.read_at ? "" : "bg-ochre-tint/60"}`}
              >
                <span className="relative mt-0.5 shrink-0">
                  {n.actor ? (
                    <Avatar member={n.actor} size={34} />
                  ) : n.kind === "automation" || n.kind === "reminder" ? (
                    <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-wash text-grey">
                      {n.kind === "reminder" ? <AlarmClock size={16} /> : <Zap size={16} />}
                    </span>
                  ) : (
                    <span className="block h-[34px] w-[34px] rounded-full bg-line" />
                  )}
                  <span className="absolute -bottom-1 -right-1 rounded-full bg-paper p-0.5">
                    <KindIcon kind={n.kind} />
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm leading-snug">
                    {n.kind === "automation" || n.kind === "reminder" ? (
                      <>
                        <span className="font-medium">
                          {n.message || (n.kind === "reminder" ? "Reminder" : "An automation ran")}
                        </span>
                        {n.item?.name && <> · “{n.item.name}”</>}
                      </>
                    ) : (
                      <>
                        <span className="font-medium">{n.actor?.full_name || n.actor?.email || "Someone"}</span>{" "}
                        {describe(n)}
                      </>
                    )}
                  </span>
                  {n.kind === "doc_comment" && n.message && (
                    <span className="mt-1 line-clamp-2 block text-sm text-grey">“{n.message}”</span>
                  )}
                  {n.kind === "mention" && n.update && (
                    <span className="mt-1 line-clamp-2 block text-sm text-grey">“{plain(n.update.body)}”</span>
                  )}
                  <span className="mt-1 block text-xs text-grey">
                    {timeAgo(n.created_at)}
                    {n.board ? ` · ${n.board.name}` : (n.kind === "doc_mention" || n.kind === "doc_comment") && n.workspace ? ` · ${n.workspace.name}` : ""}
                  </span>
                </span>
                {!n.read_at && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-oxblood" aria-label="Unread" />}
              </button>
            </li>
          ))}
        </ul>
      </Popover>
    </>
  );
}

function describe(n: Notification) {
  const item = n.item?.name ? `“${n.item.name}”` : "an item";
  switch (n.kind) {
    case "mention":
      return <>mentioned you on {item}</>;
    case "assigned":
      return <>assigned you to {item}</>;
    case "doc_mention":
      return <>mentioned you in “{n.doc?.title || n.message || "a doc"}”</>;
    case "doc_comment":
      return <>commented in “{n.doc?.title || "Untitled doc"}”</>;
    case "invited":
      if (n.board_id) return <>added you to {n.board?.name ? `the “${n.board.name}” board` : "a board"}</>;
      return <>added you to {n.workspace?.name ? `“${n.workspace.name}”` : "a workspace"}</>;
    default:
      return null;
  }
}

function KindIcon({ kind }: { kind: NotificationKind }) {
  const Icon =
    kind === "mention" || kind === "doc_mention" ? AtSign : kind === "doc_comment" ? MessageSquare : kind === "assigned" ? UserRoundCheck : kind === "automation" ? Zap : kind === "reminder" ? AlarmClock : UserPlus;
  const color =
    kind === "mention" || kind === "doc_mention" ? "oxblood" : kind === "doc_comment" ? "teal" : kind === "assigned" ? "ochre" : kind === "automation" ? "plum" : kind === "reminder" ? "sage" : "slate";
  return <Icon size={14} className="rounded-full p-0.5 text-white" style={{ background: colorVar(color) }} />;
}
