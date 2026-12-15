import type { Metadata } from "next";
import { Suspense } from "react";
import { ListSkeleton, TrashView } from "@/components/trash-view";
import { getTrash } from "@/lib/data";

export const metadata: Metadata = { title: "Trash" };

export default function TrashPage() {
  return (
    <div className="scroll-quiet h-full overflow-y-auto">
      <Suspense fallback={<ListSkeleton />}>
        <TrashLoader />
      </Suspense>
    </div>
  );
}

async function TrashLoader() {
  const { trash } = await getTrash();
  return <TrashView entries={trash} />;
}
