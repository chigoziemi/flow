import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { createClient } from "@/lib/supabase/server";
import { PublicForm, type PublicFormData } from "./public-form";

export const metadata: Metadata = {
  title: "Form",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** A board's public form. No account needed: answers are added by the submit_form RPC. */
export default function FormPage({ params }: PageProps<"/f/[formId]">) {
  return (
    <div className="min-h-dvh px-safe pb-safe bg-cream">
      <div className="mx-auto max-w-2xl px-5 py-10 sm:py-16">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-lg border border-line bg-paper" />}>
          <FormLoader params={params} />
        </Suspense>
        <p className="mt-8 flex items-center justify-center gap-2 text-xs text-grey">
          Made with <Logo className="scale-90 text-ink" />
        </p>
      </div>
    </div>
  );
}

async function FormLoader({ params }: { params: PageProps<"/f/[formId]">["params"] }) {
  const { formId } = await params;
  const form = /^[0-9a-f-]{36}$/i.test(formId)
    ? ((await (await createClient()).rpc("get_public_form", { p_form_id: formId })).data as PublicFormData | null)
    : null;

  if (!form) {
    return (
      <div className="rounded-lg border border-line bg-paper px-8 py-16 text-center">
        <p className="font-serif text-3xl">This form is closed.</p>
        <p className="mt-2 text-grey">It isn&apos;t accepting responses right now, or the link is wrong.</p>
      </div>
    );
  }
  return <PublicForm form={form} />;
}
