"use client";

import { Check, Copy, KeyRound } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { timeAgo } from "@/lib/time";
import { createApiToken, revokeApiToken } from "./actions";

export type ApiToken = { id: string; name: string; hint: string; created_at: string; last_used_at: string | null };

export function ApiTokens({ tokens }: { tokens: ApiToken[] }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<{ name: string; token: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  const ask = useConfirm();

  return (
    <section className="rounded-xl border border-line bg-paper p-6" aria-labelledby="api-title">
      <h2 id="api-title" className="font-serif text-2xl">
        API tokens
      </h2>
      <p className="mt-0.5 text-sm text-grey">
        Let your own scripts and tools read and change your boards. A token can do anything you can, on every board you
        can open in workspaces on the Business plan. <Link href="/developers" className="text-ink underline underline-offset-2">Read the API guide</Link>.
      </p>

      {fresh && (
        <div className="mt-5 rounded-lg border border-[var(--label-sage)] bg-wash px-4 py-3" role="status">
          <p className="text-sm font-medium">Copy your new token for {fresh.name} now. You won&apos;t see it again.</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-line bg-paper px-2.5 py-1.5 font-mono text-xs" aria-label="New API token">
              {fresh.token}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(fresh.token).then(() => setCopied(true));
              }}
              className="flex items-center gap-1.5 rounded-md border border-line bg-paper px-3 py-1.5 text-sm hover:bg-wash"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <button type="button" onClick={() => setFresh(null)} className="mt-2 text-sm text-grey underline underline-offset-2">
            Done
          </button>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          startTransition(async () => {
            const res = await createApiToken(name);
            if ("error" in res && res.error) setError(res.error);
            else if ("token" in res && res.token) {
              setFresh({ name: name.trim(), token: res.token });
              setCopied(false);
              setName("");
            }
          });
        }}
        className="mt-5 flex flex-wrap items-end gap-2"
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <label htmlFor="token-name" className="block text-sm font-medium">
            New token
          </label>
          <input
            id="token-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder="What it's for, e.g. Zapier or a nightly report"
            className="w-full rounded-md border border-line bg-paper px-3 py-2 outline-none focus:border-ink"
          />
        </div>
        <button
          type="submit"
          disabled={pending || !name.trim()}
          className="rounded-md bg-black px-4 py-2 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-40"
        >
          {pending ? "Making…" : "Make token"}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-sm text-oxblood">
          {error}
        </p>
      )}

      {tokens.length > 0 && (
        <ul className="mt-6 divide-y divide-line rounded-lg border border-line">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-4 py-3">
              <KeyRound size={16} className="shrink-0 text-grey" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{t.name}</p>
                <p className="text-xs text-grey">
                  Ends in …{t.hint} · made {timeAgo(t.created_at)} ·{" "}
                  {t.last_used_at ? `last used ${timeAgo(t.last_used_at)}` : "never used"}
                </p>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={async () => {
                  if (
                    !(await ask({
                      title: `Revoke "${t.name}"?`,
                      message: "Anything using this token stops working straight away. This can't be undone.",
                      confirmLabel: "Revoke",
                    }))
                  )
                    return;
                  startTransition(async () => {
                    const res = await revokeApiToken(t.id);
                    toast(res.error ?? "Token revoked");
                  });
                }}
                className="rounded-md px-2 py-1 text-xs text-oxblood hover:bg-oxblood-tint"
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
