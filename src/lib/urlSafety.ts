import type { LookupAddress } from "node:dns";
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

const blocked = new BlockList();
for (const s of "0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.0.2.0/24 192.168.0.0/16 198.18.0.0/15 198.51.100.0/24 203.0.113.0/24 224.0.0.0/4 240.0.0.0/4".split(
  " ",
)) {
  const [ip = "", bits] = s.split("/"),
    hex = ip
      .split(".")
      .map((n) => (+n).toString(16).padStart(2, "0"))
      .join("");
  blocked.addSubnet(ip, Number(bits));
  blocked.addSubnet(`2002:${hex.slice(0, 4)}:${hex.slice(4)}::`, 16 + Number(bits), "ipv6");
}
for (const s of "::/96 ::ffff:0:0:0/96 fc00::/7 fe80::/10 ff00::/8 2001:db8::/32 64:ff9b::/32 2001::/32".split(
  " ",
)) {
  const [ip = "", bits] = s.split("/");
  blocked.addSubnet(ip, Number(bits), "ipv6");
}

export const assertPublicHttpUrl = async (
  raw: string,
): Promise<{ ok: false; reason: string } | { ok: true; url: URL; addresses: LookupAddress[] }> => {
  const url = URL.canParse(raw) && new URL(raw),
    no = (reason: string) => ({ ok: false as const, reason });
  if (!url) return no("Invalid URL");
  const host = url.hostname.replace(/^\[|\]$/g, ""),
    literal = isIP(host);
  if (!/^https?:$/.test(url.protocol)) return no("Invalid URL protocol");
  if (url.username || url.password) return no("Credentials in URL are not allowed");
  if (url.port && !/^(80|443)$/.test(url.port)) return no("Port not allowed");
  if (/^(localhost(\.localdomain)?|metadata|.*\.(local|internal))$/.test(host))
    return no("Host not allowed");
  const addresses = literal
    ? [{ address: host, family: literal }]
    : await dns.lookup(host, { all: true, verbatim: true }).catch(() => []);
  if (!addresses.length) return no("Host not resolvable");
  if (
    addresses.some(
      ({ address: a }) => !isIP(a) || blocked.check(a, isIP(a) === 4 ? "ipv4" : "ipv6"),
    )
  )
    return no("Private address not allowed");
  return { ok: true, url, addresses: addresses.sort((a, b) => a.family - b.family) };
};

// oxlint-disable-next-line typescript/no-unsafe-type-assertion
export const toWeb = (s: Readable) => Readable.toWeb(s) as unknown as ReadableStream<Uint8Array>;
const request = (
  url: URL,
  addresses: LookupAddress[],
  init: { headers: Record<string, string>; signal: AbortSignal },
) =>
  new Promise<Response>((resolve, reject) => {
    (url.protocol === "https:" ? https : http)
      .request(
        url,
        {
          method: "GET",
          ...init,
          headers: {
            ...Object.fromEntries(new Headers(init.headers)),
            "accept-encoding": "identity",
          },
          lookup: (_, { all }, done) => {
            const [first] = addresses;
            if (all || !first) done(null, addresses);
            else done(null, first.address, first.family);
          },
        },
        (res) => {
          const headers = new Headers(),
            encoding = (res.headers["content-encoding"] || "").toLowerCase(),
            decode =
              encoding === "gzip"
                ? createGunzip()
                : encoding === "deflate"
                  ? createInflate()
                  : encoding === "br" && createBrotliDecompress();
          for (const [k, v] of Object.entries(res.headers))
            if (v !== undefined && !(encoding && /^content-(encoding|length)$/.test(k)))
              headers.set(k, [v].flat().join(", "));
          resolve(
            new Response(toWeb(decode ? res.pipe(decode) : res), {
              status: res.statusCode || 502,
              statusText: res.statusMessage ?? "",
              headers,
            }),
          );
        },
      )
      .on("error", reject)
      .end();
  });
export const fetchPublicHtml = async (
  raw: string,
  init: Parameters<typeof request>[2],
  hops = 4,
): Promise<Response> => {
  if (!hops) throw new Error("Too many redirects");
  const safe = await assertPublicHttpUrl(raw);
  if (!safe.ok) throw new Error("Blocked URL: " + safe.reason);
  const res = await request(safe.url, safe.addresses, init),
    next = res.status >= 300 && res.status < 400 && res.headers.get("location");
  if (!next) return res;
  await res.body?.cancel();
  return fetchPublicHtml(new URL(next, safe.url).toString(), init, hops - 1);
};
