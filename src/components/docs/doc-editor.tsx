"use client";

import "@blocknote/mantine/style.css";
import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu } from "@blocknote/core/extensions";
import { CommentsExtension } from "@blocknote/core/comments";
import { withCollaboration } from "@blocknote/core/yjs";
import { BlockNoteView, type Theme } from "@blocknote/mantine";
import {
  FormattingToolbar,
  FormattingToolbarController,
  getDefaultReactSlashMenuItems,
  getFormattingToolbarItems,
  SuggestionMenuController,
  ThreadsSidebar,
  useThreads,
  useBlockNoteEditor,
  useComponentsContext,
  useCreateBlockNote,
  type DefaultReactSuggestionItem,
} from "@blocknote/react";
import { LayoutGrid, ListPlus, Rows3, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { resolveDocFileUrl, uploadDocFile } from "@/lib/docs/files";
import type { DocSync, Me } from "@/lib/docs/sync";
import { docSchema } from "./blocks";
import { EditorThreadAuth, FlowThreadStore, ReadOnlyThreadAuth, toCommentUser } from "./comments";
import { inlineText } from "./inline-text";
import { useDocContext, type AnyEditor } from "./doc-context";

/** Every colour is one of the app's CSS variables, so dark mode follows on its own. */
const THEME: Theme = {
  textColor: {
    primary: "var(--ink)",
    placeholder: "var(--soft)",
    menu: "var(--ink)",
    tooltip: "var(--ink)",
    hovered: "var(--ink)",
    selected: "var(--ink)",
    disabled: "var(--soft)",
    muted: "var(--grey)",
    secondary: "var(--grey)",
  },
  backgroundColor: {
    editor: "transparent",
    menu: "var(--paper)",
    tooltip: "var(--paper)",
    hovered: "var(--wash)",
    selected: "var(--ochre-tint)",
    disabled: "var(--wash)",
    muted: "var(--wash)",
  },
  border: { color: "var(--line)", colorStrong: "var(--soft)" },
  focusRing: { color: "var(--ochre)" },
  accent: { color: "var(--oxblood)" },
  fontFamily: { default: "var(--font-sans)" },
  radius: { small: "4px", medium: "6px", large: "8px" },
  shadow: { default: "0 6px 24px rgb(0 0 0 / 0.12)", subtle: "0 1px 3px rgb(0 0 0 / 0.08)" },
};

type Props = {
  sync: DocSync;
  me: Me;
  editable: boolean;
  onReady?: (editor: AnyEditor) => void;
  /** Whether the list of comment threads is open. */
  showComments: boolean;
  onCloseComments: () => void;
};

/** The block editor, bound to the doc's shared Yjs fragment. Loaded only in the browser. */
export default function DocEditor({ sync, me, editable, onReady, showComments, onCloseComments }: Props) {
  const ctx = useDocContext();
  // Comment callbacks run later, so they read the latest context through a ref.
  const ctxRef = useRef(ctx);
  useEffect(() => {
    ctxRef.current = ctx;
  }, [ctx]);
  const comments = useMemo(() => {
    const auth = editable ? new EditorThreadAuth(me.id) : new ReadOnlyThreadAuth();
    const threadStore = new FlowThreadStore(me.id, sync.ydoc.getMap("threads"), auth, (notice) =>
      ctxRef.current.commented(notice),
    );
    return CommentsExtension({
      threadStore,
      resolveUsers: async (ids) => ids.map((id) => toCommentUser(ctxRef.current.allMembers.find((m) => m.id === id), id)),
    });
  }, [sync, me.id, editable]);
  const editor = useCreateBlockNote(
    withCollaboration({
      schema: docSchema,
      collaboration: {
        fragment: sync.fragment,
        provider: sync,
        user: { name: me.name, color: me.color },
        showCursorLabels: "activity",
      },
      uploadFile: (file: File) => uploadDocFile(sync.docId, file),
      resolveFileUrl: resolveDocFileUrl,
      extensions: [comments],
    }),
    [sync, comments],
  ) as unknown as AnyEditor;

  useEffect(() => {
    sync.setTextSource(() => blocksToText(editor.document as Block[]));
    onReady?.(editor);
  }, [editor, sync, onReady]);

  const slashItems = (): DefaultReactSuggestionItem[] => [
    ...getDefaultReactSlashMenuItems(editor),
    {
      title: "Board",
      subtext: "A live table of one of this workspace's boards",
      aliases: ["board", "table", "embed", "items"],
      group: "Flow",
      icon: <LayoutGrid size={18} />,
      onItemClick: () => void insertOrUpdateBlockForSlashMenu(editor, { type: "board" }),
    },
    {
      title: "Item",
      subtext: "Link an item from a board",
      aliases: ["item", "task", "link"],
      group: "Flow",
      icon: <Rows3 size={18} />,
      onItemClick: () => ctx.pickItem(editor),
    },
  ];

  const mentionItems = (query: string): DefaultReactSuggestionItem[] => {
    const q = query.toLowerCase();
    return ctx.members
      .filter((m) => m.id !== me.id)
      .filter((m) => `${m.full_name ?? ""} ${m.email ?? ""}`.toLowerCase().includes(q))
      .slice(0, 8)
      .map((m) => {
        const name = m.full_name || m.email || "Someone";
        return {
          title: name,
          subtext: m.full_name ? (m.email ?? undefined) : undefined,
          onItemClick: () => {
            editor.insertInlineContent([{ type: "mention", props: { userId: m.id, name } }, " "]);
            ctx.mentioned(m.id, name);
          },
        };
      });
  };

  return (
    <BlockNoteView
      editor={editor}
      editable={editable}
      theme={THEME}
      className="flow-doc"
      slashMenu={false}
      formattingToolbar={false}
    >
      <SuggestionMenuController
        triggerCharacter="/"
        getItems={async (query) => filterSuggestionItems(slashItems(), query)}
      />
      <SuggestionMenuController triggerCharacter="@" getItems={async (query) => mentionItems(query)} />
      <FormattingToolbarController
        formattingToolbar={() => (
          <FormattingToolbar>
            {...getFormattingToolbarItems()}
            <CreateItemsButton key="create-items" />
          </FormattingToolbar>
        )}
      />
      {showComments && <CommentsPanel onClose={onCloseComments} />}
    </BlockNoteView>
  );
}

/** Every comment thread in the doc: a side panel on wide screens, a sheet from the bottom on phones. */
function CommentsPanel({ onClose }: { onClose: () => void }) {
  const [filter, setFilter] = useState<"open" | "resolved">("open");
  const threads = useThreads();
  const shown = [...threads.values()].filter((t) => !t.deletedAt && t.resolved === (filter === "resolved")).length;
  return (
    <aside
      aria-label="Comments"
      className="flow-comments fixed inset-x-0 bottom-0 z-40 flex max-h-[70dvh] flex-col rounded-t-xl border-t border-line bg-paper pb-safe shadow-[0_-12px_40px_rgba(0,0,0,0.15)] sm:inset-x-auto sm:bottom-0 sm:right-0 sm:top-[calc(3rem+env(safe-area-inset-top))] sm:max-h-none sm:w-96 sm:rounded-none sm:border-l sm:border-t-0 sm:shadow-[-12px_0_40px_rgba(0,0,0,0.12)]"
    >
      <header className="flex items-center gap-2 border-b border-line px-4 py-2">
        <h2 className="mr-auto font-serif text-xl">Comments</h2>
        <div role="radiogroup" aria-label="Show" className="flex rounded-lg border border-line p-0.5 text-sm">
          {(["open", "resolved"] as const).map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={filter === f}
              onClick={() => setFilter(f)}
              className={`tap rounded-md px-2.5 py-1 ${filter === f ? "bg-ink text-paper" : "text-grey hover:bg-wash"}`}
            >
              {f === "open" ? "Open" : "Resolved"}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} aria-label="Close comments" className="tap flex items-center justify-center rounded-md p-1.5 text-grey hover:bg-wash">
          <X size={18} />
        </button>
      </header>
      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto p-3">
        {shown === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-grey">
            {filter === "open"
              ? "No open comments. Select some text and choose Comment to start one."
              : "No resolved comments yet."}
          </p>
        ) : (
          <ThreadsSidebar filter={filter} sort="position" />
        )}
      </div>
    </aside>
  );
}

