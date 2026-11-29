import { ImageResponse } from "next/og";
import type { CSSProperties } from "react";

/**
 * The app icon as a PNG: four coloured players round a ball, on the app's
 * dark background. Used for the iPhone home screen (which won't take SVG)
 * and for Android's install prompt (which wants 192 px and 512 px icons).
 */
export function appIcon(size: number) {
  const k = size / 180;
  const bar = (style: CSSProperties) => (
    <div style={{ position: "absolute", borderRadius: 6 * k, ...style }} />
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
        {bar({ left: 62 * k, top: 148 * k, width: 56 * k, height: 10 * k, background: "#ff4d8d" })}
        {bar({ left: 62 * k, top: 22 * k, width: 56 * k, height: 10 * k, background: "#3dd6ff" })}
        {bar({ left: 22 * k, top: 62 * k, width: 10 * k, height: 56 * k, background: "#ffd23d" })}
        {bar({ left: 148 * k, top: 62 * k, width: 10 * k, height: 56 * k, background: "#7dff6b" })}
        <div
          style={{
            position: "absolute",
            left: 78 * k,
            top: 78 * k,
            width: 24 * k,
            height: 24 * k,
            borderRadius: 12 * k,
            background: "#f1f1f7",
          }}
        />
      </div>
    ),
    { width: size, height: size },
  );
}
