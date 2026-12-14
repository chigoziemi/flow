"use client";

import { useActionState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { setNewPassword } from "./actions";

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(setNewPassword, null);

  return (
    <>
      <form id="cancel-reset" action="/auth/signout" method="post" hidden />
      <form action={action} className="space-y-5">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl">Choose a new password</h1>
          <p className="text-grey">You&apos;ll use it the next time you sign in.</p>
        </div>

        <PasswordInput label="New password" autoComplete="new-password" autoFocus />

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
          {pending ? "Saving…" : "Save password"}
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
