"use client";

import "@blocknote/mantine/style.css";
import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu } from "@blocknote/core/extensions";
import { withCollaboration } from "@blocknote/core/yjs";
import { BlockNoteView, type Theme } from "@blocknote/mantine";
import {
  FormattingToolbar,
  FormattingToolbarController,
  getDefaultReactSlashMenuItems,
  getFormattingToolbarItems,
  SuggestionMenuController,
  useBlockNoteEditor,
  useComponentsContext,
  useCreateBlockNote,
  type DefaultReactSuggestionItem,
} from "@blocknote/react";
import { LayoutGrid, ListPlus, Rows3 } from "lucide-react";
import { useEffect } from "react";
import { resolveDocFileUrl, uploadDocFile } from "@/lib/docs/files";
import type { DocSync, Me } from "@/lib/docs/sync";
import { docSchema } from "./blocks";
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
};

/** The block editor, bound to the doc's shared Yjs fragment. Loaded only in the browser. */
export default function DocEditor({ sync, me, editable, onReady }: Props) {
  const ctx = useDocContext();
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
    }),
    [sync],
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
    </BlockNoteView>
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
