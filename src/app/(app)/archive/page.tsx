import type { Metadata } from "next";
import { Suspense } from "react";
import { ArchiveView, ListSkeleton } from "@/components/trash-view";
import { getShell, getTrash } from "@/lib/data";

export const metadata: Metadata = { title: "Archive" };

export default function ArchivePage() {
  return (
    <div className="scroll-quiet h-full overflow-y-auto">
      <Suspense fallback={<ListSkeleton />}>
        <ArchiveLoader />
      </Suspense>
    </div>
  );
}

async function ArchiveLoader() {
  const [{ archived }, shell] = await Promise.all([getTrash(), getShell()]);
  const roles = new Map((shell?.workspaces ?? []).map((w) => [w.id, w.role]));
  const me = shell?.profile.id;
  return (
    <ArchiveView
      boards={archived.map((b) => {
        const role = roles.get(b.workspaceId);
        return {
          ...b,
          canRestore: role === "owner" || role === "admin" || (role !== "viewer" && Boolean(role) && b.createdBy === me),
        };
      })}
    />
  );
}
