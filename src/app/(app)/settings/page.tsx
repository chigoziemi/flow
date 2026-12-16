import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getShell } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import type { DeletionCheck } from "@/lib/account";
import { ApiTokens } from "./api-tokens";
import { DeleteAccount } from "./delete-account";
import { SettingsForms } from "./settings-forms";

export const metadata: Metadata = { title: "Account settings" };

export default function SettingsPage() {
  return (
    <div className="scroll-quiet h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-8">
        <h1 className="font-serif text-4xl">Account settings</h1>
        <p className="mt-1 text-grey">How you appear to your team, how you sign in, your API tokens, and deleting your account.</p>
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
  const [{ data: tokens }, { data: check }] = await Promise.all([
    supabase.from("api_tokens").select("id, name, hint, created_at, last_used_at").order("created_at", { ascending: false }),
    supabase.rpc("account_deletion_check"),
  ]);
  return (
    <>
      <SettingsForms profile={shell.profile} />
      <div className="mt-8">
        <ApiTokens tokens={tokens ?? []} />
      </div>
      {check && (
        <div className="mt-8">
          <DeleteAccount check={check as unknown as DeletionCheck} />
        </div>
      )}
    </>
  );
}
