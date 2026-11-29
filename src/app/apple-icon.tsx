import { appIcon } from "@/lib/appIcon";

// Written out once at build time (the app is exported as plain files).
export const dynamic = "force-static";
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// iOS home-screen icon (iOS does not accept SVG touch icons).
export default function AppleIcon() {
  return appIcon(180);
}
