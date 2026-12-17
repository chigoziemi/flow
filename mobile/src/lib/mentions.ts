/** Copied from the web app (src/lib/mentions.ts): keep the two in step. */
/**
 * Updates store mentions inline as @[Name](user-id). In the editor they show as
 * plain "@Name" text, with the ids kept alongside until the update is posted.
 */
export type Mention = { id: string; name: string };

export const MENTION_RE = /@\[([^\]]{1,200})\]\(([0-9a-fA-F-]{36})\)/g;

/** Names can't contain the characters the token format uses. */
export function mentionName(name: string) {
  return name.replace(/[[\]()]/g, "").trim() || "someone";
}

export function serialize(text: string, mentions: Mention[]) {
  let out = text;
  // Longest names first, so "@Ann Lee" isn't eaten by "@Ann".
  for (const m of [...mentions].sort((a, b) => b.name.length - a.name.length)) {
    out = out.split(`@${m.name}`).join(`@[${m.name}](${m.id})`);
  }
  return out;
}

export function deserialize(body: string): { text: string; mentions: Mention[] } {
  const mentions: Mention[] = [];
  const text = body.replace(MENTION_RE, (_, name: string, id: string) => {
    if (!mentions.some((m) => m.id === id)) mentions.push({ id, name });
    return `@${name}`;
  });
  return { text, mentions };
}

/** Body as display parts: plain text and mention chips. */
export function parts(body: string): ({ text: string } | { mention: Mention })[] {
  const out: ({ text: string } | { mention: Mention })[] = [];
  let last = 0;
  for (const m of body.matchAll(MENTION_RE)) {
    if (m.index > last) out.push({ text: body.slice(last, m.index) });
    out.push({ mention: { name: m[1], id: m[2] } });
    last = m.index + m[0].length;
  }
  if (last < body.length) out.push({ text: body.slice(last) });
  return out;
}

/** One-line preview, mentions as @Name. */
export function plain(body: string) {
  return body.replace(MENTION_RE, (_, name: string) => `@${name}`);
}
