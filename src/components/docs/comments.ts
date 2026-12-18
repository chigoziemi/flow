import { ThreadStoreAuth, type CommentData, type ThreadData } from "@blocknote/core/comments";
import { YjsThreadStore } from "@blocknote/core/yjs";
import type { User } from "@blocknote/core";
import type * as Y from "yjs";
import { colorHex } from "@/lib/colors";
import type { Member } from "@/lib/types";
import { inlineText } from "./inline-text";

/**
 * Comments on doc text. Threads are stored in the doc's own Yjs data (a "threads" map), so
 * they sync live and save with the doc, and the highlighted text they point at moves with
 * edits. Only people who can edit the doc can comment; viewers can read the comments.
 */

/** Viewers: read threads, change nothing. */
export class ReadOnlyThreadAuth extends ThreadStoreAuth {
  canCreateThread() {
    return false;
  }
  canAddComment() {
    return false;
  }
  canUpdateComment() {
    return false;
  }
  canDeleteComment() {
    return false;
  }
  canDeleteThread() {
    return false;
  }
  canResolveThread() {
    return false;
  }
  canUnresolveThread() {
    return false;
  }
  canAddReaction() {
    return false;
  }
  canDeleteReaction() {
    return false;
  }
}

/** Editors: anyone can comment, reply, react and resolve; people edit or delete only their own comments. */
export class EditorThreadAuth extends ThreadStoreAuth {
  constructor(private readonly userId: string) {
    super();
  }
  canCreateThread() {
    return true;
  }
  canAddComment() {
    return true;
  }
  canUpdateComment(comment: CommentData) {
    return comment.userId === this.userId;
  }
  canDeleteComment(comment: CommentData) {
    return comment.userId === this.userId;
  }
  canDeleteThread(thread: ThreadData) {
    return thread.comments[0]?.userId === this.userId;
  }
  canResolveThread() {
    return true;
  }
  canUnresolveThread() {
    return true;
  }
  canAddReaction(comment: CommentData, emoji?: string) {
    if (!emoji) return true;
    return !comment.reactions.some((r) => r.emoji === emoji && r.userIds.includes(this.userId));
  }
  canDeleteReaction(comment: CommentData, emoji?: string) {
    if (!emoji) return true;
    return comment.reactions.some((r) => r.emoji === emoji && r.userIds.includes(this.userId));
  }
}

/** Who to tell about a comment, and what it said. */
export type CommentNotice = { userIds: string[]; excerpt: string };

/** The Yjs thread store, plus a notice after each new thread or reply. */
export class FlowThreadStore extends YjsThreadStore {
  constructor(
    userId: string,
    threads: Y.Map<unknown>,
    auth: ThreadStoreAuth,
    onComment: (notice: CommentNotice & { kind: "thread" | "reply" }) => void,
  ) {
    super(userId, threads, auth);
    const createThread = this.createThread;
    this.createThread = async (options) => {
      const thread = await createThread(options);
      onComment({ kind: "thread", userIds: [], excerpt: commentText(options.initialComment.body) });
      return thread;
    };
    const addComment = this.addComment;
    this.addComment = async (options) => {
      // Everyone already in the thread hears about a reply.
      const before = this.getThread(options.threadId);
      const comment = await addComment(options);
      const userIds = [...new Set(before.comments.map((c) => c.userId))];
      onComment({ kind: "reply", userIds, excerpt: commentText(options.comment.body) });
      return comment;
    };
  }
}

/** Plain text of a comment's blocks. */
export function commentText(body: unknown): string {
  if (!Array.isArray(body)) return "";
  return body
    .map((b: { content?: unknown }) => inlineText(b.content))
    .filter(Boolean)
    .join(" ")
    .trim();
}

/** Comment authors: name and an initials avatar in their Flow colour. */
export function toCommentUser(member: Member | undefined, id: string): User {
  const name = member?.full_name || member?.email || "Former member";
  const color = member ? colorHex(member.avatar_color) : "#a8a49b";
  return { id, username: name, avatarUrl: initialsAvatar(name, color), color };
}

function initialsAvatar(name: string, color: string) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="32" fill="${color}"/><text x="32" y="41" font-family="IBM Plex Sans,Segoe UI,sans-serif" font-size="24" font-weight="600" fill="#fff" text-anchor="middle">${initials.replace(/[<&>"]/g, "")}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
