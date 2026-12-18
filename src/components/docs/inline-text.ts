type Inline = { type?: string; text?: string; content?: unknown; props?: Record<string, string> };

/** Plain text of some inline content (mentions as @name, item chips as their name). */
export function inlineText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return (content as Inline[])
    .map((c) =>
      c.type === "text"
        ? (c.text ?? "")
        : c.type === "link"
          ? inlineText(c.content)
          : c.type === "mention"
            ? `@${c.props?.name ?? ""}`
            : c.type === "item"
              ? (c.props?.name ?? "")
              : "",
    )
    .join("");
}
