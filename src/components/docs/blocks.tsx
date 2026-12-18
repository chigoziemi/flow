"use client";

import { BlockNoteSchema, defaultBlockSpecs, defaultInlineContentSpecs } from "@blocknote/core";
import { createReactBlockSpec, createReactInlineContentSpec } from "@blocknote/react";
import { ExternalLink, LayoutGrid, Lock } from "lucide-react";
import { colorVar, initials } from "@/lib/colors";
import { formatDate, isIsoDate } from "@/lib/dates";
import { useBoardSnapshot, type BoardSnapshot } from "@/lib/docs/embeds";
import type { Item } from "@/lib/types";
import { asPeople } from "@/lib/values";
import { useDocContext } from "./doc-context";

const ROW_LIMIT = 40;

// ---------- Board block: a live table of a board ----------
const BoardBlock = createReactBlockSpec(
  { type: "board", propSchema: { boardId: { default: "" } }, content: "none" },
  {
    render: ({ block, editor }) => {
      const boardId = block.props.boardId;
      return (
        <div className="flow-embed w-full" contentEditable={false}>
          {boardId ? (
            <BoardEmbed boardId={boardId} />
          ) : (
            <BoardChooser onChoose={(id) => editor.updateBlock(block, { props: { boardId: id } })} />
          )}
        </div>
      );
    },
  },
);

