import type { Metadata } from "next";
import { Suspense } from "react";
import { MyWorkView } from "@/components/my-work-view";
import { getMyWork } from "@/lib/data";

export const metadata: Metadata = { title: "My work" };

export default function MyWorkPage() {
  return (
    <div className="scroll-quiet h-full overflow-y-auto">
      <Suspense fallback={<MyWorkSkeleton />}>
        <MyWorkLoader />
      </Suspense>
    </div>
  );
}

async function MyWorkLoader() {
  const data = await getMyWork();
  return <MyWorkView initial={data} />;
}

function MyWorkSkeleton() {
  return (
    <div className="mx-auto max-w-5xl animate-pulse px-4 py-10 sm:px-8">
      <div className="h-9 w-48 rounded bg-line" />
      <div className="mt-3 h-4 w-80 rounded bg-line" />
      <div className="mt-10 space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-11 rounded-md bg-paper" />
        ))}
      </div>
    </div>
  );
}
