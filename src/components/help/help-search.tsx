"use client";

import Link from "next/link";
import { Search, X } from "lucide-react";
import { useState } from "react";

export type SearchEntry = { slug: string; title: string; summary: string; category: string; text: string };

/** Filters the Help centre's articles as you type; shows the page's normal content when empty. */
export function HelpSearch({ entries, children }: { entries: SearchEntry[]; children: React.ReactNode }) {
  const [query, setQuery] = useState("");
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const results = terms.length
    ? entries
        .map((e) => {
          const title = e.title.toLowerCase();
          const body = `${e.summary} ${e.text}`.toLowerCase();
          if (!terms.every((t) => title.includes(t) || body.includes(t))) return null;
          // Title matches first, then by how often the words appear.
          const score = terms.reduce((s, t) => s + (title.includes(t) ? 10 : 0) + body.split(t).length - 1, 0);
          return { e, score };
        })
        .filter((r): r is { e: SearchEntry; score: number } => r !== null)
        .sort((a, b) => b.score - a.score)
        .map((r) => r.e)
    : [];

  return (
    <>
      <label className="mt-6 flex max-w-xl items-center gap-3 rounded-lg border border-line bg-paper px-4 py-3 focus-within:border-ink">
        <Search size={18} className="shrink-0 text-grey" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the guides, e.g. automation, guest, formula"
          aria-label="Search the Help centre"
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-soft [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="text-grey hover:text-ink">
            <X size={16} />
          </button>
        )}
      </label>

      {terms.length ? (
        <section className="mt-8" aria-live="polite">
          <h2 className="text-sm font-medium text-grey">
            {results.length} {results.length === 1 ? "guide" : "guides"} for &ldquo;{query.trim()}&rdquo;
          </h2>
          {results.length === 0 ? (
            <p className="mt-4 text-grey">
              Nothing matches. Try another word, or browse the topics below by clearing the search.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-paper">
              {results.map((r) => (
                <li key={r.slug}>
                  <Link href={`/help/${r.slug}`} className="block px-5 py-4 hover:bg-wash">
                    <span className="block font-medium">{r.title}</span>
                    <span className="mt-0.5 block text-sm text-grey">
                      {r.category} · {r.summary}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        children
      )}
    </>
  );
}
