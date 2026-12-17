import Link from "next/link";
import { Lightbulb } from "lucide-react";
import { slugify } from "@/lib/help";

/**
 * Renders the Help centre's small Markdown subset as React elements (never raw HTML):
 * ## / ### headings (with anchor ids), paragraphs, "- " and "1. " lists, "> " tips,
 * **bold**, `code`, [text](/internal) and [text](https://external) links.
 */
export function Markdown({ source }: { source: string }) {
  const blocks = parse(source);
  return (
    <div className="space-y-4 leading-relaxed">
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "h2":
            return (
              <h2 key={i} id={slugify(b.text)} className="scroll-mt-6 pt-4 font-serif text-2xl leading-snug">
                {inline(b.text)}
              </h2>
            );
          case "h3":
            return (
              <h3 key={i} id={slugify(b.text)} className="scroll-mt-6 pt-1 text-base font-semibold">
                {inline(b.text)}
              </h3>
            );
          case "ul":
            return (
              <ul key={i} className="list-disc space-y-1.5 pl-5 marker:text-soft">
                {b.items.map((t, j) => (
                  <li key={j}>{inline(t)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} className="list-decimal space-y-1.5 pl-5 marker:text-grey">
                {b.items.map((t, j) => (
                  <li key={j}>{inline(t)}</li>
                ))}
              </ol>
            );
          case "tip":
            return (
              <p key={i} className="flex gap-2.5 rounded-lg bg-ochre-tint px-4 py-3 text-sm">
                <Lightbulb size={16} className="mt-0.5 shrink-0 text-ochre" aria-hidden />
                <span>{inline(b.text)}</span>
              </p>
            );
          default:
            return <p key={i}>{inline(b.text)}</p>;
        }
      })}
    </div>
  );
}

type Block =
  | { kind: "h2" | "h3" | "p" | "tip"; text: string }
  | { kind: "ul" | "ol"; items: string[] };

/** Headings of an article, for "On this page". */
export function headings(source: string): { id: string; text: string }[] {
  return parse(source)
    .filter((b): b is { kind: "h2"; text: string } => b.kind === "h2")
    .map((b) => ({ id: slugify(b.text), text: b.text.replace(/\*\*|`/g, "") }));
}

function parse(source: string): Block[] {
  const out: Block[] = [];
  const lines = source.replace(/\r/g, "").split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }
    if (line.startsWith("### ")) {
      out.push({ kind: "h3", text: line.slice(4) });
      i++;
    } else if (line.startsWith("## ")) {
      out.push({ kind: "h2", text: line.slice(3) });
      i++;
    } else if (/^- /.test(line) || /^\d+\. /.test(line)) {
      const ordered = /^\d+\. /.test(line);
      const items: string[] = [];
      while (i < lines.length) {
        const l = lines[i].trim();
        if (ordered ? /^\d+\. /.test(l) : /^- /.test(l)) items.push(l.replace(/^(- |\d+\. )/, ""));
        else if (l && !/^(#|>|- |\d+\. )/.test(l) && items.length) items[items.length - 1] += " " + l; // wrapped line
        else break;
        i++;
      }
      out.push({ kind: ordered ? "ol" : "ul", items });
    } else if (line.startsWith("> ")) {
      const parts: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) parts.push(lines[i++].trim().replace(/^>\s?/, ""));
      out.push({ kind: "tip", text: parts.join(" ") });
    } else {
      const parts: string[] = [];
      while (i < lines.length && lines[i].trim() && !/^(#|>|- |\d+\. )/.test(lines[i].trim())) parts.push(lines[i++].trim());
      out.push({ kind: "p", text: parts.join(" ") });
    }
  }
  return out;
}

/** **bold**, `code` and [links](href) inside a line. */
function inline(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(<strong key={k++} className="font-semibold">{m[1]}</strong>);
    else if (m[2] !== undefined)
      out.push(
        <code key={k++} className="rounded bg-wash px-1 py-0.5 font-mono text-[0.9em]">
          {m[2]}
        </code>,
      );
    else {
      const href = m[4];
      const cls = "text-link underline underline-offset-2 hover:opacity-80";
      out.push(
        href.startsWith("/") || href.startsWith("#") ? (
          <Link key={k++} href={href} className={cls}>
            {m[3]}
          </Link>
        ) : (
          <a key={k++} href={href} className={cls} target="_blank" rel="noopener noreferrer">
            {m[3]}
          </a>
        ),
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
