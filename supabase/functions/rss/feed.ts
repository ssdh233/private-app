// Fetching, discovery and parsing of RSS 2.0 / RSS 1.0 (RDF) / Atom feeds.
import { XMLParser } from "npm:fast-xml-parser@4.5.0";

export type ParsedItem = {
  guid: string;
  title: string;
  link: string | null;
  summary: string | null;
  image: string | null;
  publishedAt: string | null;
};

export type ParsedFeed = { title: string; siteUrl: string | null; items: ParsedItem[] };

const UA = "Mozilla/5.0 (compatible; private-rss-reader/1.0)";
const SUMMARY_MAX = 400;

// deno-lint-ignore no-explicit-any
type Node = any;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: false,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  htmlEntities: true,
  processEntities: true,
  isArray: (name) => ["item", "entry", "link", "media:content", "media:thumbnail", "enclosure"].includes(name),
});

const arr = (v: Node): Node[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Text content of a node that may carry attributes. */
const text = (v: Node): string => {
  if (v == null) return "";
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === "object") return text(v["#text"]);
  return String(v).trim();
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

/** HTML → one line of plain text. */
export const plain = (html: string) =>
  decodeEntities(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]*>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();

const shorten = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

const absolute = (href: string | null | undefined, base: string): string | null => {
  if (!href) return null;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return null;
  }
};

const firstImg = (html: string) => /<img[^>]+src=["']([^"']+)["']/i.exec(html)?.[1] ?? null;

const date = (...candidates: Node[]): string | null => {
  for (const c of candidates) {
    const s = text(c);
    if (!s) continue;
    const t = Date.parse(s);
    if (!Number.isNaN(t)) return new Date(t).toISOString();
  }
  return null;
};

