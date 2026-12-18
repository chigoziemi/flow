import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { headings, Markdown } from "@/components/help/markdown";
import { ARTICLES, getArticle } from "@/content/help";
import { CATEGORIES } from "@/lib/help";

export function generateStaticParams() {
  return ARTICLES.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: PageProps<"/help/[slug]">): Promise<Metadata> {
  const article = getArticle((await params).slug);
  return article ? { title: article.title, description: article.summary } : {};
}

// params are read inside Suspense: every guide is prerendered at build time, and when a page is
// regenerated later (after revalidatePath) Next.js treats params as request data, which must
// not be read outside a Suspense boundary or the page fails with a 500.
export default function HelpArticlePage({ params }: PageProps<"/help/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-5xl px-5 pt-8 sm:px-8" aria-busy="true" />}>
      {params.then(({ slug }) => (
        <Article slug={slug} />
      ))}
    </Suspense>
  );
}

function Article({ slug }: { slug: string }) {
  const article = getArticle(slug);
  if (!article) notFound();

  const category = CATEGORIES.find((c) => c.id === article.category)!;
  const siblings = ARTICLES.filter((a) => a.category === article.category);
  const index = ARTICLES.indexOf(article);
  const prev = ARTICLES[index - 1];
  const next = ARTICLES[index + 1];
  const toc = headings(article.body);

  return (
    <main className="mx-auto grid max-w-5xl gap-10 px-5 pb-16 pt-8 sm:px-8 lg:grid-cols-[1fr_15rem]">
      <article className="min-w-0 max-w-2xl">
        <nav aria-label="Breadcrumb" className="text-sm text-grey">
          <Link href="/help" className="hover:text-ink hover:underline hover:underline-offset-2">
            Help centre
          </Link>
          <span aria-hidden> / </span>
          <span>{category.title}</span>
        </nav>
        <h1 className="mt-3 font-serif text-4xl leading-tight">{article.title}</h1>
        <p className="mt-2 text-lg text-grey">{article.summary}</p>
        <div className="mt-6 border-t border-line pt-2">
          <Markdown source={article.body} />
        </div>

        <nav aria-label="More guides" className="mt-12 grid gap-3 border-t border-line pt-6 sm:grid-cols-2">
          {prev ? (
            <Link href={`/help/${prev.slug}`} className="rounded-lg border border-line bg-paper p-4 hover:bg-wash">
              <span className="flex items-center gap-1 text-xs text-grey">
                <ArrowLeft size={13} /> Previous
              </span>
              <span className="mt-1 block font-medium">{prev.title}</span>
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link href={`/help/${next.slug}`} className="rounded-lg border border-line bg-paper p-4 text-right hover:bg-wash">
              <span className="flex items-center justify-end gap-1 text-xs text-grey">
                Next <ArrowRight size={13} />
              </span>
              <span className="mt-1 block font-medium">{next.title}</span>
            </Link>
          )}
        </nav>
      </article>

      <aside className="space-y-8 text-sm lg:sticky lg:top-8 lg:self-start">
        {toc.length > 1 && (
          <nav aria-labelledby="toc-title" className="hidden lg:block">
            <h2 id="toc-title" className="text-xs font-medium uppercase tracking-wide text-grey">
              On this page
            </h2>
            <ul className="mt-2 space-y-1.5 border-l border-line">
              {toc.map((h) => (
                <li key={h.id}>
                  <a href={`#${h.id}`} className="-ml-px block border-l border-transparent pl-3 text-grey hover:border-ink hover:text-ink">
                    {h.text}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <nav aria-labelledby="related-title">
          <h2 id="related-title" className="text-xs font-medium uppercase tracking-wide text-grey">
            {category.title}
          </h2>
          <ul className="mt-2 space-y-1">
            {siblings.map((a) => (
              <li key={a.slug}>
                <Link
                  href={`/help/${a.slug}`}
                  aria-current={a.slug === article.slug ? "page" : undefined}
                  className={`block rounded-md px-2 py-1 ${a.slug === article.slug ? "bg-wash font-medium" : "text-grey hover:bg-wash hover:text-ink"}`}
                >
                  {a.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </aside>
    </main>
  );
}