function BoardChooser({ onChoose }: { onChoose: (id: string) => void }) {
  const { boards, editable } = useDocContext();
  if (!editable) return <p className="rounded-lg border border-dashed border-line px-4 py-3 text-sm text-grey">No board chosen</p>;
  return (
    <div className="rounded-lg border border-dashed border-line px-4 py-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        <LayoutGrid size={15} className="text-grey" /> Show a board here
      </p>
      {boards.length === 0 ? (
        <p className="mt-1 text-sm text-grey">This workspace has no boards yet.</p>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {boards.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onChoose(b.id)}
              className="rounded-md border border-line bg-paper px-2.5 py-1 text-sm hover:bg-wash"
            >
              {b.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function BoardEmbed({ boardId }: { boardId: string }) {
  const snap = useBoardSnapshot(boardId);
  const { members } = useDocContext();
  if (snap.status === "loading") {
    return <div className="h-28 animate-pulse rounded-lg border border-line bg-wash/50" aria-label="Loading board" />;
  }
  if (snap.status === "denied" || !snap.board) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-line px-4 py-3 text-sm text-grey">
        <Lock size={14} /> You don&apos;t have access to this board, or it was deleted.
      </div>
    );
  }
  const status = snap.columns.find((c) => c.type === "status");
  const person = snap.columns.find((c) => c.type === "person");
  const date = snap.columns.find((c) => c.type === "date");
  const top = snap.items.filter((i) => !i.parent_id);
  const memberById = new Map(members.map((m) => [m.id, m]));
  // Rows per group, cut off at ROW_LIMIT across the whole table.
  const sections: { group: (typeof snap.groups)[number]; rows: Item[] }[] = [];
  let room = ROW_LIMIT;
  for (const g of snap.groups) {
    const rows = top.filter((i) => i.group_id === g.id).slice(0, Math.max(room, 0));
    room -= rows.length;
    if (rows.length) sections.push({ group: g, rows });
  }

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-paper text-sm" aria-label={`Board: ${snap.board.name}`}>
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <LayoutGrid size={15} className="text-grey" />
        <span className="font-medium">{snap.board.name}</span>
        <span className="text-xs text-grey">
          {top.length} {top.length === 1 ? snap.board.item_label.toLowerCase() : `${snap.board.item_label.toLowerCase()}s`}
        </span>
        <a href={`/boards/${boardId}`} className="ml-auto flex items-center gap-1 text-xs text-link hover:underline">
          Open board <ExternalLink size={12} />
        </a>
      </div>
      {top.length === 0 ? (
        <p className="px-3 py-4 text-grey">No {snap.board.item_label.toLowerCase()}s yet.</p>
      ) : (
        <table className="w-full table-fixed">
          <thead>
            <tr className="text-left text-xs text-grey">
              <th className="px-3 py-1.5 font-normal">{snap.board.item_label}</th>
              {status && <th className="w-32 px-2 py-1.5 font-normal">{status.title}</th>}
              {person && <th className="w-24 px-2 py-1.5 font-normal">{person.title}</th>}
              {date && <th className="w-28 px-2 py-1.5 font-normal">{date.title}</th>}
            </tr>
          </thead>
          {sections.map(({ group: g, rows: visible }) => {
            return (
              <tbody key={g.id}>
                <tr>
                  <td colSpan={4} className="px-3 pb-1 pt-2.5 text-xs font-medium" style={{ color: colorVar(g.color) }}>
                    {g.title}
                  </td>
                </tr>
                {visible.map((i) => (
                  <tr key={i.id} className="border-t border-line/70 hover:bg-wash">
                    <td className="truncate py-1.5 pl-3 pr-2" style={{ boxShadow: `inset 3px 0 ${colorVar(g.color)}` }}>
                      <a href={`/boards/${boardId}?item=${i.id}`} className="hover:underline">
                        {i.name}
                      </a>
                    </td>
                    {status && (
                      <td className="px-2 py-1">
                        <StatusPill snap={snap} item={i} />
                      </td>
                    )}
                    {person && (
                      <td className="px-2 py-1">
                        <div className="flex -space-x-1">
                          {asPeople(i.data[person.id]).slice(0, 3).map((id) => {
                            const m = memberById.get(id);
                            return (
                              <span
                                key={id}
                                title={m?.full_name || m?.email || undefined}
                                style={{ background: colorVar(m?.avatar_color) }}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-medium text-white ring-2 ring-paper"
                              >
                                {initials(m?.full_name, m?.email)}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                    )}
                    {date && (
                      <td className="truncate px-2 py-1 text-grey">
                        {isIsoDate(i.data[date.id]) ? formatDate(i.data[date.id] as string) : ""}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      )}
      {top.length > ROW_LIMIT && (
        <a href={`/boards/${boardId}`} className="block border-t border-line px-3 py-2 text-xs text-link hover:underline">
          {top.length - ROW_LIMIT} more on the board
        </a>
      )}
    </div>
  );
}

function StatusPill({ snap, item, small }: { snap: BoardSnapshot; item: Item; small?: boolean }) {
  const status = snap.columns.find((c) => c.type === "status");
  if (!status) return null;
  const label = status.settings.labels?.find((l) => l.id === item.data[status.id]);
  if (!label && small) return null;
  return (
    <span
      className={`inline-block max-w-full truncate rounded text-center font-medium ${
        small ? "px-1.5 text-[11px] leading-[18px]" : "w-full px-2 py-0.5 text-xs"
      } ${label ? "text-white" : "text-grey"}`}
      style={{ background: label ? colorVar(label.color) : "var(--wash)" }}
    >
      {label?.text || "–"}
    </span>
  );
}

// ---------- Item chip ----------
const ItemChip = createReactInlineContentSpec(
  {
    type: "item",
    propSchema: { itemId: { default: "" }, boardId: { default: "" }, name: { default: "" } },
    content: "none",
  },
  {
    render: ({ inlineContent }) => <ItemChipView {...inlineContent.props} />,
  },
);

function ItemChipView({ itemId, boardId, name }: { itemId: string; boardId: string; name: string }) {
  const snap = useBoardSnapshot(boardId);
  const item = snap.items.find((i) => i.id === itemId);
  const base =
    "mx-0.5 inline-flex max-w-full items-center gap-1.5 rounded-md border border-line bg-paper px-1.5 align-baseline text-[0.92em] leading-[1.6]";
  if (snap.status === "denied") {
    return (
      <span className={`${base} text-grey`} title="You don't have access to this item's board">
        <Lock size={11} /> Item
      </span>
    );
  }
  if (snap.status === "ok" && !item) {
    return (
      <span className={`${base} text-grey line-through`} title="This item was deleted">
        {name || "Deleted item"}
      </span>
    );
  }
  return (
    <a href={`/boards/${boardId}?item=${itemId}`} className={`${base} no-underline hover:bg-wash`} data-item-chip={itemId}>
      <LayoutGrid size={11} className="shrink-0 text-grey" />
      <span className="truncate">{item?.name ?? name}</span>
      {item && <StatusPill snap={snap} item={item} small />}
    </a>
  );
}

// ---------- @mention ----------
const Mention = createReactInlineContentSpec(
  { type: "mention", propSchema: { userId: { default: "" }, name: { default: "" } }, content: "none" },
  {
    render: ({ inlineContent }) => (
      <span
        className="rounded bg-oxblood-tint px-1 font-medium text-oxblood"
        data-mention={inlineContent.props.userId}
      >
        @{inlineContent.props.name}
      </span>
    ),
  },
);

export const docSchema = BlockNoteSchema.create({
  blockSpecs: { ...defaultBlockSpecs, board: BoardBlock() },
  inlineContentSpecs: { ...defaultInlineContentSpecs, item: ItemChip, mention: Mention },
});
