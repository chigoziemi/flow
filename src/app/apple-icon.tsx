import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon: the Flow mark on the black nav colour. */
export default function AppleIcon() {
  const bar = (left: number, top: number, width: number, background: string) => (
    <div style={{ position: "absolute", left, top, width, height: 28, borderRadius: 14, background }} />
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#000000" }}>
        {bar(30, 40, 90, "#b0453d")}
        {bar(52, 76, 100, "#c4922f")}
        {bar(30, 112, 68, "#f3efe6")}
      </div>
    ),
    size,
  );
}
