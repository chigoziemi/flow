"use client";

import "@blocknote/mantine/style.css";
import type { Block, BlockNoteEditor } from "@blocknote/core";
import { withCollaboration } from "@blocknote/core/yjs";
import { BlockNoteView, type Theme } from "@blocknote/mantine";
import { useCreateBlockNote } from "@blocknote/react";
import { useEffect } from "react";
import { resolveDocFileUrl, uploadDocFile } from "@/lib/docs/files";
import type { DocSync, Me } from "@/lib/docs/sync";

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
  onReady?: (editor: BlockNoteEditor) => void;
};

/** The block editor, bound to the doc's shared Yjs fragment. Loaded only in the browser. */
export default function DocEditor({ sync, me, editable, onReady }: Props) {
  const editor = useCreateBlockNote(
    withCollaboration({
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
  );

  useEffect(() => {
    sync.setTextSource(() => blocksToText(editor.document));
    onReady?.(editor as unknown as BlockNoteEditor);
  }, [editor, sync, onReady]);

  return <BlockNoteView editor={editor} editable={editable} theme={THEME} className="flow-doc" />;
}

/** Plain text of the blocks, a line per block, for search and previews. */
function blocksToText(blocks: Block[]): string {
  const lines: string[] = [];
  const inline = (content: unknown): string => {
    if (!Array.isArray(content)) return "";
    return content
      .map((c: { type?: string; text?: string; content?: unknown }) =>
        c.type === "text" ? (c.text ?? "") : c.type === "link" ? inline(c.content) : "",
      )
      .join("");
  };
  const walk = (list: Block[]) => {
    for (const b of list) {
      const content = b.content as unknown;
      if (Array.isArray(content)) {
        const text = inline(content);
        if (text) lines.push(text);
      } else if (content && typeof content === "object" && "rows" in content) {
        for (const row of (content as { rows: { cells: unknown[] }[] }).rows) {
          lines.push(
            row.cells
              .map((cell) => inline(Array.isArray(cell) ? cell : (cell as { content?: unknown })?.content))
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
