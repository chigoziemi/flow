import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BoardView } from "@/components/board/board-view";
import { getBoard } from "@/lib/data";

export default function BoardPage({ params }: PageProps<"/boards/[boardId]">) {
  return (
    <Suspense fallback={<BoardSkeleton />}>
      <BoardLoader params={params} />
    </Suspense>
  );
}

async function BoardLoader({ params }: { params: PageProps<"/boards/[boardId]">["params"] }) {
  const { boardId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(boardId)) notFound();
  const data = await getBoard(boardId);
  if (!data) notFound();
  // key: a different board starts with fresh state
  return <BoardView key={boardId} initial={data} />;
}

function BoardSkeleton() {
  return (
    <div className="h-full animate-pulse">
      <div className="space-y-3 bg-paper px-8 pb-4 pt-6">
        <div className="h-3 w-24 rounded bg-line" />
        <div className="h-8 w-72 rounded bg-line" />
        <div className="h-3 w-48 rounded bg-line" />
      </div>
      <div className="space-y-2 px-8 pt-8">
        <div className="h-5 w-40 rounded bg-line" />
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-9 w-full max-w-5xl rounded bg-paper" />
        ))}
      </div>
    </div>
  );
}
