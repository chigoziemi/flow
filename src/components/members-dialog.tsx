"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import {
  inviteGuests,
  inviteMembers,
  removeGuest,
  removeMember,
  setBoardAccess,
  setMemberRole,
  transferOwnership,
  type InviteResult,
} from "@/app/(app)/members/actions";
import { createClient } from "@/lib/supabase/client";
import type { Access, Member, Role } from "@/lib/types";
import { Avatar } from "./ui/avatar";
import { useToast } from "./ui/toast";
import { useConfirm } from "./ui/confirm";
import { HelpLink } from "@/components/help/help-link";

/** access/added are known on a board: what they can do there, and whether they were added to it. */
type Row = Member & { role: Role; access?: Access; added?: boolean };

type InviteAs = "member" | "admin" | "viewer" | "board" | "board-view";

const ROLE_LABEL: Record<Role, string> = { owner: "Owner", admin: "Admin", member: "Member", viewer: "Viewer", guest: "Guest" };

async function fetchMembers(workspaceId: string | null, boardId?: string): Promise<Row[]> {
  const supabase = createClient();
  // On a board: its workspace's members and its guests, in one call guests may make too.
  if (boardId) {
    const { data } = await supabase.rpc("board_people", { p_board_id: boardId });
    const order: Record<string, number> = { owner: 0, admin: 1, member: 2, viewer: 3, guest: 4 };
    return (data ?? [])
      .map((p) => ({ ...p, role: p.role as Role, access: p.access as Access }))
      .sort((a, b) => order[a.role] - order[b.role]);
  }
  if (!workspaceId) return [];
  const { data: links } = await supabase
    .from("workspace_members")
    .select("user_id, role, created_at")
    .eq("workspace_id", workspaceId)
    .order("created_at");
  const ids = (links ?? []).map((l) => l.user_id);
  const { data: profiles } = ids.length
    ? await supabase.from("profiles").select("id, full_name, email, avatar_color").in("id", ids)
    : { data: [] };
  return (links ?? []).flatMap((l) => {
    const p = profiles?.find((x) => x.id === l.user_id);
    return p ? [{ ...p, role: l.role }] : [];
  });
}

/**
 * Who's in a workspace, and (for owners and admins) a form to invite more people.
 * Opened from a board, it also lists that board's guests and can invite guests.
 * A guest (workspace null) only sees the people on the board.
 */
