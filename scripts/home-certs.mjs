/**
 * HTTPS certificates for serving the games on the home network.
 *
 * Phones only let a site install and work offline over HTTPS, so the home
 * server needs a certificate the phones trust. This makes a small
 * certificate authority of our own ("Together home network") that each
 * phone trusts once (the setup page explains how), and a server certificate
 * from it for this computer's home-network addresses.
 *
 * The authority is limited (X.509 name constraints) to home-network
 * addresses (10.x, 172.16-31.x, 192.168.x, 127.x) and *.local names, so even
 * if its key leaked it could not vouch for any real website. Everything
 * lives in ~/.lets-get-together/certs, outside the repository. The server
 * certificate is remade whenever this computer's address changes; the
 * phones keep trusting the authority, so they need no new setup.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, hostname, networkInterfaces } from "node:os";
import { join } from "node:path";

export const CERT_DIR = join(homedir(), ".lets-get-together", "certs");
const CA_KEY = join(CERT_DIR, "home-ca.key");
export const CA_CERT = join(CERT_DIR, "home-ca.crt");
const KEY = join(CERT_DIR, "server.key");
const CERT = join(CERT_DIR, "server.crt");
const INFO = join(CERT_DIR, "server.json");
/** Days a server certificate lasts (iPhones refuse more than 825). */
const SERVER_DAYS = 800;

/** This computer's IPv4 addresses on the home network. */
export function homeAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === "IPv4" && !a.internal)
    .map((a) => a.address)
    .filter((ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip));
}

/** The .local name phones can also use to reach this computer. */
export function localName() {
  let name = hostname().toLowerCase();
  try {
    name = execFileSync("scutil", ["--get", "LocalHostName"], { encoding: "utf8" }).trim().toLowerCase() || name;
  } catch {
    // not a Mac: the plain host name will do
  }
  return name.replace(/\.local$/, "") + ".local";
}

function openssl(args) {
  execFileSync("openssl", args, { stdio: ["ignore", "ignore", "pipe"] });
}

function makeAuthority() {
  const cnf = join(CERT_DIR, "ca.cnf");
  writeFileSync(
    cnf,
    `[req]
distinguished_name = dn
prompt = no
x509_extensions = v3_ca
[dn]
CN = Together home network
O = Lets Get Together games (home network only)
[v3_ca]
basicConstraints = critical, CA:TRUE, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
nameConstraints = critical, permitted;IP:10.0.0.0/255.0.0.0, permitted;IP:172.16.0.0/255.240.0.0, permitted;IP:192.168.0.0/255.255.0.0, permitted;IP:127.0.0.0/255.0.0.0, permitted;DNS:local, permitted;DNS:localhost
`,
  );
  openssl(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-sha256", "-days", "3650", "-keyout", CA_KEY, "-out", CA_CERT, "-config", cnf]);
  rmSync(cnf);
}

function makeServer(names, ips) {
  const csr = join(CERT_DIR, "server.csr");
  const ext = join(CERT_DIR, "server.ext");
  writeFileSync(
    ext,
    `basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid, issuer
subjectAltName = ${[...names.map((n) => `DNS:${n}`), ...ips.map((ip) => `IP:${ip}`)].join(", ")}
`,
  );
  openssl(["req", "-newkey", "rsa:2048", "-nodes", "-sha256", "-keyout", KEY, "-out", csr, "-subj", `/CN=${names[1] ?? names[0]}`]);
  openssl([
    "x509", "-req", "-sha256", "-days", String(SERVER_DAYS),
    "-in", csr, "-CA", CA_CERT, "-CAkey", CA_KEY, "-CAcreateserial", "-out", CERT, "-extfile", ext,
  ]);
  rmSync(csr);
  rmSync(ext);
  writeFileSync(INFO, JSON.stringify({ names, ips, until: Date.now() + SERVER_DAYS * 864e5 }, null, 2));
}

/** Make whatever is missing or out of date; returns the server's key and certificate. */
export function ensureCerts() {
  mkdirSync(CERT_DIR, { recursive: true, mode: 0o700 });
  let fresh = false;
  if (!existsSync(CA_KEY) || !existsSync(CA_CERT)) {
    makeAuthority();
    fresh = true;
  }
  const names = ["localhost", localName()];
  const ips = ["127.0.0.1", ...homeAddresses()];
  const info = existsSync(INFO) ? JSON.parse(readFileSync(INFO, "utf8")) : null;
  const stale =
    fresh ||
    !existsSync(KEY) ||
    !existsSync(CERT) ||
    !info ||
    info.until - Date.now() < 30 * 864e5 ||
    ips.some((ip) => !info.ips.includes(ip)) ||
    names.some((n) => !info.names.includes(n));
  if (stale) makeServer(names, ips);
  return { key: readFileSync(KEY), cert: readFileSync(CERT), ca: readFileSync(CA_CERT), names, ips, newAuthority: fresh };
}
