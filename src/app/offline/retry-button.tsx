"use client";

export function RetryButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="mt-6 rounded-md bg-black px-4 py-2 text-sm font-medium text-cream hover:opacity-90"
    >
      Try again
    </button>
  );
}
