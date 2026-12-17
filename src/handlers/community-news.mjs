const FEEDS = [
  { url: "https://myschool.ng/news/feeds", name: "Myschool.ng", host: "myschool.ng", trust: "student education publisher" },
  { url: "https://campusportalng.com/feed", name: "Campus Portal", host: "campusportalng.com", trust: "student education publisher" },
  { url: "https://fmino.gov.ng/feed/", name: "Federal Ministry of Information", host: "fmino.gov.ng", trust: "official government source" },
  { url: "https://scholarshipregion.com/feed/", name: "Scholarship Region", host: "scholarshipregion.com", trust: "scholarship publisher" },
  { url: "https://en.unesco.org/rss.xml", name: "UNESCO", host: "unesco.org", trust: "international education organisation" }
];
const MAX_ITEMS_PER_FEED = 12;
const MAX_AGE_DAYS = 30;
const enc = encodeURIComponent;

function decodeXml(value = "") {
  return String(value).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
function tag(xml, name) {
  const re = new RegExp("<(?:[\\w.-]+:)?" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?" + name + "\\s*>", "i");
  return decodeXml(xml.match(re)?.[1] || "");
}
function classify(title, body) {
  const text = (title + " " + body).toLowerCase();
  if (/scholarship|bursary|grant|fellowship|stipend|student loan/.test(text)) return { category: "Scholarships & Grants", tags: ["scholarship", "funding", "opportunity"] };
  if (/internship|intern\b|graduate trainee|vacancy|job opening|recruitment|career opportunity/.test(text)) return { category: "Jobs & Internships", tags: ["jobs", "internships", "career"] };
  if (/competition|contest|hackathon|challenge|award|prize/.test(text)) return { category: "Competitions", tags: ["competition", "students"] };
  if (/event|conference|summit|workshop|webinar|matriculation|convocation|orientation/.test(text)) return { category: "Events & Programmes", tags: ["events", "campus"] };
  if (/university|polytechnic|college|campus|student|education|school|jamb|waec|neco|nelfund|admission|academic|lecture|examination/.test(text)) return { category: "Education News", tags: ["education", "students", "Nigeria"] };
  return null;
}
function validSourceUrl(raw, host) {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && (url.hostname === host || url.hostname.endsWith("." + host)) ? url.href : "";
  } catch { return ""; }
}
function parseFeed(xml, source) {
  const blocks = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map(x => x[2]);
  return blocks.slice(0, 30).map(block => {
    const title = tag(block, "title");
    let link = tag(block, "link");
    if (!link) {
      const href = block.match(/<(?:[\w.-]+:)?link\b[^>]*href=["']([^"']+)["']/i);
      link = href?.[1] || "";
    }
    const sourceUrl = validSourceUrl(link, source.host);
    const description = tag(block, "description") || tag(block, "summary") || tag(block, "encoded") || tag(block, "content");
    const published = tag(block, "pubDate") || tag(block, "published") || tag(block, "updated") || tag(block, "date");
    const imageMatch = block.match(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*(?:url|href)=["']([^"']+)["']/i);
    let imageUrl = "";
    if (imageMatch) {
      try { const u = new URL(imageMatch[1]); if (u.protocol === "https:") imageUrl = u.href; } catch {}
    }
    const date = published ? new Date(published) : null;
    return { title, sourceUrl, description: description.slice(0, 900), publishedAt: date && Number.isFinite(date.getTime()) ? date.toISOString() : "", imageUrl };
  }).filter(item => item.title && item.sourceUrl);
}
async function fetchFeed(source) {
  const response = await fetch(source.url, {
    headers: { "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml", "User-Agent": "PRIME-CBT-CommunityBot/1.0 (+https://prime-cbt.name.ng)" },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error(source.name + " feed returned HTTP " + response.status);
  return parseFeed(await response.text(), source);
}
async function saveItems(env, items) {
  const base = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not configured.");
  let inserted = 0, skipped = 0;
  for (const item of items) {
    const existing = await fetch(base + "/rest/v1/connect_campus_posts?source_url=eq." + enc(item.sourceUrl) + "&select=id&limit=1", {
      headers: { apikey: key, Authorization: "Bearer " + key }
    });
    if (!existing.ok) throw new Error("Could not check duplicate source item: HTTP " + existing.status);
    if ((await existing.json()).length) { skipped++; continue; }
    const sameTitle = await fetch(base + "/rest/v1/connect_campus_posts?title=eq." + enc(item.title.slice(0, 240)) + "&created_at=gte." + enc(new Date(Date.now() - MAX_AGE_DAYS * 86400000).toISOString()) + "&select=id&limit=1", {
      headers: { apikey: key, Authorization: "Bearer " + key }
    });
    if (!sameTitle.ok) throw new Error("Could not check duplicate Community title: HTTP " + sameTitle.status);
    if ((await sameTitle.json()).length) { skipped++; continue; }
    const row = {
      title: item.title.slice(0, 240),
      body: item.description || ("Read the original announcement from " + item.sourceName + "."),
      image_url: item.imageUrl || null,
      category: item.category,
      created_by: "PRIME CBT • Automatic update",
      audience_scope: "global",
      school_id: null,
      source_tag: "Automatic • " + item.sourceName,
      content_tags: item.tags,
      is_published: true,
      source_url: item.sourceUrl,
      created_at: item.publishedAt
    };
    const response = await fetch(base + "/rest/v1/connect_campus_posts", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(row)
    });
    if (response.ok) inserted++;
    else if (response.status === 409) skipped++;
    else throw new Error("Could not save feed item (" + response.status + "): " + (await response.text()).slice(0, 300));
  }
  return { inserted, skipped };
}
export async function runCommunityNewsSync(env) {
  const now = Date.now(), cutoff = now - MAX_AGE_DAYS * 86400000;
  const collected = [], failures = [];
  for (const source of FEEDS) {
    try {
      const entries = await fetchFeed(source);
      for (const entry of entries) {
        const published = new Date(entry.publishedAt).getTime();
        if (!Number.isFinite(published) || published > now + 86400000 || published < cutoff) continue;
        const classification = classify(entry.title, entry.description);
        if (!classification) continue;
        collected.push({ ...entry, ...classification, sourceName: source.name });
      }
    } catch (error) {
      failures.push({ source: source.name, error: error?.message || String(error) });
      console.error("[community-news] source failed:", source.name, error?.message || String(error));
    }
  }
  const unique = [...new Map(collected.map(item => [item.sourceUrl, item])).values()]
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
    .slice(0, MAX_ITEMS_PER_FEED * FEEDS.length);
  const saved = unique.length ? await saveItems(env, unique) : { inserted: 0, skipped: 0 };
  return { sources: FEEDS.length, collected: unique.length, ...saved, failures };
}
