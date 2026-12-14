import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="font-serif text-4xl">Nothing here.</p>
      <p className="max-w-sm text-grey">
        This board may have been deleted, or it belongs to a workspace you&apos;re not part of.
      </p>
      <Link href="/home" className="mt-2 rounded-md bg-black px-4 py-2 text-sm font-medium text-cream no-underline">
        Back to home
      </Link>
    </div>
  );
}
