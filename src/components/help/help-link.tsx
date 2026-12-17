import { CircleHelp } from "lucide-react";

/** "Learn how" link to a Help centre article, opened in a new tab so nobody loses their place. */
export function HelpLink({ article, children = "Learn how", className = "" }: { article: string; children?: React.ReactNode; className?: string }) {
  return (
    <a
      href={`/help/${article}`}
      target="_blank"
      rel="noopener"
      className={`inline-flex items-center gap-1 text-sm text-link underline-offset-2 hover:underline ${className}`}
    >
      <CircleHelp size={14} aria-hidden />
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
