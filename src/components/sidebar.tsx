"use client";

import {
  Archive,
  LifeBuoy,
  ChevronDown,
  CreditCard,
  ScrollText,
  ChevronRight,
  FileText,
  Gauge,
  Home,
  ListChecks,
  LayoutGrid,
  Lock,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Trash2,
  Pencil,
  UserPlus,
  X,
} from "lucide-react";
import Link from "next/link";
import { NewsDot } from "@/components/help/news-dot";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createDashboard, createDoc, createWorkspace, deleteWorkspace, renameWorkspace } from "@/app/(app)/actions";
import { NewBoardDialog } from "./new-board-dialog";
import { colorVar } from "@/lib/colors";
import type { SharedBoard, WorkspaceWithBoards } from "@/lib/data";
import { MembersDialog } from "./members-dialog";
import { useMobileNav } from "./mobile-nav";
import { EditableText } from "./ui/editable-text";
import { MenuItem, Popover } from "./ui/popover";
import { useToast } from "./ui/toast";
import { useConfirm } from "./ui/confirm";

type NavProps = { workspaces: WorkspaceWithBoards[]; shared: SharedBoard[]; meId: string };

export function Sidebar({ workspaces, shared, meId }: NavProps) {
  const [collapsed, setCollapsed] = useState(false);
  const { open, setOpen } = useMobileNav();

  return (
    <>
      {collapsed ? (
        <aside className="hidden w-12 shrink-0 flex-col items-center gap-2 border-r border-line bg-paper py-3 md:flex">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            aria-label="Expand sidebar"
            className="rounded-md p-1.5 hover:bg-wash"
          >
            <PanelLeftOpen size={18} />
          </button>
        </aside>
      ) : (
        <aside className="scroll-quiet hidden w-64 shrink-0 flex-col overflow-y-auto border-r border-line bg-paper md:flex">
          <SidebarBody workspaces={workspaces} shared={shared} meId={meId} onCollapse={() => setCollapsed(true)} />
        </aside>
      )}
      {open && <MobileDrawer workspaces={workspaces} shared={shared} meId={meId} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The sidebar as a slide-in drawer on small screens. */
function MobileDrawer({ workspaces, shared, meId, onClose }: NavProps & { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Navigation"
        className="scroll-quiet absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-paper pb-safe pl-safe pt-safe shadow-[12px_0_40px_rgba(0,0,0,0.2)]"
        // Following any link closes the drawer.
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) onClose();
        }}
      >
        <SidebarBody workspaces={workspaces} shared={shared} meId={meId} onClose={onClose} />
      </aside>
    </div>
  );
}

function SidebarBody({
  workspaces,
  shared,
  meId,
  onCollapse,
  onClose,
}: NavProps & {
  onCollapse?: () => void;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [addingWorkspace, setAddingWorkspace] = useState(false);
  const [, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();
  const q = query.trim().toLowerCase();

  return (
    <>
      <div className="flex items-center justify-between px-3 pb-1 pt-3">
        <Link
          href="/home"
          className={`flex flex-1 items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-wash ${
            pathname === "/home" ? "bg-wash font-medium" : ""
          }`}
        >
          <Home size={16} className="opacity-70" /> Home
        </Link>
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            aria-label="Collapse sidebar"
            className="ml-1 rounded-md p-1.5 text-grey hover:bg-wash"
          >
            <PanelLeftClose size={17} />
          </button>
        )}
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close navigation" className="ml-1 rounded-md p-1.5 text-grey hover:bg-wash">
            <X size={18} />
          </button>
        )}
      </div>
      <div className="px-3">
        <Link
          href="/my-work"
          className={`flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-wash ${
            pathname === "/my-work" ? "bg-wash font-medium" : ""
          }`}
        >
          <ListChecks size={16} className="opacity-70" /> My work
        </Link>
      </div>

      <div className="px-3 py-2">
        <label className="flex items-center gap-2 rounded-md border border-line px-2 py-1 text-sm focus-within:border-ink">
          <Search size={14} className="text-grey" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a board"
            aria-label="Find a board"
            className="w-full bg-transparent outline-none placeholder:text-soft"
          />
        </label>
      </div>

      <nav className="flex-1 space-y-1 px-3 pb-3" aria-label="Workspaces">
        {workspaces.map((ws) => (
          <WorkspaceSection
            key={ws.id}
            workspace={ws}
            query={q}
            pathname={pathname}
            canDelete={workspaces.length > 1 && ws.role === "owner"}
            meId={meId}
          />
        ))}

        {shared.some((b) => b.name.toLowerCase().includes(q)) && (
          <div className="pt-2">
            <p className="px-2 py-1.5 text-xs font-medium uppercase tracking-wide text-grey">Shared with me</p>
            <ul className="space-y-px">
              {shared
                .filter((b) => b.name.toLowerCase().includes(q))
                .map((b) => (
                  <li key={b.id}>
                    <Link
                      href={`/boards/${b.id}`}
                      className={`flex items-center gap-2.5 rounded-md py-1.5 pl-4 pr-2 text-sm hover:bg-wash ${
                        pathname === `/boards/${b.id}` ? "bg-ochre-tint font-medium" : ""
                      }`}
                    >
                      <LayoutGrid size={15} className="shrink-0 opacity-60" />
                      <span className="truncate">{b.name}</span>
                    </Link>
                  </li>
                ))}
            </ul>
          </div>
        )}

        {addingWorkspace ? (
          <div className="px-2 py-1">
            <EditableText
              value=""
              autoEdit
              placeholder="Workspace name"
              maxLength={80}
              onCancel={() => setAddingWorkspace(false)}
              inputClassName="w-full py-1 text-sm"
              onSave={(name) => {
                setAddingWorkspace(false);
                startTransition(async () => {
                  const res = await createWorkspace(name);
                  if (res && "error" in res) toast(res.error ?? "Could not create workspace");
                  else router.refresh();
                });
              }}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAddingWorkspace(true)}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-grey hover:bg-wash hover:text-ink"
          >
            <Plus size={15} /> Add workspace
          </button>
        )}

        <div className="mt-3 space-y-px border-t border-line pt-3">
          <Link
            href="/archive"
            className={`flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-grey hover:bg-wash hover:text-ink ${
              pathname === "/archive" ? "bg-wash font-medium text-ink" : ""
            }`}
          >
            <Archive size={15} className="opacity-70" /> Archive
          </Link>
          <Link
            href="/trash"
            className={`flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-grey hover:bg-wash hover:text-ink ${
              pathname === "/trash" ? "bg-wash font-medium text-ink" : ""
            }`}
          >
            <Trash2 size={15} className="opacity-70" /> Trash
          </Link>
          <a
            href="/help"
            target="_blank"
            rel="noopener"
            className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-grey hover:bg-wash hover:text-ink"
          >
            <LifeBuoy size={15} className="opacity-70" /> Help and what&apos;s new
            <NewsDot className="ml-auto" />
          </a>
        </div>
      </nav>
    </>
  );
}

