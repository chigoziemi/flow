"use client";

import type { BlockNoteEditor } from "@blocknote/core";
import { createContext, useContext } from "react";
import type { Member, WorkspaceRole } from "@/lib/types";
import type { CommentNotice } from "./comments";

/** What blocks inside a doc need from the page around them. */
export type DocContextValue = {
  docId: string;
  editable: boolean;
  boards: { id: string; name: string }[];
  members: (Member & { role: WorkspaceRole })[];
  /** Everyone in the workspace, for showing who wrote a comment. */
  allMembers: Member[];
  /** Opens the "link an item" search; the chosen item is inserted at the cursor. */
  pickItem: (editor: AnyEditor) => void;
  /** Turns the selected lines into items on a board. */
  createItems: (editor: AnyEditor) => void;
  /** After a mention is inserted: notify that person. */
  mentioned: (userId: string, name: string) => void;
  /** After a comment or reply is posted: notify the people it concerns. */
  commented: (notice: CommentNotice & { kind: "thread" | "reply" }) => void;
};

// Custom schemas make the editor's types very deep; blocks only need the basics.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyEditor = BlockNoteEditor<any, any, any>;

export const DocContext = createContext<DocContextValue | null>(null);

export function useDocContext() {
  const ctx = useContext(DocContext);
  if (!ctx) throw new Error("DocContext missing");
  return ctx;
}
