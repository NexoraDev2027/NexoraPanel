import { lookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import { isIP } from "node:net";
import { request as httpsRequest } from "node:https";
import type { RequestOptions } from "node:https";

type ResolveAddresses = (hostname: string) => Promise<LookupAddress[]>;

const ipv4Blocked = new Set([
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
].map(([address, prefix]) => `${address}/${prefix}`));

const ipv6Blocked = new Set([
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
].map(([address, prefix]) => `${address}/${prefix}`));

function ipv4Number(address: string): number | null {
  const octets = address.split(".").map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    return null;
  }
  return (((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0);
}

function ipv4MatchesCidr(address: string, cidr: string): boolean {
  const [network, prefixString] = cidr.split("/");
  const candidate = ipv4Number(address);
  const base = ipv4Number(network);
  const prefix = Number(prefixString);
  if (candidate === null || base === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    return false;
  }
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (candidate & mask) === (base & mask);
}

function ipv6Words(address: string): number[] | null {
  const normalized = address.toLowerCase().split("%")[0];
  if (!normalized || normalized.includes(":::")) {
    return null;
  }

  const halves = normalized.split("::");
  if (halves.length > 2) {
    return null;
  }
  const parseHalf = (half: string): number[] | null => {
    if (!half) {
      return [];
    }
    const parts = half.split(":");
    const words: number[] = [];
    for (const part of parts) {
      if (part.includes(".")) {
        const ipv4 = ipv4Number(part);
        if (ipv4 === null) {
          return null;
        }
        words.push((ipv4 >>> 16) & 0xffff, ipv4 & 0xffff);
        continue;
      }
      if (!/^[\da-f]{1,4}$/u.test(part)) {
        return null;
      }
      words.push(Number.parseInt(part, 16));
    }
    return words;
  };

  const left = parseHalf(halves[0]);
  const right = parseHalf(halves[1] ?? "");
  if (!left || !right) {
    return null;
  }
  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }
  const zeroWords = 8 - left.length - right.length;
  if (zeroWords < 1) {
    return null;
  }
  return [...left, ...Array<number>(zeroWords).fill(0), ...right];
}

function ipv6MatchesCidr(address: string, cidr: string): boolean {
  const [network, prefixString] = cidr.split("/");
  const candidate = ipv6Words(address);
  const base = ipv6Words(network);
  const prefix = Number(prefixString);
  if (!candidate || !base || !Number.isInteger(prefix) || prefix < 0 || prefix > 128) {
    return false;
  }
  let remaining = prefix;
  for (let index = 0; index < 8; index += 1) {
    const bits = Math.min(16, Math.max(remaining, 0));
    const mask = bits === 0 ? 0 : (0xffff << (16 - bits)) & 0xffff;
    if ((candidate[index] & mask) !== (base[index] & mask)) {
      return false;
    }
    remaining -= bits;
  }
  return true;
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    return ![...ipv4Blocked].some((cidr) => ipv4MatchesCidr(address, cidr));
  }
  if (family === 6) {
    return ipv6MatchesCidr(address, "2000::/3")
      && ![...ipv6Blocked].some((cidr) => ipv6MatchesCidr(address, cidr));
  }
  return false;
}

const systemResolver: ResolveAddresses = async (hostname) => (
  lookup(hostname, { all: true, verbatim: true })
);

export async function resolvePublicAddress(
  hostname: string,
  resolveAddresses: ResolveAddresses = systemResolver,
  timeoutMs = 6_000,
): Promise<LookupAddress> {
  const family = isIP(hostname);
  let addresses: LookupAddress[];
  if (family === 0) {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      addresses = await Promise.race([
        resolveAddresses(hostname),
        new Promise<LookupAddress[]>((_resolve, reject) => {
          timeout = setTimeout(() => reject(new Error("Outbound HTTPS DNS lookup timed out")), timeoutMs);
        }),
      ]);
    } finally {
      if (timeout) {
        clearTimeout(timeout);
      }
    }
  } else {
    addresses = [{ address: hostname, family }];
  }

  if (addresses.length === 0 || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new Error("Outbound HTTPS target resolves to a non-public or unsupported IP address");
  }
  return addresses[0];
}

function responseHeaders(headers: import("node:http").IncomingHttpHeaders): Headers {
  const result = new Headers();
  const contentType = headers["content-type"];
  if (typeof contentType === "string") {
    result.set("content-type", contentType);
  }
  return result;
}

export async function safeOutboundFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
  maxResponseBytes = 524_288,
): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("Outbound requests require an HTTPS URL without embedded credentials");
  }
  if ((init.method ?? "GET").toUpperCase() !== "GET") {
    throw new Error("Only GET requests are allowed by the safe outbound client");
  }

  const hostname = url.hostname.startsWith("[") && url.hostname.endsWith("]")
    ? url.hostname.slice(1, -1)
    : url.hostname;
  const pinnedAddress = await resolvePublicAddress(hostname);
  const requestHeaders = new Headers(init.headers);
  const options: RequestOptions = {
    hostname,
    port: url.port || 443,
    path: `${url.pathname}${url.search}`,
    method: "GET",
    headers: Object.fromEntries(requestHeaders.entries()),
    servername: isIP(hostname) === 0 ? hostname : undefined,
    lookup: (_requestedHostname, lookupOptions, callback) => {
      if (lookupOptions && typeof lookupOptions === "object" && "all" in lookupOptions && lookupOptions.all) {
        callback(null, [{ address: pinnedAddress.address, family: pinnedAddress.family }]);
        return;
      }
      callback(null, pinnedAddress.address, pinnedAddress.family);
    },
  };

  return new Promise<Response>((resolve, reject) => {
    let settled = false;
    const fail = (error: Error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    };

    const request = httpsRequest(options, (response) => {
      const status = response.statusCode ?? 502;
      if (status >= 300 && status < 400) {
        response.resume();
        fail(new Error("Outbound HTTPS redirects are not allowed"));
        return;
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      response.on("data", (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buffer.byteLength;
        if (totalBytes > maxResponseBytes) {
          response.destroy();
          request.destroy();
          fail(new Error("Outbound HTTPS response exceeded the size limit"));
          return;
        }
        chunks.push(buffer);
      });
      response.on("error", fail);
      response.on("end", () => {
        if (settled) {
          return;
        }
        settled = true;
        const body = status === 204 || status === 205 ? null : Buffer.concat(chunks);
        resolve(new Response(body, {
          status,
          headers: responseHeaders(response.headers),
        }));
      });
    });

    request.setTimeout(6_000, () => request.destroy(new Error("Outbound HTTPS request timed out")));
    request.on("error", fail);
    if (init.signal) {
      if (init.signal.aborted) {
        request.destroy(new Error("Outbound HTTPS request was aborted"));
      } else {
        init.signal.addEventListener("abort", () => request.destroy(new Error("Outbound HTTPS request was aborted")), { once: true });
      }
    }
    request.end();
  });
}
