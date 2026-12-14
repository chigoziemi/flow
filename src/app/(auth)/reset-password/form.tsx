"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { friendlyAuthError } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/client";

export function ResetPasswordForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    setPending(true);
    setError(null);
    const supabase = createClient();
    const { data, error } = await supabase.auth.updateUser({ password });
    if (error || !data.user.email) {
      setError(friendlyAuthError(error?.message ?? "Something went wrong. Try again."));
      setPending(false);
      return;
    }
    // Swap the link's session for a normal password session, then sign out
    // every other device, so the reset link's session is no longer usable.
    const signIn = await supabase.auth.signInWithPassword({ email: data.user.email, password });
    if (signIn.error) {
      setError(friendlyAuthError(signIn.error.message));
      setPending(false);
      return;
    }
    await supabase.auth.signOut({ scope: "others" });
    router.replace("/home");
    router.refresh();
  }

  return (
    <>
      <form id="cancel-reset" action="/auth/signout" method="post" hidden />
      <form onSubmit={onSubmit} className="space-y-5">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl">Choose a new password</h1>
          <p className="text-grey">You&apos;ll use it the next time you sign in.</p>
        </div>

        <PasswordInput label="New password" autoComplete="new-password" autoFocus />

        {error && (
          <p role="alert" className="rounded-md bg-oxblood-tint px-3 py-2 text-sm text-oxblood">
            {error}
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
