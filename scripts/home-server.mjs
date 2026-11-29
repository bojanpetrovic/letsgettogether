/**
 * Serves the games to phones on the home network so they can be installed
 * and played offline (run `npm run home`, which builds first).
 *
 *   https://<this computer>:3443  the games, over HTTPS (needed to install)
 *   http://<this computer>:3080   setup page: lets a phone trust the home
 *                                  certificate, once per phone
 *
 * Certificates come from scripts/home-certs.mjs.
 */
import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { extname, join, normalize, resolve, sep } from "node:path";
import { CA_CERT, ensureCerts, localName } from "./home-certs.mjs";

const HTTPS_PORT = 3443;
const SETUP_PORT = 3080;
const ROOT = resolve("out");

if (!existsSync(join(ROOT, "sw.js"))) {
  console.error("No build found in out/. Run `npm run home` (it builds first).");
  process.exit(1);
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

/** The built app, as plain files. */
function serveApp(req, res) {
  const url = new URL(req.url, "https://home");
  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const file = normalize(join(ROOT, path));
  if (file !== ROOT && !file.startsWith(ROOT + sep)) {
    res.writeHead(403).end();
    return;
  }
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!path.endsWith("/")) {
      res.writeHead(301, { Location: path + "/" + url.search }).end();
      return;
    }
    return send(res, join(file, "index.html"), 200, path);
  }
  if (existsSync(file)) return send(res, file, 200, path);
  send(res, join(ROOT, "404.html"), 404, path);
}

function send(res, file, status, path) {
  if (!existsSync(file)) {
    res.writeHead(404).end("Not found");
    return;
  }
  // The icon routes are written without an extension.
  const type = TYPES[extname(file)] ?? (path.includes("icon") ? "image/png" : "application/octet-stream");
  // Built chunks never change under the same name; everything else is checked each time
  // (the service worker answers from the phone anyway, and must itself always be fresh).
  const cache = path.startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : "no-cache";
  res.writeHead(status, { "Content-Type": type, "Cache-Control": cache });
  createReadStream(file).pipe(res);
}

/** The setup page and the certificate download, over plain HTTP. */
function serveSetup(req, res, ips, name) {
  const url = new URL(req.url, "http://home");
  if (url.pathname === "/home-certificate.crt") {
    res.writeHead(200, {
      "Content-Type": "application/x-x509-ca-cert",
      "Content-Disposition": 'attachment; filename="lets-get-together-home.crt"',
    });
    createReadStream(CA_CERT).pipe(res);
    return;
  }
  const host = req.headers.host?.split(":")[0] ?? ips[0] ?? name;
  const games = `https://${host}:${HTTPS_PORT}/`;
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Set up this phone · Let's Get Together</title>
<style>
  body{margin:0;background:#0b0b1a;color:#e8e8f0;font:16px/1.45 system-ui,sans-serif;padding:24px 20px 40px}
  main{max-width:30rem;margin:auto}
  h1{font-size:1.8rem;margin:.2rem 0 1rem}
  h2{font-size:1.1rem;margin:1.6rem 0 .4rem}
  ol{padding-left:1.3rem;margin:.4rem 0} li{margin:.35rem 0}
  a.btn{display:block;text-align:center;border-radius:16px;padding:14px;font-weight:800;text-decoration:none;margin:.8rem 0}
  .cert{background:#ffd23d;color:#111}.go{background:#7dff6b;color:#111}
  .muted{color:#9a9ab0;font-size:.9rem} b{color:#fff}
  .check{border-radius:16px;padding:14px;background:#17172b;margin:.8rem 0;font-weight:700}
  .ok{color:#7dff6b}.bad{color:#ff6b6b}
  button{font:inherit;font-weight:700;border:0;border-radius:12px;padding:8px 14px;background:#2a2a44;color:#fff;margin-top:8px}
</style></head><body><main>
<h1>Set up this phone</h1>
<p>Do this once on each phone. It lets the phone trust the games from this computer, so they can be installed and played offline.</p>
<h2>1. Get the home certificate</h2>
<a class="btn cert" href="/home-certificate.crt">Download home certificate</a>
<h2>2. Trust it</h2>
<p><b>iPhone / iPad</b> (use Safari):</p>
<ol>
<li>Tap <b>Allow</b> to download the profile, then <b>Close</b>.</li>
<li>Open <b>Settings</b>, tap <b>Profile Downloaded</b> near the top, then <b>Install</b> (enter the passcode) and <b>Install</b> again.</li>
<li>Go to <b>Settings → General → About → Certificate Trust Settings</b> and switch on <b>Together home network</b>.</li>
</ol>
<p><b>Android</b> (tapping the downloaded file won't install it; go through Settings):</p>
<ol>
<li>Open <b>Settings</b> and search for <b>CA certificate</b>. It's usually at
  <b>Security → More security settings → Encryption &amp; credentials → Install a certificate → CA certificate</b>,
  or on Samsung <b>Security and privacy → More security settings → Install from device storage → CA certificate</b>.</li>
<li>It must be <b>CA certificate</b>: not &ldquo;VPN &amp; app user certificate&rdquo; or &ldquo;Wi-Fi certificate&rdquo; (those don't work for websites).
  Tap <b>Install anyway</b> and pick <b>lets-get-together-home.crt</b> from Downloads.</li>
<li>Close Chrome completely (swipe it away in the app switcher), then open it again.</li>
</ol>
<p class="muted">The certificate only works for home-network addresses, so it can't be used to pretend to be any real website.</p>
<h2>3. Check</h2>
<div class="check" id="check">Checking whether this phone trusts the home certificate…</div>
<button type="button" onclick="check()">Check again</button>
<script>
function check() {
  var el = document.getElementById("check");
  el.className = "check"; el.textContent = "Checking…";
  var img = new Image();
  img.onload = function () { el.className = "check ok"; el.textContent = "\u2713 This phone trusts the home certificate. Go on to step 4."; };
  img.onerror = function () { el.className = "check bad"; el.textContent = "\u2717 Not trusted yet: do step 2, close the browser completely, reopen this page and check again."; };
  img.src = "${games}icon-192.png?check=" + Date.now();
}
check();
</script>
<h2>4. Open the games and install</h2>
<a class="btn go" href="${games}">Open the games</a>
<p><b>iPhone:</b> in Safari tap <b>Share → Add to Home Screen</b>. Open <b>Together</b> from the home screen once while you're still at home: it saves every game on the phone in a few seconds, and then plays offline.</p>
<p><b>Android:</b> easier still, get the app, which has every game inside it:
<a href="https://github.com/bojanpetrovic/letsgettogether/releases/latest/download/together.apk" style="color:#7dff6b">download Together for Android</a>.</p>
</main></body></html>`);
}

const { key, cert, names, ips, newAuthority } = ensureCerts();
const name = localName();

https.createServer({ key, cert }, serveApp).listen(HTTPS_PORT, "0.0.0.0");
http.createServer((req, res) => serveSetup(req, res, ips, name)).listen(SETUP_PORT, "0.0.0.0");

const hosts = [...ips.filter((ip) => ip !== "127.0.0.1"), name];
console.log(`\nLet's Get Together is on the home network (${names.length + ips.length} addresses in its certificate).\n`);
console.log("  Games (install from here):");
for (const h of hosts) console.log(`    https://${h}:${HTTPS_PORT}/`);
console.log("\n  Setting up a phone for the first time:");
for (const h of hosts) console.log(`    http://${h}:${SETUP_PORT}/`);
if (newAuthority) console.log("\n  (A new home certificate was just made: phones set up before need setting up again.)");
console.log("\nPress Ctrl+C to stop.\n");
