import dns from "node:dns/promises";
import http, { type RequestOptions as HttpRequestOptions } from "node:http";
import https, { type RequestOptions as HttpsRequestOptions } from "node:https";
import net from "node:net";
import { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import type { LookupAddress } from "node:dns";

/**
 * サーバー側でユーザー指定URLを取得するときの安全チェック（SSRF対策）。
 * - http/https のみ
 * - ポートは 80/443 のみ（社内サービスのポートスキャン防止）
 * - ホスト名は DNS 解決し、私有/ループバック/リンクローカル等の IP を拒否
 * - 認証情報入りURLは拒否
 */
export type UrlSafetyResult =
  | { ok: true; url: URL; addresses: LookupAddress[] }
  | { ok: false; reason: string };

const BLOCKED_V4: Array<[string, number]> = [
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

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    const v = Number(part);
    if (!Number.isInteger(v) || v < 0 || v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

function isPublicIpv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return false;
  for (const [base, bits] of BLOCKED_V4) {
    const b = ipv4ToInt(base);
    if (b === null) continue;
    const mask = bits === 0 ? 0 : (-1 << (32 - bits)) >>> 0;
    if ((n & mask) >>> 0 === (b & mask) >>> 0) return false;
  }
  return true;
}

function parseIpv6Groups(ip: string): number[] | null {
  let text = ip.toLowerCase();
  const zoneIndex = text.indexOf("%");
  if (zoneIndex !== -1) text = text.slice(0, zoneIndex);

  // 末尾のドット表記 IPv4 を 2 グループの16進に変換する
  if (text.includes(".")) {
    const lastColon = text.lastIndexOf(":");
    if (lastColon === -1) return null;
    const v4 = ipv4ToInt(text.slice(lastColon + 1));
    if (v4 === null) return null;
    text =
      text.slice(0, lastColon + 1) +
      (v4 >>> 16).toString(16) +
      ":" +
      (v4 & 0xffff).toString(16);
  }

  const halves = text.split("::");
  if (halves.length > 2) return null;
  const parseHalf = (half: string): number[] | null => {
    if (!half) return [];
    const groups: number[] = [];
    for (const part of half.split(":")) {
      if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
      groups.push(parseInt(part, 16));
    }
    return groups;
  };
  const left = parseHalf(halves[0]);
  const right = halves.length === 2 ? parseHalf(halves[1]) : [];
  if (!left || !right) return null;

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...Array<number>(missing).fill(0), ...right];
}

function ipv4FromGroups(hi: number, lo: number): string {
  return `${hi >>> 8}.${hi & 0xff}.${lo >>> 8}.${lo & 0xff}`;
}

function isPublicIpv6(ip: string): boolean {
  const groups = parseIpv6Groups(ip);
  if (!groups) return false;

  // ::/96 (IPv4-compatible) と ::ffff:0:0:0/96 (IPv4-translated) は拒否
  if (groups.slice(0, 6).every((g) => g === 0)) return false;
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0xffff &&
    groups[5] === 0
  ) {
    return false;
  }
  // ::ffff:0:0/96 (IPv4-mapped) は末尾32bitを IPv4 として判定
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff
  ) {
    return isPublicIpv4(ipv4FromGroups(groups[6], groups[7]));
  }

  if ((groups[0] & 0xfe00) === 0xfc00) return false; // ULA fc00::/7
  if ((groups[0] & 0xffc0) === 0xfe80) return false; // link-local fe80::/10
  if ((groups[0] & 0xff00) === 0xff00) return false; // multicast ff00::/8
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) return false; // documentation
  if (groups[0] === 0x64 && groups[1] === 0xff9b) return false; // NAT64
  if (groups[0] === 0x2001 && groups[1] === 0x0000) return false; // Teredo
  if (groups[0] === 0x2002) {
    // 6to4 は埋め込まれた IPv4 で判定する
    return isPublicIpv4(ipv4FromGroups(groups[1], groups[2]));
  }

  return true;
}

export function isPublicIp(ip: string): boolean {
  if (net.isIPv4(ip)) return isPublicIpv4(ip);
  if (net.isIPv6(ip)) return isPublicIpv6(ip);
  return false;
}

