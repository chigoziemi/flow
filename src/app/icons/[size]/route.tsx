import { ImageResponse } from "next/og";

const SIZES = { "192": 192, "512": 512, maskable: 512 } as const;

export function generateStaticParams() {
  return Object.keys(SIZES).map((size) => ({ size }));
}

/**
 * App icons for the install manifest: the Flow mark on the black nav colour. The maskable
 * one keeps the mark inside the middle 60%, so round and squircle masks never clip it.
 */
export async function GET(_request: Request, ctx: RouteContext<"/icons/[size]">) {
  const { size } = await ctx.params;
  const px = SIZES[size as keyof typeof SIZES];
  if (!px) return new Response("Not found", { status: 404 });
  // Bars are laid out on a 180-unit grid, then scaled.
  const scale = (px / 180) * (size === "maskable" ? 0.75 : 1);
  const offset = size === "maskable" ? (px - 180 * scale) / 2 : 0;
  const bar = (left: number, top: number, width: number, background: string) => (
    <div
      style={{
        position: "absolute",
        left: offset + left * scale,
        top: offset + top * scale,
        width: width * scale,
        height: 28 * scale,
        borderRadius: 14 * scale,
        background,
      }}
    />
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#000000" }}>
        {bar(30, 40, 90, "#b0453d")}
        {bar(52, 76, 100, "#c4922f")}
        {bar(30, 112, 68, "#f3efe6")}
      </div>
    ),
    { width: px, height: px, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
