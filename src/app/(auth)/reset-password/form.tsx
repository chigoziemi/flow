"use client";

import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { setNewPassword } from "./actions";

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(setNewPassword, null);
  // Arriving from an invite: also ask for a name, so teammates see who joined.
  const welcome = useSearchParams().get("welcome") === "1";

  return (
    <>
      <form id="cancel-reset" action="/auth/signout" method="post" hidden />
      <form action={action} className="space-y-5">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl">{welcome ? "Welcome to Flow" : "Choose a new password"}</h1>
          <p className="text-grey">
            {welcome ? "Set up your account to join your team." : "You\u2019ll use it the next time you sign in."}
          </p>
        </div>

        {welcome && (
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Your name</span>
            <input
              name="full_name"
              autoComplete="name"
              autoFocus
              maxLength={120}
              className="w-full rounded-md border border-line bg-paper px-3 py-2 outline-none focus:border-ink"
            />
          </label>
        )}

        <PasswordInput label={welcome ? "Password" : "New password"} autoComplete="new-password" autoFocus={!welcome} />

        {state?.error && (
          <p role="alert" className="rounded-md bg-oxblood-tint px-3 py-2 text-sm text-oxblood">
            {state.error}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-md bg-black px-4 py-2.5 font-medium text-cream transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Saving…" : welcome ? "Join Flow" : "Save password"}
        </button>

        <p className="text-center text-sm text-grey">
          <button
            type="submit"
            form="cancel-reset"
            className="font-medium text-link underline-offset-2 hover:underline"
          >
            Cancel and sign out
          </button>
        </p>
      </form>
    </>
  );
}