/** Image from media:thumbnail / media:content / enclosure / the first <img>. */
const imageOf = (it: Node, html: string, base: string): string | null => {
  const group = it["media:group"] ?? {};
  const thumb = [...arr(it["media:thumbnail"]), ...arr(group["media:thumbnail"])][0]?.["@_url"];
  const media = [...arr(it["media:content"]), ...arr(group["media:content"])].find(
    (m: Node) => m?.["@_medium"] === "image" || /^image\//.test(m?.["@_type"] ?? ""),
  )?.["@_url"];
  const enclosure = arr(it.enclosure).find((e: Node) => /^image\//.test(e?.["@_type"] ?? ""))?.["@_url"];
  return absolute(thumb ?? media ?? enclosure ?? firstImg(html), base);
};

const atomLink = (links: Node[], rel = "alternate"): string | null => {
  const l = links.find((x) => typeof x === "object" && (x["@_rel"] ?? "alternate") === rel) ?? null;
  return l ? l["@_href"] ?? null : null;
};

export function parseFeed(xml: string, feedUrl: string): ParsedFeed {
  const doc = parser.parse(xml);

  // Atom
  if (doc.feed) {
    const f = doc.feed;
    const links = arr(f.link);
    const siteUrl = absolute(atomLink(links), feedUrl);
    const base = siteUrl ?? feedUrl;
    const items = arr(f.entry).map((e: Node): ParsedItem => {
      const link = absolute(atomLink(arr(e.link)) ?? text(arr(e.link)[0]?.["@_href"]), base);
      const html = text(e.content) || text(e.summary);
      const title = plain(text(e.title));
      return {
        guid: text(e.id) || link || title,
        title,
        link,
        summary: shorten(plain(text(e.summary) || text(e.content)), SUMMARY_MAX) || null,
        image: imageOf(e, html, base),
        publishedAt: date(e.published, e.updated, e.issued, e.modified),
      };
    });
    return { title: plain(text(f.title)), siteUrl, items };
  }

  // RSS 2.0 (rss > channel > item) or RSS 1.0 (rdf:RDF > channel + item)
  const root = doc.rss ?? doc["rdf:RDF"] ?? doc.RDF;
  if (!root) throw new Error("RSS / Atom フィードではありません");
  const ch = arr(root.channel)[0] ?? {};
  const siteUrl = absolute(text(arr(ch.link).find((l: Node) => typeof l !== "object" || l["#text"]) ?? ""), feedUrl);
  const base = siteUrl ?? feedUrl;
  const rawItems = [...arr(ch.item), ...arr(root.item)];
  const items = rawItems.map((it: Node): ParsedItem => {
    const link = absolute(text(arr(it.link)[0]) || text(it.guid?.["@_isPermaLink"] !== "false" ? it.guid : ""), base);
    const html = text(it["content:encoded"]) || text(it.description);
    const title = plain(text(it.title));
    return {
      guid: text(it.guid) || it["@_rdf:about"] || link || title,
      title,
      link,
      summary: shorten(plain(text(it.description) || text(it["content:encoded"])), SUMMARY_MAX) || null,
      image: imageOf(it, html, base),
      publishedAt: date(it.pubDate, it["dc:date"], it.published, it.updated),
    };
  });
  return { title: plain(text(ch.title)), siteUrl, items: items.filter((i) => i.guid) };
}

/** Decodes with the charset of the header or the XML / HTML declaration (e.g. Shift_JIS). */
function decode(buf: ArrayBuffer, contentType: string | null): string {
  const head = new TextDecoder("latin1").decode(buf.slice(0, 1024));
  const charset =
    /charset=["']?([\w-]+)/i.exec(contentType ?? "")?.[1] ??
    /<\?xml[^>]*encoding=["']([\w-]+)["']/i.exec(head)?.[1] ??
    /<meta[^>]*charset=["']?([\w-]+)/i.exec(head)?.[1] ??
    "utf-8";
  try {
    return new TextDecoder(charset.toLowerCase()).decode(buf);
  } catch {
    return new TextDecoder("utf-8").decode(buf);
  }
}

const looksLikeHtml = (body: string, contentType: string | null) =>
  /text\/html/i.test(contentType ?? "") || /^\s*(<!doctype html|<html)/i.test(body);

/** <link rel="alternate" type="application/rss+xml" href="..."> of an HTML page. */
export function discover(html: string, pageUrl: string): string | null {
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    if (!/rel=["']?alternate/i.test(tag)) continue;
    if (!/type=["']?application\/(rss|atom|rdf)\+xml/i.test(tag)) continue;
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    const abs = absolute(href ? decodeEntities(href) : null, pageUrl);
    if (abs) return abs;
  }
  return null;
}

export type FetchResult =
  | { status: "not-modified" }
  | { status: "ok"; url: string; feed: ParsedFeed; etag: string | null; lastModified: string | null };

async function get(url: string, cache?: { etag?: string | null; lastModified?: string | null }) {
  const headers: Record<string, string> = {
    "User-Agent": UA,
    Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.8, */*;q=0.5",
  };
  if (cache?.etag) headers["If-None-Match"] = cache.etag;
  if (cache?.lastModified) headers["If-Modified-Since"] = cache.lastModified;
  const res = await fetch(url, { headers, redirect: "follow", signal: AbortSignal.timeout(15000) });
  if (res.status === 304) return { res, body: "" };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return { res, body: decode(await res.arrayBuffer(), res.headers.get("content-type")) };
}

/** Fetches a feed; an HTML page is followed to the feed it links to (once). */
export async function fetchFeed(
  url: string,
  cache?: { etag?: string | null; lastModified?: string | null },
): Promise<FetchResult> {
  let { res, body } = await get(url, cache);
  if (res.status === 304) return { status: "not-modified" };
  let finalUrl = res.url || url;
  if (looksLikeHtml(body, res.headers.get("content-type"))) {
    const found = discover(body, finalUrl);
    if (!found) throw new Error("このページにはフィードが見つかりません");
    ({ res, body } = await get(found));
    finalUrl = res.url || found;
  }
  return {
    status: "ok",
    url: finalUrl,
    feed: parseFeed(body, finalUrl),
    etag: res.headers.get("etag"),
    lastModified: res.headers.get("last-modified"),
  };
}
