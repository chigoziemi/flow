import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Markdown } from "@/components/help/markdown";
import { formatNewsDate, newsId } from "@/components/help/news-date";
import { getArticle } from "@/content/help";
import { WHATS_NEW } from "@/content/whats-new";
import { MarkNewsSeen } from "@/lib/whats-new-seen";

export const metadata: Metadata = {
  title: "What's new",
  description: "New features and improvements in Flow.",
};

export default function WhatsNewPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 pb-16 pt-10 sm:px-8 sm:pt-14">
      <MarkNewsSeen />
      <h1 className="font-serif text-4xl leading-tight sm:text-5xl">What&apos;s new</h1>
      <p className="mt-3 text-lg text-grey">New features and improvements, newest first.</p>

      <ol className="mt-10 space-y-10 border-l border-line pl-6 sm:pl-8">
        {WHATS_NEW.map((n) => {
          const article = n.article ? getArticle(n.article) : undefined;
          const id = newsId(n.date, n.title);
          return (
            <li key={id} id={id} className="relative scroll-mt-8">
              <span className="absolute -left-[31px] top-1.5 h-2.5 w-2.5 rounded-full bg-ochre ring-4 ring-cream sm:-left-[39px]" aria-hidden />
              <p className="text-xs uppercase tracking-wide text-grey">{formatNewsDate(n.date)}</p>
              <h2 className="mt-1 font-serif text-2xl leading-snug">{n.title}</h2>
              <div className="mt-3">
                <Markdown source={n.body} />
              </div>
              {article && (
                <Link href={`/help/${article.slug}`} className="mt-3 inline-flex items-center gap-1 text-sm text-link underline-offset-2 hover:underline">
                  Read: {article.title} <ArrowRight size={14} />
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </main>
  );
}
