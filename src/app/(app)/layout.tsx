import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { Sidebar } from "@/components/sidebar";
import { TopBar } from "@/components/top-bar";
import { MobileNavProvider } from "@/components/mobile-nav";
import { OfflineBanner } from "@/components/pwa";
import { ShortcutsProvider } from "@/components/shortcuts";
import { ConfirmProvider } from "@/components/ui/confirm";
import { ToastProvider } from "@/components/ui/toast";
import { getShell } from "@/lib/data";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <ConfirmProvider>
      <MobileNavProvider>
      <ShortcutsProvider>
      {/* dvh: the height actually visible, so phone toolbars never cover the bottom. */}
      <div className="flex h-dvh flex-col pb-safe">
        <Suspense fallback={<TopBarFrame />}>
          <TopBarLoader />
        </Suspense>
        <OfflineBanner />
        <div className="flex min-h-0 flex-1 px-safe">
          <Suspense fallback={<div className="hidden w-64 shrink-0 border-r border-line bg-paper md:block" />}>
            <SidebarLoader />
          </Suspense>
          <main className="min-w-0 flex-1 overflow-hidden">{children}</main>
        </div>
      </div>
      </ShortcutsProvider>
      </MobileNavProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}

function TopBarFrame() {
  return (
    <header className="flex h-topbar shrink-0 items-center bg-nav-bg px-4 text-nav-fg">
      <Logo />
    </header>
  );
}

async function TopBarLoader() {
  const shell = await getShell();
  if (!shell) redirect("/login");
  return <TopBar profile={shell.profile} workspaces={shell.workspaces} shared={shell.sharedBoards} />;
}

async function SidebarLoader() {
  const shell = await getShell();
  if (!shell) return null;
  return <Sidebar workspaces={shell.workspaces} shared={shell.sharedBoards} meId={shell.profile.id} />;
}
