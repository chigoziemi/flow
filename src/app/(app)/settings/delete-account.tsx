"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/ui/confirm";
import { PasswordInput } from "@/components/ui/password-input";
import type { DeletionCheck } from "@/lib/account";
import { deleteMyAccount } from "./actions";

export function DeleteAccount({ check }: { check: DeletionCheck }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ask = useConfirm();
  const blocked = check.blockers.length > 0;

  return (
    <section className="rounded-xl border border-oxblood/30 bg-paper p-6" aria-labelledby="delete-account-title">
      <h2 id="delete-account-title" className="font-serif text-2xl">
        Delete account
      </h2>
      <p className="mt-0.5 text-sm text-grey">
        Removes you from every workspace and signs you out everywhere. Your comments stay on shared boards, shown as
        “Former member”. This can’t be undone.
      </p>

      {blocked ? (
        <div className="mt-6 space-y-2">
          <p className="text-sm font-medium">Before you can delete your account:</p>
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            {check.blockers.map((b) => (
              <li key={b.workspace_id}>
                {b.reason === "shared" ? (
                  <>
                    You own <span className="font-medium">“{b.name}”</span>, which other people use. Open its members
                    from the sidebar and make one of them the owner.
                  </>
                ) : (
                  <>
                    <span className="font-medium">“{b.name}”</span> has a paid plan.{" "}
                    <Link href={`/workspaces/${b.workspace_id}/billing`} className="text-link underline-offset-2 hover:underline">
                      Cancel it in billing
                    </Link>{" "}
                    first.
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <form
          className="mt-6 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const password = String(new FormData(e.currentTarget).get("password") ?? "");
            setError(null);
            if (!password) {
              setError("Enter your password to confirm.");
              return;
            }
            const gone = check.deletes.map((d) => `“${d.name}”`).join(", ");
            const ok = await ask({
              title: "Delete your account?",
              message: check.deletes.length
                ? `Only you use ${gone}, so ${check.deletes.length === 1 ? "it is" : "they are"} deleted too, with every board and file in ${check.deletes.length === 1 ? "it" : "them"}.`
                : "You'll be removed from every workspace you're in.",
              confirmLabel: "Delete my account",
            });
            if (!ok) return;
            startTransition(async () => {
              const res = await deleteMyAccount(password);
              if (res?.error) setError(res.error);
            });
          }}
        >
          {check.deletes.length > 0 && (
            <p className="text-sm">
              These workspaces are only used by you and will be deleted with your account:{" "}
              <span className="font-medium">{check.deletes.map((d) => d.name).join(", ")}</span>.
            </p>
          )}
          <PasswordInput label="Your password" id="delete-password" name="password" autoComplete="current-password" />
          {error && (
            <p role="alert" className="text-sm text-oxblood">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={pending}
            className="rounded-md bg-[var(--label-oxblood)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-40"
          >
            {pending ? "Deleting…" : "Delete account"}
          </button>
        </form>
      )}
    </section>
  );
}