function CreateItemsButton() {
  const editor = useBlockNoteEditor() as unknown as AnyEditor;
  const Components = useComponentsContext()!;
  const { createItems } = useDocContext();
  return (
    <Components.FormattingToolbar.Button
      mainTooltip="Create items from these lines"
      label="Create items"
      icon={<ListPlus size={16} />}
      onClick={() => createItems(editor)}
    >
      <span className="flex items-center gap-1.5 text-sm">
        <ListPlus size={16} /> Create items
      </span>
    </Components.FormattingToolbar.Button>
  );
}

type Block = { content?: unknown; children?: Block[] };

/** Plain text of the blocks, a line per block, for search and previews. */
function blocksToText(blocks: Block[]): string {
  const lines: string[] = [];
  const walk = (list: Block[]) => {
    for (const b of list) {
      const content = b.content;
      if (Array.isArray(content)) {
        const text = inlineText(content);
        if (text) lines.push(text);
      } else if (content && typeof content === "object" && "rows" in content) {
        for (const row of (content as { rows: { cells: unknown[] }[] }).rows) {
          lines.push(
            row.cells
              .map((cell) => inlineText(Array.isArray(cell) ? cell : (cell as { content?: unknown })?.content))
              .join(" | "),
          );
        }
      }
      if (b.children?.length) walk(b.children);
    }
  };
  walk(blocks);
  return lines.join("\n");
}