export function MembersDialog({
  workspace,
  board,
  myRole,
  meId,
  onClose,
}: {
  workspace: { id: string; name: string } | null;
  /** On a board: whether it's private, and whether I manage it (owner, admin or its creator). */
  board?: { id: string; name: string; private?: boolean; canManage?: boolean };
  myRole: Role;
  meId: string;
  onClose: () => void;
}) {
  const ask = useConfirm();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [emails, setEmails] = useState("");
  const [role, setRole] = useState<InviteAs>(() =>
    board?.private || !(myRole === "owner" || myRole === "admin") ? (board ? "board" : "member") : "member",
  );
  const [results, setResults] = useState<InviteResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();
  const canInvite = Boolean(workspace) && (myRole === "owner" || myRole === "admin");
  const canManageBoard = Boolean(board?.canManage);
  // A private board's creator can add workspace members to it without being an admin.
  const canAdd = canInvite || Boolean(board?.private && canManageBoard);
  const title = workspace && !board?.private ? workspace.name : (board?.name ?? "");
  const workspaceId = workspace?.id ?? null;
  const boardId = board?.id;

  const load = useCallback(
    () => fetchMembers(workspaceId, boardId).then(setRows),
    [workspaceId, boardId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  function invite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResults(null);
    startTransition(async () => {
      const res =
        (role === "board" || role === "board-view") && board
          ? await inviteGuests(board.id, emails, role === "board")
          : workspace && (role === "member" || role === "admin" || role === "viewer")
            ? await inviteMembers(workspace.id, emails, role)
            : { error: "Choose a role." };
      if ("error" in res) {
        setError(res.error);
        return;
      }
      setResults(res.results);
      if (res.results.every((r) => r.status !== "error")) setEmails("");
      await load();
      router.refresh();
    });
  }

  async function remove(row: Row) {
    const self = row.id === meId;
    // Guests, and members added to a private board, are taken off the board only.
    const asGuest = (row.role === "guest" || (row.added && board?.private)) && board;
    const place = asGuest ? `the "${board.name}" board` : `"${workspace?.name}" and its boards`;
    const ok = await ask(
      self
        ? { title: `Leave ${asGuest ? `"${board.name}"` : `"${workspace?.name}"`}?`, message: `You'll lose access to ${asGuest ? "this board" : "its boards"}.`, confirmLabel: "Leave" }
        : { title: `Remove ${row.full_name || row.email}?`, message: `They'll lose access to ${place}.`, confirmLabel: "Remove" },
    );
    if (!ok) return;
    startTransition(async () => {
      const res = asGuest
        ? await removeGuest(board.id, row.id)
        : workspace
          ? await removeMember(workspace.id, row.id)
          : { error: "You can't remove this person." };
      if (res.error) {
        toast(res.error);
        return;
      }
      if (self) {
        onClose();
        router.push("/home");
        router.refresh();
      } else {
        await load();
        router.refresh();
      }
    });
  }

  async function makeOwner(row: Row) {
    if (!workspace) return;
    const ok = await ask({
      title: `Make ${row.full_name || row.email} the owner?`,
      message: `You'll become an admin of "${workspace.name}". Only the owner can delete the workspace or hand it on.`,
      confirmLabel: "Make owner",
      danger: false,
    });
    if (ok) change(() => transferOwnership(workspace.id, row.id));
  }

  function change(run: () => Promise<{ error?: string }>) {
    startTransition(async () => {
      const res = await run();
      if (res.error) toast(res.error);
      await load();
      router.refresh();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 px-4 pt-3 sm:pt-[10vh] overflow-y-auto" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="members-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl border border-line bg-paper shadow-[0_24px_60px_rgba(0,0,0,0.25)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div>
            <h2 id="members-title" className="font-serif text-2xl">
              {canAdd ? "Invite to" : workspace ? "Members of" : "People on"} {title}
            </h2>
            <p className="mt-0.5 text-sm text-grey">
              {!workspace
                ? "You were invited to this board as a guest."
                : board?.private
                  ? "This board is private: only the people listed here can see it."
                  : board
                    ? "Members can see and edit all of this workspace\u2019s boards, viewers can only look. Guests see only this board."
                    : "Members can see and edit all of this workspace\u2019s boards; viewers can only look."}{" "}
              <HelpLink article={board ? "private-boards-and-guests" : "invite-and-roles"}>About roles and guests</HelpLink>
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-grey hover:bg-wash">
            <X size={20} />
          </button>
        </header>

        {canAdd && (
          <form onSubmit={invite} className="space-y-3 border-b border-line px-6 py-5">
            <label className="block text-sm font-medium" htmlFor="invite-emails">
              Email addresses
            </label>
            <div className="flex gap-2">
              <input
                id="invite-emails"
                value={emails}
                onChange={(e) => setEmails(e.target.value)}
                placeholder="name@company.com, another@company.com"
                autoFocus
                className="min-w-0 flex-1 rounded-md border border-line bg-paper px-3 py-2 text-sm outline-none placeholder:text-soft focus:border-ink"
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as InviteAs)}
                aria-label="Role"
                className="max-w-[45%] rounded-md border border-line bg-paper px-2 text-sm outline-none focus:border-ink"
              >
                {canInvite && (
                  <>
                    <option value="member">Member</option>
                    <option value="admin">Admin</option>
                    <option value="viewer">Viewer (view only)</option>
                  </>
                )}
                {board && <option value="board">This board only: can edit</option>}
                {board && <option value="board-view">This board only: view only</option>}
              </select>
            </div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-grey">
                {role === "board" || role === "board-view"
                  ? board?.private
                    ? `Adds them to this board${role === "board-view" ? " to view it" : ""}. People outside the workspace become guests.`
                    : `Guests ${role === "board" ? "can edit" : "can view"} this board only. They don\u2019t see the rest of the workspace.`
                  : role === "viewer"
                    ? "Viewers can open every board in the workspace but can\u2019t change anything."
                    : "Admins can also invite and remove people."}
              </p>
              <button
                type="submit"
                disabled={pending || !emails.trim()}
                className="rounded-md bg-black px-4 py-2 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-50"
              >
                {pending ? "Inviting…" : "Invite"}
              </button>
            </div>
            {error && (
              <p role="alert" className="rounded-md bg-oxblood-tint px-3 py-2 text-sm text-oxblood">
                {error}
              </p>
            )}
            {results && (
              <ul className="space-y-1 rounded-md bg-wash px-3 py-2 text-sm" aria-live="polite">
                {results.map((r) => (
                  <li key={r.email} className={r.status === "error" ? "text-oxblood" : ""}>
                    <span className="font-medium">{r.email}</span>{" "}
                    {r.status === "invited" && "— invite email sent"}
                    {r.status === "added" && "— already had a Flow account, added now"}
                    {r.status === "already" && "— already has access"}
                    {r.status === "error" && `— ${r.message}`}
                  </li>
                ))}
              </ul>
            )}
          </form>
        )}

        <div className="scroll-quiet max-h-[40dvh] overflow-y-auto px-3 py-3">
          <p className="px-3 pb-2 text-xs font-medium uppercase tracking-wide text-grey">
            {rows ? `${rows.length} ${rows.length === 1 ? "person" : "people"}` : "People"}
          </p>
          {rows === null && <p className="px-3 py-2 text-sm text-grey">Loading…</p>}
          <ul>
            {rows?.map((r) => {
              const self = r.id === meId;
              const onBoardOnly = r.role === "guest" || Boolean(r.added && board?.private);
              // Guests can only leave; they can't remove anyone else.
              const canRemove =
                r.role !== "owner" &&
                (self ? myRole !== "guest" || r.role === "guest" : onBoardOnly ? canManageBoard || canInvite : canInvite);
              const canSetRole = canInvite && !self && r.role !== "owner" && r.role !== "guest";
              const canSetAccess = board && onBoardOnly && !self && (canManageBoard || canInvite) && r.role !== "viewer";
              return (
                <li key={r.id} className="flex items-center gap-3 rounded-md px-3 py-2 hover:bg-wash">
                  <Avatar member={r} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {r.full_name || r.email}
                      {self && <span className="font-normal text-grey"> (you)</span>}
                    </p>
                    <p className="truncate text-xs text-grey">{r.email}</p>
                  </div>
                  {canSetRole && workspace ? (
                    <select
                      value={r.role}
                      disabled={pending}
                      aria-label={`Workspace role of ${r.full_name || r.email}`}
                      onChange={(e) =>
                        e.target.value === "owner"
                          ? void makeOwner(r)
                          : change(() => setMemberRole(workspace.id, r.id, e.target.value as "admin" | "member" | "viewer"))
                      }
                      className="rounded-md border border-transparent bg-transparent px-1 py-0.5 text-xs text-grey hover:border-line focus:border-ink"
                    >
                      <option value="admin">Admin</option>
                      <option value="member">Member</option>
                      <option value="viewer">Viewer</option>
                      {myRole === "owner" && r.role !== "viewer" && <option value="owner">Make owner…</option>}
                    </select>
                  ) : (
                    <span className="text-xs text-grey">{ROLE_LABEL[r.role]}</span>
                  )}
                  {canSetAccess && board ? (
                    <select
                      value={r.access ?? "edit"}
                      disabled={pending}
                      aria-label={`What ${r.full_name || r.email} can do on this board`}
                      onChange={(e) => change(() => setBoardAccess(board.id, r.id, e.target.value === "edit"))}
                      className="rounded-md border border-transparent bg-transparent px-1 py-0.5 text-xs text-grey hover:border-line focus:border-ink"
                    >
                      <option value="edit">Can edit</option>
                      <option value="view">Can view</option>
                    </select>
                  ) : (
                    board &&
                    r.access === "view" &&
                    r.role !== "viewer" && <span className="text-xs text-grey">View only</span>
                  )}
                  {canRemove && (
                    <button
                      type="button"
                      onClick={() => remove(r)}
                      disabled={pending}
                      className="rounded-md px-2 py-1 text-xs text-oxblood hover:bg-oxblood-tint"
                    >
                      {self ? "Leave" : "Remove"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
