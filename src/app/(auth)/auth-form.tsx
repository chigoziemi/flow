"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { friendlyAuthError, siteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/client";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error"));
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    const supabase = createClient();
    setPending(true);
    setError(null);

    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setError(friendlyAuthError(error.message));
        setPending(false);
        return;
      }
      router.replace(next);
      router.refresh();
      return;
    }

    const fullName = String(form.get("full_name")).trim();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: `${siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
    if (error) {
      setError(friendlyAuthError(error.message));
      setPending(false);
      return;
    }
    if (data.session) {
      // Email confirmation is off for this project: go straight in.
      router.replace(next);
      router.refresh();
      return;
    }
    setSentTo(email);
    setPending(false);
  }

  if (sentTo) {
    return (
      <div className="space-y-3">
        <h1 className="font-serif text-3xl">Check your inbox</h1>
        <p className="text-grey">
          We sent a confirmation link to <span className="text-ink font-medium">{sentTo}</span>.
          Open it on this device to finish setting up Flow.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="space-y-1">
        <h1 className="font-serif text-3xl">
          {mode === "login" ? "Welcome back" : "Create your account"}
        </h1>
        <p className="text-grey">
          {mode === "login"
            ? "Sign in to pick up where your team left off."
            : "Start planning and tracking your team's work."}
        </p>
      </div>

      {mode === "login" && params.get("deleted") === "1" && (
        <p role="status" className="rounded-md bg-paper px-3 py-2 text-sm text-grey">
          Your account has been deleted. Thanks for using Flow.
        </p>
      )}

      {mode === "signup" && (
        <Field label="Full name" name="full_name" autoComplete="name" required />
      )}
      <Field label="Work email" name="email" type="email" autoComplete="email" required />
      <PasswordInput
        autoComplete={mode === "login" ? "current-password" : "new-password"}
        aside={
          mode === "login" && (
            <Link href="/forgot-password" className="text-sm text-link underline-offset-2 hover:underline">
              Forgot password?
            </Link>
          )
        }
      />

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
        {pending ? "Just a moment…" : mode === "login" ? "Sign in" : "Create account"}
      </button>

      <p className="text-center text-sm text-grey">
        {mode === "login" ? "New to Flow? " : "Already have an account? "}
        <Link
          href={`${mode === "login" ? "/signup" : "/login"}${next !== "/home" ? `?next=${encodeURIComponent(next)}` : ""}`}
          className="font-medium text-link underline-offset-2 hover:underline"
        >
          {mode === "login" ? "Create an account" : "Sign in"}
        </Link>
      </p>
    </form>
  );
}

function Field(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string; name: string }) {
  const { label, ...input } = props;
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      <input
        {...input}
        className="w-full rounded-md border border-line bg-paper px-3 py-2 outline-none transition-colors focus:border-ink"
      />
    </label>
  );
}

/** Only allow redirects within the app. */
function safeNext(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/home";
  return value;
}
