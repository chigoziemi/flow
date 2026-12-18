"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { AppearanceSettings } from "@/components/appearance";
import { Avatar } from "@/components/ui/avatar";
import { PasswordInput } from "@/components/ui/password-input";
import { useToast } from "@/components/ui/toast";
import { colorVar, LABEL_COLORS } from "@/lib/colors";
import type { Profile } from "@/lib/types";
import { changePassword, setEmailDigest, updateProfile } from "./actions";

const AVATAR_COLORS = LABEL_COLORS.filter((c) => c !== "sand");

export function SettingsForms({ profile }: { profile: Profile }) {
  return (
    <div className="mt-10 space-y-8">
      <ProfileForm profile={profile} />
      <Card title="Appearance" hint="Light or dark, and the colour Flow uses for highlights. Saved to your account, so it follows you to every device.">
        <AppearanceSettings />
      </Card>
      <EmailForm profile={profile} />
      <PasswordForm />
    </div>
  );
}

function Card({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-paper p-6" aria-labelledby={`${title}-title`}>
      <h2 id={`${title}-title`} className="font-serif text-2xl">
        {title}
      </h2>
      <p className="mt-0.5 text-sm text-grey">{hint}</p>
      <div className="mt-6">{children}</div>
    </section>
  );
}

function EmailForm({ profile }: { profile: Profile }) {
  const [on, setOn] = useState(profile.email_digest);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  return (
    <Card title="Email" hint="Flow can send you a morning summary of anything you haven't seen yet.">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={on}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.checked;
            setOn(next);
            startTransition(async () => {
              const res = await setEmailDigest(next);
              if (res.error) {
                setOn(!next);
                toast(res.error);
              } else toast(next ? "Daily digest on" : "Daily digest off");
            });
          }}
          className="mt-0.5 h-4 w-4 accent-[var(--ink)]"
        />
        <span>
          <span className="block text-sm font-medium">Daily email digest</span>
          <span className="block text-sm text-grey">
            One email each morning listing unread mentions, assignments and invites. Nothing is sent on days with nothing new.
          </span>
        </span>
      </label>
    </Card>
  );
}

function ProfileForm({ profile }: { profile: Profile }) {
  const [name, setName] = useState(profile.full_name ?? "");
  const [color, setColor] = useState(profile.avatar_color);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();
  const changed = name.trim() !== (profile.full_name ?? "") || color !== profile.avatar_color;

  return (
    <Card title="Profile" hint="Your name and colour show on boards, updates and mentions.">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          startTransition(async () => {
            const res = await updateProfile(name, color);
            if (res.error) setError(res.error);
            else {
              toast("Profile saved");
              router.refresh();
            }
          });
        }}
        className="space-y-6"
      >
        <div className="flex items-center gap-4">
          <Avatar member={{ id: profile.id, full_name: name || profile.full_name, email: profile.email, avatar_color: color }} size={56} />
          <div className="min-w-0">
            <p className="truncate font-medium">{name.trim() || "Your name"}</p>
            <p className="truncate text-sm text-grey">{profile.email}</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="full-name" className="block text-sm font-medium">
            Name
          </label>
          <input
            id="full-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            required
            autoComplete="name"
            className="w-full rounded-md border border-line bg-paper px-3 py-2 outline-none focus:border-ink"
          />
        </div>

        <fieldset>
          <legend className="text-sm font-medium">Avatar colour</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {AVATAR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={c[0].toUpperCase() + c.slice(1)}
                aria-pressed={color === c}
                className={`flex h-8 w-8 items-center justify-center rounded-full ring-offset-2 ring-offset-paper ${color === c ? "ring-2 ring-ink" : ""}`}
                style={{ background: colorVar(c) }}
              >
                {color === c && <Check size={15} className="text-white" />}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <p className="text-sm font-medium">Email</p>
          <p className="text-grey">{profile.email}</p>
        </div>

        {error && (
          <p role="alert" className="text-sm text-oxblood">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={!changed || pending}
          className="rounded-md bg-black px-4 py-2 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-40"
        >
          {pending ? "Saving…" : "Save profile"}
        </button>
      </form>
    </Card>
  );
}

function PasswordForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const toast = useToast();

  return (
    <Card title="Password" hint="Enter your current password, then choose a new one.">
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setError(null);
          startTransition(async () => {
            const res = await changePassword(String(form.get("current") ?? ""), String(form.get("new") ?? ""));
            if (res.error) setError(res.error);
            else {
              formRef.current?.reset();
              toast("Password changed");
            }
          });
        }}
        className="space-y-4"
      >
        <PasswordInput label="Current password" id="current-password" name="current" autoComplete="current-password" />
        <PasswordInput label="New password" id="new-password" name="new" autoComplete="new-password" />
        {error && (
          <p role="alert" className="text-sm text-oxblood">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-black px-4 py-2 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-40"
        >
          {pending ? "Changing…" : "Change password"}
        </button>
      </form>
    </Card>
  );
}
