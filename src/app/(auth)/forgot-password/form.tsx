"use client";

import Link from "next/link";
import { useState } from "react";
import { friendlyAuthError, siteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/client";

export function ForgotPasswordForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setPending(true);
    setError(null);
    const { error } = await createClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${siteUrl()}/auth/callback?next=/reset-password`,
    });
    setPending(false);
    if (error) {
      setError(friendlyAuthError(error.message));
      return;
    }
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <div className="space-y-3">
        <h1 className="font-serif text-3xl">Check your inbox</h1>
        <p className="text-grey">
          If <span className="font-medium text-ink">{sentTo}</span> has a Flow account, we&apos;ve sent it a
          link to choose a new password. Open it on this device.
        </p>
        <Link href="/login" className="inline-block text-sm font-medium text-link underline-offset-2 hover:underline">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="space-y-1">
        <h1 className="font-serif text-3xl">Forgot your password?</h1>
        <p className="text-grey">Enter your email and we&apos;ll send you a link to choose a new one.</p>
      </div>

      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Work email</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          autoFocus
          required
          className="w-full rounded-md border border-line bg-paper px-3 py-2 outline-none transition-colors focus:border-ink"
        />
      </label>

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
        {pending ? "Sending…" : "Send reset link"}
      </button>

      <p className="text-center text-sm text-grey">
        Remembered it?{" "}
        <Link href="/login" className="font-medium text-link underline-offset-2 hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
