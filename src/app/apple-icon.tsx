import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#7c3aed",
          border: "8px solid #16141a",
          borderRadius: 36,
          color: "#fcfaf2",
          fontSize: 112,
          fontWeight: 900,
          letterSpacing: -7,
        }}
      >
        t<span style={{ color: "#fde047" }}>.</span>
      </div>
    ),
    size,
  );
}
