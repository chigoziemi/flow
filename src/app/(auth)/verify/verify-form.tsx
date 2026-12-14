"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { verifyEmailLink } from "./actions";

const COPY: Record<string, { title: string; body: string; button: string }> = {
  email: {
    title: "Confirm your email",
    body: "One last step: confirm this is your email address and we'll take you into Flow.",
    button: "Confirm and continue",
  },
  signup: {
    title: "Confirm your email",
    body: "One last step: confirm this is your email address and we'll take you into Flow.",
    button: "Confirm and continue",
  },
  recovery: {
    title: "Reset your password",
    body: "Continue to choose a new password for your Flow account.",
    button: "Continue",
  },
  email_change: {
    title: "Confirm your new email",
    body: "Confirm the change and we'll use this address for your Flow account from now on.",
    button: "Confirm new email",
  },
  invite: {
    title: "You're invited to Flow",
    body: "Accept the invitation, then choose a password to finish setting up your account.",
    button: "Accept invitation",
  },
  magiclink: {
    title: "Sign in to Flow",
    body: "Continue to sign in to your account.",
    button: "Sign in",
  },
};

export function VerifyForm() {
  const params = useSearchParams();
  // Read the token once, then keep it only in memory: the effect below clears it
  // from the address bar so it doesn't sit in history or show in screenshots.
  const [{ tokenHash, type }] = useState(() => ({
    tokenHash: params.get("token_hash") ?? "",
    type: params.get("type") ?? "",
  }));
  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, "", "/verify");
  }, []);
  const copy = COPY[type];
  const [state, action, pending] = useActionState(verifyEmailLink, null);

  if (!tokenHash || !copy) {
    return (
      <div className="space-y-3">
        <h1 className="font-serif text-3xl">This link isn&apos;t complete</h1>
        <p className="text-grey">Open the link again from your email, or request a new one.</p>
        <Link href="/login" className="inline-block text-sm font-medium text-link underline-offset-2 hover:underline">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5">
      <div className="space-y-1">
        <h1 className="font-serif text-3xl">{copy.title}</h1>
        <p className="text-grey">{copy.body}</p>
      </div>
      <input type="hidden" name="token_hash" value={tokenHash} />
      <input type="hidden" name="type" value={type} />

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
        {pending ? "Just a moment…" : copy.button}
      </button>

      {state?.error && (
        <p className="text-center text-sm text-grey">
          <Link
            href={type === "recovery" ? "/forgot-password" : "/login"}
            className="font-medium text-link underline-offset-2 hover:underline"
          >
            {type === "recovery" ? "Request a new reset link" : "Back to sign in"}
          </Link>
        </p>
      )}
    </form>
  );
}
