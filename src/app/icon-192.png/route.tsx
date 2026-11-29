import { appIcon } from "@/lib/appIcon";

// Android's install prompt wants PNG icons at 192 and 512 px (see manifest.ts).
export const dynamic = "force-static";

export function GET() {
  return appIcon(192);
}
