import { ImageResponse } from "next/og";
import type { CSSProperties } from "react";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// iOS home-screen icon (iOS does not accept SVG touch icons).
export default function AppleIcon() {
  const bar = (style: CSSProperties) => (
    <div style={{ position: "absolute", borderRadius: 6, ...style }} />
  );
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          background: "#0b0b1a",
        }}
      >
        {bar({ left: 62, top: 148, width: 56, height: 10, background: "#ff4d8d" })}
        {bar({ left: 62, top: 22, width: 56, height: 10, background: "#3dd6ff" })}
        {bar({ left: 22, top: 62, width: 10, height: 56, background: "#ffd23d" })}
        {bar({ left: 148, top: 62, width: 10, height: 56, background: "#7dff6b" })}
        <div
          style={{
            position: "absolute",
            left: 78,
            top: 78,
            width: 24,
            height: 24,
            borderRadius: 12,
            background: "#f1f1f7",
          }}
        />
      </div>
    ),
    size,
  );
}
