import { lookup } from "dns/promises";
import { isIP } from "net";

/**
 * Guards caller-supplied OpenAI-compatible base URLs. The server makes the
 * request, so without these checks a caller could point it at internal
 * services (cloud metadata, databases, admin panels) on the server's network.
 */

const LOCAL_HOSTNAMES = new Set(["localhost", "localhost.localdomain", "ip6-localhost", "ip6-loopback"]);

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    value = value * 256 + n;
  }
  return value;
}

function inV4Range(ip: number, base: string, bits: number): boolean {
  const baseInt = ipv4ToInt(base);
  if (baseInt === null) return false;
  const size = 2 ** (32 - bits);
  return ip >= baseInt && ip < baseInt + size;
}

const PRIVATE_V4_RANGES: Array<[string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

/** True for loopback, private, link-local, carrier-grade NAT, multicast and reserved addresses. */
export function isNonPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    const n = ipv4ToInt(address);
    if (n === null) return true;
    return PRIVATE_V4_RANGES.some(([base, bits]) => inV4Range(n, base, bits));
  }
  if (family === 6) {
    const lower = address.toLowerCase().replace(/^\[|\]$/g, "");
    if (lower === "::" || lower === "::1") return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isNonPublicAddress(mapped[1]);
    if (lower.startsWith("::ffff:")) return true;
    const firstHextet = Number.parseInt(lower.split(":")[0] || "0", 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
    if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (lower.startsWith("64:ff9b:") || lower.startsWith("2001:db8:")) return true;
    return false;
  }
  return true;
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (LOCAL_HOSTNAMES.has(host)) return true;
  if (isIP(host) === 4) return host.startsWith("127.");
  return host === "::1";
}

/**
 * Checks the shape of a caller-supplied base URL without touching the network.
 * Returns an error message, or null when the URL is acceptable.
 *
 * Production accepts only https URLs on public hosts. Local development also
 * accepts http://localhost so a developer can use a local Ollama server.
 */
export function checkCustomBaseUrlShape(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "AI base URL is not a valid URL.";
  }
  if (url.username || url.password) {
    return "AI base URL must not contain credentials.";
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const devLoopback = !isProduction() && isLoopbackHost(host);
  if (url.protocol !== "https:" && !(devLoopback && url.protocol === "http:")) {
    return "AI base URL must use https.";
  }
  if (devLoopback) return null;
  if (LOCAL_HOSTNAMES.has(host) || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    return "AI base URL must point to a public host.";
  }
  if (isIP(host) && isNonPublicAddress(host)) {
    return "AI base URL must point to a public host.";
  }
  return null;
}

/**
 * Full check: shape plus DNS resolution, so a public-looking name that
 * resolves to a private address is refused too.
 */
export async function checkCustomBaseUrl(raw: string): Promise<string | null> {
  const shapeError = checkCustomBaseUrlShape(raw);
  if (shapeError) return shapeError;
  const host = new URL(raw).hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!isProduction() && isLoopbackHost(host)) return null;
  if (isIP(host)) return null;
  try {
    const addresses = await lookup(host, { all: true, verbatim: true });
    if (addresses.length === 0) return "AI base URL host could not be resolved.";
    if (addresses.some((entry) => isNonPublicAddress(entry.address))) {
      return "AI base URL must point to a public host.";
    }
  } catch {
    return "AI base URL host could not be resolved.";
  }
  return null;
}
