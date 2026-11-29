/**
 * After `next build`: writes out/sw.js, the service worker that saves the
 * whole app on the phone for offline play. It lists every built file
 * (pages as their folder URL, e.g. /games/pool/) and is stamped with a hash
 * of them all, so phones notice when there's a new version.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const OUT = "out";

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const files = walk(OUT)
  .map((full) => "/" + relative(OUT, full).split(sep).join("/"))
  .filter((path) => path !== "/sw.js")
  .sort();

const hash = createHash("sha256");
for (const path of files) {
  hash.update(path);
  hash.update(readFileSync(join(OUT, path)));
}
const version = hash.digest("hex").slice(0, 12);

const urls = files.map((path) => (path.endsWith("/index.html") ? path.slice(0, -"index.html".length) : path));
const template = readFileSync(new URL("./sw-template.js", import.meta.url), "utf8");
writeFileSync(
  join(OUT, "sw.js"),
  template.replace("__VERSION__", version).replace("__FILES__", JSON.stringify(urls, null, 2)),
);
console.log(`Service worker: ${urls.length} files to keep offline, version ${version}`);
