import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DocSkeleton, DocUnavailable, DocView } from "@/components/docs/doc-view";
import { getDoc } from "@/lib/data";

export default function DocPage({ params }: PageProps<"/docs/[docId]">) {
  return (
    <Suspense fallback={<DocSkeleton />}>
      <DocLoader params={params} />
    </Suspense>
  );
}

async function DocLoader({ params }: { params: PageProps<"/docs/[docId]">["params"] }) {
  const { docId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(docId)) notFound();
  const data = await getDoc(docId);
  if (!data) return <DocUnavailable />;
  return <DocView key={docId} initial={data} />;
}
