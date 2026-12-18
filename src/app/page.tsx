import {
  ArrowRight,
  CalendarDays,
  ChartGantt,
  FileInput,
  Gauge,
  MessageCircle,
  Paperclip,
  SquareKanban,
  Table2,
  Zap,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { formatPrice, PLAN_ORDER, PLANS } from "@/lib/plans";
import { TEMPLATES } from "@/lib/templates";

export const metadata: Metadata = {
  title: { absolute: "Flow: plan, track and run your team's work" },
  description:
    "Boards, automations, forms and dashboards for the way your team actually works. Plan the week, see what's stuck, and keep every owner and deadline in one calm place.",
};

const FEATURES = [
  {
    icon: Table2,
    title: "Boards that fit the work",
    text: "Statuses, owners, dates, numbers, files and links. Add the columns you need and group work the way your team thinks.",
  },
  {
    icon: SquareKanban,
    title: "Four ways to see it",
    text: "The same items as a table, a Kanban board, a calendar or a timeline. Switch views without losing a thing.",
  },
  {
    icon: Zap,
    title: "Automations",
    text: "“When status changes to Done, move it to Shipped and tell the owner.” Set the rule once and Flow does the rest.",
  },
  {
    icon: FileInput,
    title: "Forms anyone can fill",
    text: "Share a link to collect requests, bug reports or applications. Every answer lands on your board as a new item.",
  },
  {
    icon: Gauge,
    title: "Dashboards",
    text: "Progress, workload and what's overdue across every board, so you can spot trouble before anyone has to ask.",
  },
  {
    icon: MessageCircle,
    title: "Updates in context",
    text: "Talk about the work where the work lives. @mention a teammate and they hear about it straight away.",
  },
];

export default function Landing() {
  return (
    <div className="min-h-dvh px-safe pb-safe bg-cream text-ink">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" className="no-underline" aria-label="Flow home">
          <Logo />
        </Link>
        <nav className="flex items-center gap-1 text-sm sm:gap-2" aria-label="Main">
          <a href="#features" className="hidden rounded-md px-3 py-1.5 hover:bg-wash sm:block">
            Features
          </a>
          <a href="#templates" className="hidden rounded-md px-3 py-1.5 hover:bg-wash sm:block">
            Templates
          </a>
          <a href="#pricing" className="hidden rounded-md px-3 py-1.5 hover:bg-wash sm:block">
            Pricing
          </a>
          <Link href="/help" className="hidden rounded-md px-3 py-1.5 hover:bg-wash md:block">
            Help
          </Link>
          <Link href="/login" className="rounded-md px-3 py-1.5 hover:bg-wash">
            Sign in
          </Link>
          <Link href="/signup" className="rounded-md bg-black px-3.5 py-1.5 font-medium text-cream hover:opacity-90">
            Get started
          </Link>
        </nav>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-5 pb-16 pt-10 sm:px-8 sm:pt-16">
          <div className="max-w-3xl">
            <p className="text-sm font-medium uppercase tracking-[0.14em] text-oxblood">Regwell Flow</p>
            <h1 className="mt-4 font-serif text-[2.6rem] leading-[1.08] tracking-tight sm:text-6xl">
              Every project, every owner, every deadline, <em className="text-oxblood">in one calm place.</em>
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-grey">
              Flow is the work board for teams who would rather do the work than chase it. Plan the week, see what&apos;s
              stuck, and let the routine updates take care of themselves.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/signup"
                className="inline-flex items-center gap-2 rounded-md bg-black px-5 py-2.5 font-medium text-cream hover:opacity-90"
              >
                Create your account <ArrowRight size={17} />
              </Link>
              <Link href="/login" className="rounded-md border border-line bg-paper px-5 py-2.5 hover:bg-wash">
                Sign in
              </Link>
            </div>
          </div>

          <BoardPreview />
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-6 border-t border-line bg-paper">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
            <h2 className="max-w-2xl font-serif text-4xl leading-tight">Everything your team runs on, without the noise.</h2>
            <p className="mt-3 max-w-2xl text-grey">
              One board per project, shared with the people doing it. Add structure only where it helps.
            </p>
            <div className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f) => (
                <div key={f.title}>
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-ochre-tint text-ochre">
                    <f.icon size={20} />
                  </span>
                  <h3 className="mt-4 text-lg font-medium">{f.title}</h3>
                  <p className="mt-1.5 leading-relaxed text-grey">{f.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Automation sentence */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 sm:px-8 lg:grid-cols-2">
          <div>
            <h2 className="font-serif text-4xl leading-tight">Rules that read like sentences.</h2>
            <p className="mt-4 leading-relaxed text-grey">
              No scripts, no setup guide. Pick what should happen and when, and Flow keeps doing it: moving finished
              work along, dating new items, assigning requests and nudging the right people.
            </p>
            <ul className="mt-6 space-y-2.5 text-[15px]">
              {[
                "When an item is created, set its due date to today",
                "When a date arrives, notify the owner",
                "When status changes to Stuck, assign it to the lead",
              ].map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <Zap size={16} className="mt-1 shrink-0 text-ochre" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-line bg-paper p-6 shadow-[0_20px_50px_-30px_rgba(0,0,0,0.35)]">
            <p className="text-xs font-medium uppercase tracking-wider text-grey">Automation</p>
            <p className="mt-4 text-xl leading-[2.4]">
              When <Chip>Status</Chip> changes to <Chip color="sage">Done</Chip>, move it to <Chip>Shipped</Chip> and
              notify <Chip>the owner</Chip>.
            </p>
            <div className="mt-6 flex items-center justify-between border-t border-line pt-4 text-sm text-grey">
              <span>Ran 128 times</span>
              <span className="inline-flex items-center gap-2">
                <span className="relative inline-flex h-5 w-9 items-center rounded-full bg-[var(--label-sage)]">
                  <span className="absolute right-0.5 h-4 w-4 rounded-full bg-white" />
                </span>
                On
              </span>
            </div>
          </div>
        </section>

        {/* Views strip */}
        <section className="border-y border-line bg-paper">
          <div className="mx-auto grid max-w-6xl gap-px overflow-hidden px-5 py-14 sm:grid-cols-2 sm:px-8 lg:grid-cols-4">
            {[
              { icon: Table2, name: "Table", text: "Every detail, editable in place." },
              { icon: SquareKanban, name: "Kanban", text: "Drag work from stage to stage." },
              { icon: CalendarDays, name: "Calendar", text: "Deadlines laid out by month." },
              { icon: ChartGantt, name: "Timeline", text: "Plans as bars you can stretch." },
            ].map((v) => (
              <div key={v.name} className="flex items-start gap-3 p-4">
                <v.icon size={20} className="mt-0.5 shrink-0 text-oxblood" />
                <div>
                  <p className="font-medium">{v.name}</p>
                  <p className="text-sm text-grey">{v.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Templates */}
        <section id="templates" className="mx-auto max-w-6xl scroll-mt-6 px-5 py-20 sm:px-8">
          <h2 className="font-serif text-4xl leading-tight">Start from a template, make it yours.</h2>
          <p className="mt-3 max-w-2xl text-grey">
            Each one comes with sensible columns, example items and, where it helps, automations already switched on.
          </p>
          <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {TEMPLATES.filter((t) => t.id !== "starter").map((t) => (
              <div key={t.id} className="rounded-lg border border-line bg-paper p-5">
                <p className="font-medium">{t.name}</p>
                <p className="mt-1 text-sm leading-relaxed text-grey">{t.description}</p>
              </div>
            ))}
            <div className="flex flex-col justify-center rounded-lg border border-dashed border-line p-5">
              <p className="font-medium">Or a blank board</p>
              <p className="mt-1 text-sm text-grey">Owner, status, due date and priority, ready for anything.</p>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-6 border-t border-line bg-paper">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
            <h2 className="font-serif text-4xl leading-tight">Simple pricing, per member.</h2>
            <p className="mt-3 max-w-2xl text-grey">
              Start free with every feature. Pay when your team grows. Prices in pounds, billed monthly; pay yearly and get
              two months free.
            </p>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {PLAN_ORDER.map((id) => (
                <div key={id} className={`flex flex-col rounded-lg border bg-cream p-6 ${id === "pro" ? "border-ink" : "border-line"}`}>
                  <p className="font-serif text-2xl">{PLANS[id].name}</p>
                  <p className="text-sm text-grey">{PLANS[id].blurb}</p>
                  <p className="mt-4">
                    <span className="font-serif text-4xl">{formatPrice(id, "month")}</span>
                    <span className="text-sm text-grey">{id === "free" ? " forever" : " per member / month"}</span>
                  </p>
                  <ul className="mt-4 flex-1 space-y-1.5 text-sm">
                    {PLANS[id].features.map((f) => (
                      <li key={f}>· {f}</li>
                    ))}
                  </ul>
                  <Link
                    href="/signup"
                    className={`mt-6 rounded-md px-4 py-2 text-center text-sm font-medium ${
                      id === "pro" ? "bg-black text-cream hover:opacity-90" : "border border-line hover:border-ink"
                    }`}
                  >
                    {id === "free" ? "Start free" : `Start with ${PLANS[id].name}`}
                  </Link>
                </div>
              ))}
            </div>
            <p className="mt-4 text-sm text-grey">Guests invited to a single board are always free.</p>
          </div>
        </section>

        {/* Closing call to action */}
        <section className="bg-nav-bg text-nav-fg">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-5 py-16 sm:px-8 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-serif text-4xl leading-tight">Bring the team&apos;s work into one place.</h2>
              <p className="mt-2 opacity-70">Set up your first board in a minute. Invite people when you&apos;re ready.</p>
            </div>
            <Link
              href="/signup"
              className="inline-flex shrink-0 items-center gap-2 rounded-md bg-nav-fg px-5 py-2.5 font-medium text-nav-bg hover:opacity-90"
            >
              Create your account <ArrowRight size={17} />
            </Link>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-grey sm:px-8">
        <span className="inline-flex items-center gap-3">
          <Logo className="text-ink" /> <span>by Regwell</span>
        </span>
        <nav className="flex gap-4" aria-label="Footer">
          <Link href="/login" className="hover:text-ink">
            Sign in
          </Link>
          <Link href="/signup" className="hover:text-ink">
            Create an account
          </Link>
          <Link href="/help" className="hover:text-ink">
            Help
          </Link>
          <Link href="/developers" className="hover:text-ink">
            API
          </Link>
        </nav>
      </footer>
    </div>
  );
}

function Chip({ children, color }: { children: React.ReactNode; color?: string }) {
  return color ? (
    <span
      className="rounded-md px-2 py-1 text-base font-medium text-white"
      style={{ background: `var(--label-${color})` }}
    >
      {children}
    </span>
  ) : (
    <span className="rounded-md border border-line bg-cream px-2 py-1 text-base font-medium">{children}</span>
  );
}

/* ---------- A static picture of a board, drawn with the app's own tokens ---------- */

const ROWS: { group: number; name: string; owner: [string, string]; status: [string, string]; due: string }[] = [
  { group: 0, name: "Finalise launch brief", owner: ["AK", "plum"], status: ["Done", "sage"], due: "12 Mar" },
  { group: 0, name: "Product photography", owner: ["JS", "teal"], status: ["Working on it", "ochre"], due: "14 Mar" },
  { group: 0, name: "Press list and outreach", owner: ["RM", "slate"], status: ["Stuck", "oxblood"], due: "15 Mar" },
  { group: 1, name: "Launch-day social posts", owner: ["AK", "plum"], status: ["Not started", "sand"], due: "20 Mar" },
  { group: 1, name: "Customer email", owner: ["LT", "terracotta"], status: ["Working on it", "ochre"], due: "21 Mar" },
];

function BoardPreview() {
  const groups = [
    { title: "This week", color: "slate" },
    { title: "Next week", color: "sage" },
  ];
  return (
    <div
      className="mt-14 overflow-hidden rounded-xl border border-line bg-paper shadow-[0_30px_80px_-40px_rgba(0,0,0,0.45)]"
      role="img"
      aria-label="A Flow board called Spring launch, with items grouped by week, each with an owner, a status and a due date."
    >
      <div className="flex items-center gap-1.5 border-b border-line bg-cream px-4 py-2.5" aria-hidden>
        <span className="h-2.5 w-2.5 rounded-full bg-line" />
        <span className="h-2.5 w-2.5 rounded-full bg-line" />
        <span className="h-2.5 w-2.5 rounded-full bg-line" />
      </div>
      <div className="px-5 pb-6 pt-5 sm:px-8" aria-hidden>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs text-grey">Marketing</p>
            <p className="font-serif text-2xl sm:text-3xl">Spring launch</p>
          </div>
          <div className="flex gap-4 text-sm text-grey">
            <span className="border-b-2 border-ink pb-1 font-medium text-ink">Main table</span>
            <span className="pb-1">Kanban</span>
            <span className="hidden pb-1 sm:inline">Calendar</span>
            <span className="hidden pb-1 sm:inline">Timeline</span>
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
          <div className="min-w-[620px] space-y-5">
            {groups.map((g, gi) => (
              <div key={g.title}>
                <p className="mb-1.5 text-[15px] font-medium" style={{ color: `var(--label-${g.color})` }}>
                  {g.title}
                </p>
                <div className="overflow-hidden rounded-md border border-line" style={{ borderLeft: `4px solid var(--label-${g.color})` }}>
                  <div className="grid grid-cols-[1fr_80px_140px_90px] border-b border-line text-xs text-grey">
                    <span className="px-3 py-1.5">Item</span>
                    <span className="border-l border-line py-1.5 text-center">Owner</span>
                    <span className="border-l border-line py-1.5 text-center">Status</span>
                    <span className="border-l border-line py-1.5 text-center">Due</span>
                  </div>
                  {ROWS.filter((r) => r.group === gi).map((r) => (
                    <div key={r.name} className="grid grid-cols-[1fr_80px_140px_90px] border-b border-line text-sm last:border-b-0">
                      <span className="truncate px-3 py-2">{r.name}</span>
                      <span className="flex items-center justify-center border-l border-line">
                        <span
                          className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-medium text-white"
                          style={{ background: `var(--label-${r.owner[1]})` }}
                        >
                          {r.owner[0]}
                        </span>
                      </span>
                      <span
                        className="flex items-center justify-center border-l border-line text-[13px] font-medium"
                        style={{
                          background: `var(--label-${r.status[1]})`,
                          color: r.status[1] === "sand" ? "var(--ink)" : "#fff",
                        }}
                      >
                        {r.status[0]}
                      </span>
                      <span className="flex items-center justify-center border-l border-line text-[13px] text-grey">{r.due}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-grey">
          <span className="inline-flex items-center gap-1.5">
            <Zap size={15} className="text-ochre" /> 2 automations on
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Paperclip size={15} /> 14 files
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MessageCircle size={15} /> 9 updates this week
          </span>
        </div>
      </div>
    </div>
  );
}