/** URL を検証する。OK なら正規化済み URL を返す。 */
export async function assertPublicHttpUrl(raw: string): Promise<UrlSafetyResult> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "Invalid URL" };
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    return { ok: false, reason: "Invalid URL protocol" };
  }
  if (url.username || url.password) {
    return { ok: false, reason: "Credentials in URL are not allowed" };
  }
  const port = url.port === "" ? (url.protocol === "https:" ? "443" : "80") : url.port;
  if (port !== "80" && port !== "443") {
    return { ok: false, reason: "Port not allowed" };
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host) return { ok: false, reason: "Invalid host" };

  // リテラルIPは直接判定
  const literalFamily = net.isIP(host);
  if (literalFamily) {
    return isPublicIp(host)
      ? { ok: true, url, addresses: [{ address: host, family: literalFamily }] }
      : { ok: false, reason: "Private address not allowed" };
  }

  const blockedHostnames = ["localhost", "localhost.localdomain", "metadata", "metadata.google.internal"];
  if (blockedHostnames.includes(host.toLowerCase()) || host.toLowerCase().endsWith(".local") || host.toLowerCase().endsWith(".internal")) {
    return { ok: false, reason: "Host not allowed" };
  }

  let records: LookupAddress[];
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
    if (records.length === 0) return { ok: false, reason: "Host not resolvable" };
    for (const rec of records) {
      if (!isPublicIp(rec.address)) {
        return { ok: false, reason: "Private address not allowed" };
      }
    }
  } catch {
    return { ok: false, reason: "Host not resolvable" };
  }

  const ordered = [...records].sort((a, b) => (a.family === 4 ? 0 : 1) - (b.family === 4 ? 0 : 1));
  return { ok: true, url, addresses: ordered };
}

type PinnedLookup = NonNullable<HttpRequestOptions["lookup"]>;

/**
 * 検証済みの IP に接続先を固定して HTTP(S) リクエストを送る。
 * DNS を再解決しないため、検証後の DNS 再バインド（TOCTOU）を防ぐ。
 */
function requestPinned(
  url: URL,
  addresses: LookupAddress[],
  init: RequestInit
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((value, key) => {
      headers[key] = value;
    });
    if (!headers["accept-encoding"]) headers["accept-encoding"] = "identity";

    const lookup: PinnedLookup = (_hostname, options, callback) => {
      if (options.all) {
        callback(null, addresses);
        return;
      }
      const first = addresses[0];
      callback(null, first.address, first.family);
    };

    const options: HttpsRequestOptions = {
      method: init.method || "GET",
      headers,
      signal: init.signal ?? undefined,
      lookup,
    };

    const onResponse = (res: http.IncomingMessage) => {
      const responseHeaders = new Headers();
      for (const [key, value] of Object.entries(res.headers)) {
        if (value === undefined) continue;
        responseHeaders.set(key, Array.isArray(value) ? value.join(", ") : String(value));
      }

      const encoding = String(res.headers["content-encoding"] || "").toLowerCase();
      let stream: NodeJS.ReadableStream = res;
      if (encoding === "gzip") stream = res.pipe(createGunzip());
      else if (encoding === "deflate") stream = res.pipe(createInflate());
      else if (encoding === "br") stream = res.pipe(createBrotliDecompress());
      if (encoding) {
        responseHeaders.delete("content-encoding");
        responseHeaders.delete("content-length");
      }

      resolve(
        new Response(Readable.toWeb(stream as Readable) as unknown as BodyInit, {
          status: res.statusCode || 502,
          statusText: res.statusMessage,
          headers: responseHeaders,
        })
      );
    };

    const req = url.protocol === "https:"
      ? https.request(url, options, onResponse)
      : http.request(url, options, onResponse);
    req.on("error", reject);
    if (init.body) {
      if (typeof init.body === "string") req.write(init.body);
      else if (init.body instanceof Uint8Array) req.write(init.body);
      else {
        req.destroy(new Error("Unsupported request body"));
        return;
      }
    }
    req.end();
  });
}

/** リダイレクトを手動で追いながら、各ホップを検証して取得する。 */
export async function fetchPublicHtml(
  rawUrl: string,
  init: RequestInit,
  maxHops = 3
): Promise<Response> {
  let current = rawUrl;
  for (let hop = 0; hop <= maxHops; hop++) {
    const check = await assertPublicHttpUrl(current);
    if (!check.ok) throw new Error("Blocked URL: " + check.reason);
    const response = await requestPinned(check.url, check.addresses, init);
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return response;
      await response.body?.cancel();
      current = new URL(location, check.url).toString();
      continue;
    }
    return response;
  }
  throw new Error("Too many redirects");
}
