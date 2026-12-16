import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getShell } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { ApiTokens } from "./api-tokens";
import { SettingsForms } from "./settings-forms";

export const metadata: Metadata = { title: "Account settings" };

export default function SettingsPage() {
  return (
    <div className="scroll-quiet h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-8">
        <h1 className="font-serif text-4xl">Account settings</h1>
        <p className="mt-1 text-grey">How you appear to your team, how you sign in, and your API tokens.</p>
        <Suspense fallback={<div className="mt-10 h-64 animate-pulse rounded-lg bg-paper" />}>
          <SettingsLoader />
        </Suspense>
      </div>
    </div>
  );
}

async function SettingsLoader() {
  const shell = await getShell();
  if (!shell) redirect("/login");
  const supabase = await createClient();
  const { data: tokens } = await supabase
    .from("api_tokens")
    .select("id, name, hint, created_at, last_used_at")
    .order("created_at", { ascending: false });
  return (
    <>
      <SettingsForms profile={shell.profile} />
      <div className="mt-8">
        <ApiTokens tokens={tokens ?? []} />
      </div>
    </>
  );
}
