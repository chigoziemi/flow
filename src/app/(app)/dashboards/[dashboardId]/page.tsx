import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { getDashboard } from "@/lib/data";

export default function DashboardPage({ params }: PageProps<"/dashboards/[dashboardId]">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardLoader params={params} />
    </Suspense>
  );
}

async function DashboardLoader({ params }: { params: PageProps<"/dashboards/[dashboardId]">["params"] }) {
  const { dashboardId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(dashboardId)) notFound();
  const data = await getDashboard(dashboardId);
  if (!data) notFound();
  return <DashboardView key={dashboardId} initial={data} />;
}

function DashboardSkeleton() {
  return (
    <div className="h-full animate-pulse">
      <div className="space-y-3 border-b border-line bg-paper px-8 pb-4 pt-6">
        <div className="h-3 w-32 rounded bg-line" />
        <div className="h-8 w-72 rounded bg-line" />
      </div>
      <div className="grid grid-cols-1 gap-4 px-8 pt-6 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-48 rounded-lg bg-paper" />
        ))}
      </div>
    </div>
  );
}