function WorkspaceSection({
  workspace,
  query,
  pathname,
  canDelete,
  meId,
}: {
  workspace: WorkspaceWithBoards;
  query: string;
  pathname: string;
  canDelete: boolean;
  meId: string;
}) {
  const ask = useConfirm();
  const [open, setOpen] = useState(true);
  const [members, setMembers] = useState(false);
  const canManage = workspace.role === "owner" || workspace.role === "admin";
  const router = useRouter();
  // Viewers can open everything but create nothing.
  const canCreate = workspace.role !== "viewer";
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pending, startTransition] = useTransition();
  const menuAnchor = useRef<HTMLButtonElement>(null);
  const toast = useToast();

  const boards = query
    ? workspace.boards.filter((b) => b.name.toLowerCase().includes(query))
    : workspace.boards;
  const dashboards = query
    ? workspace.dashboards.filter((d) => d.name.toLowerCase().includes(query))
    : workspace.dashboards;
  const docs = query
    ? workspace.docs.filter((d) => (d.title || "Untitled doc").toLowerCase().includes(query))
    : workspace.docs;
  if (query && boards.length === 0 && dashboards.length === 0 && docs.length === 0) return null;

  return (
    <div className="pt-2">
      <div className="group flex items-center gap-1">
        {renaming ? (
          <div className="flex min-w-0 flex-1 px-1 py-1">
            <EditableText
              value={workspace.name}
              autoEdit
              maxLength={80}
              onCancel={() => setRenaming(false)}
              inputClassName="w-full py-0.5 text-sm"
              onSave={(name) => {
                setRenaming(false);
                startTransition(async () => {
                  const res = await renameWorkspace(workspace.id, name);
                  if (res?.error) toast(res.error);
                });
              }}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-wash"
          >
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold text-white"
              style={{ background: colorVar(workspace.color) }}
            >
              {workspace.name[0]?.toUpperCase()}
            </span>
            <span className="truncate text-sm font-medium">{workspace.name}</span>
            {open ? (
              <ChevronDown size={14} className="ml-auto shrink-0 text-grey" />
            ) : (
              <ChevronRight size={14} className="ml-auto shrink-0 text-grey" />
            )}
          </button>
        )}
        <button
          ref={menuAnchor}
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          aria-label={`${workspace.name} options`}
          className="rounded-md p-1 text-grey opacity-0 hover:bg-wash group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <MoreHorizontal size={16} />
        </button>
        <button
          type="button"
          hidden={!canCreate}
          onClick={() => {
            setOpen(true);
            setAdding(true);
          }}
          aria-label={`New board in ${workspace.name}`}
          className="rounded-md p-1 text-grey opacity-0 hover:bg-wash group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Plus size={16} />
        </button>
        <Popover anchorRef={menuAnchor} open={menuOpen} onClose={() => setMenuOpen(false)} className="w-52 p-1.5">
          <MenuItem
            icon={<UserPlus size={14} />}
            onClick={() => {
              setMenuOpen(false);
              setMembers(true);
            }}
          >
            {canManage ? "Invite members" : "Members"}
            <span className="ml-auto text-xs text-grey">{workspace.memberCount}</span>
          </MenuItem>
          {canCreate && <MenuItem
            icon={<Gauge size={14} />}
            onClick={() => {
              setMenuOpen(false);
              setOpen(true);
              startTransition(async () => {
                const res = await createDashboard(workspace.id, "Dashboard");
                if (res?.error) toast(res.error);
              });
            }}
          >
            New dashboard
          </MenuItem>}
          {canCreate && <MenuItem
            icon={<FileText size={14} />}
            onClick={() => {
              setMenuOpen(false);
              setOpen(true);
              startTransition(async () => {
                const res = await createDoc(workspace.id);
                if (res?.error) toast(res.error);
              });
            }}
          >
            New doc
          </MenuItem>}
          <MenuItem
            icon={<CreditCard size={14} />}
            onClick={() => {
              setMenuOpen(false);
              router.push(`/workspaces/${workspace.id}/billing`);
            }}
          >
            Plan and billing
          </MenuItem>
          {canManage && (
            <MenuItem
              icon={<ScrollText size={14} />}
              onClick={() => {
                setMenuOpen(false);
                router.push(`/workspaces/${workspace.id}/audit`);
              }}
            >
              Audit log
            </MenuItem>
          )}
          {canManage && (
            <MenuItem
              icon={<Pencil size={14} />}
              onClick={() => {
                setMenuOpen(false);
                setRenaming(true);
              }}
            >
              Rename workspace
            </MenuItem>
          )}
          {canDelete && (
            <MenuItem
              danger
              icon={<Trash2 size={14} />}
              onClick={async () => {
                setMenuOpen(false);
                if (!(await ask({ title: `Delete "${workspace.name}"?`, message: "All of its boards, dashboards and docs will be deleted. This can't be undone.", confirmLabel: "Delete workspace" }))) return;
                startTransition(async () => {
                  const res = await deleteWorkspace(workspace.id);
                  if (res?.error) toast(res.error);
                });
              }}
            >
              Delete workspace
            </MenuItem>
          )}
        </Popover>
      </div>

      {adding && <NewBoardDialog workspaceId={workspace.id} workspaceName={workspace.name} onClose={() => setAdding(false)} />}

      {members && (
        <MembersDialog workspace={workspace} myRole={workspace.role} meId={meId} onClose={() => setMembers(false)} />
      )}

      {open && (
        <ul className="mt-0.5 space-y-px">
          {boards.map((b) => {
            const active = pathname === `/boards/${b.id}`;
            return (
              <li key={b.id}>
                <Link
                  href={`/boards/${b.id}`}
                  className={`flex items-center gap-2.5 rounded-md py-1.5 pl-4 pr-2 text-sm hover:bg-wash ${
                    active ? "bg-ochre-tint font-medium" : ""
                  }`}
                >
                  <LayoutGrid size={15} className="shrink-0 opacity-60" />
                  <span className="truncate">{b.name}</span>
                  {b.private && <Lock size={12} className="ml-auto shrink-0 text-grey" aria-label="Private" />}
                </Link>
              </li>
            );
          })}
          {dashboards.map((d) => {
            const active = pathname === `/dashboards/${d.id}`;
            return (
              <li key={d.id}>
                <Link
                  href={`/dashboards/${d.id}`}
                  className={`flex items-center gap-2.5 rounded-md py-1.5 pl-4 pr-2 text-sm hover:bg-wash ${
                    active ? "bg-ochre-tint font-medium" : ""
                  }`}
                >
                  <Gauge size={15} className="shrink-0 opacity-60" />
                  <span className="truncate">{d.name}</span>
                </Link>
              </li>
            );
          })}
          {docs.map((d) => {
            const active = pathname === `/docs/${d.id}`;
            return (
              <li key={d.id}>
                <Link
                  href={`/docs/${d.id}`}
                  className={`flex items-center gap-2.5 rounded-md py-1.5 pl-4 pr-2 text-sm hover:bg-wash ${
                    active ? "bg-ochre-tint font-medium" : ""
                  }`}
                >
                  {d.icon ? (
                    <span className="w-[15px] shrink-0 text-center text-[13px] leading-none">{d.icon}</span>
                  ) : (
                    <FileText size={15} className="shrink-0 opacity-60" />
                  )}
                  <span className={`truncate ${d.title ? "" : "text-grey"}`}>{d.title || "Untitled doc"}</span>
                  {d.private && <Lock size={12} className="ml-auto shrink-0 text-grey" aria-label="Private" />}
                </Link>
              </li>
            );
          })}
          {pending && <li className="py-1.5 pl-4 text-sm text-grey">Working…</li>}
          {!adding && workspace.boards.length === 0 && (
            <li className="py-1.5 pl-4 text-sm text-grey">No boards yet</li>
          )}
        </ul>
      )}
    </div>
  );
}
