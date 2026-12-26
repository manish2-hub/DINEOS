// Downloads freely licensed photos from Wikimedia into public/media (runs before dev and build).
// Existing files are kept. It never fails the build; rerun `npm run media:photos` to retry.
import { existsSync, mkdirSync, writeFileSync, appendFileSync } from "node:fs";
const media = new URL("../public/media/", import.meta.url);
const headers = { "User-Agent": "DineOS-dev-media/1.0 (restaurant app asset setup)" };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
// Wikimedia rate-limits bursts (HTTP 429): pause between requests and retry after the time it asks for.
const get = async (url) => {
  for (let tries = 1; ; tries++) {
    await wait(1500);
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    if (r.ok) return r;
    if (r.status !== 429 || tries === 4) throw new Error(`HTTP ${r.status}`);
    const seconds = Math.min(Number(r.headers.get("retry-after")) || tries * 10, 60);
    console.log(`  Wikimedia asked to wait ${seconds}s...`);
    await wait(seconds * 1000);
  }
};
const api = async (host, q) => (await get(`https://${host}/w/api.php?${new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...q })}`)).json();
const plain = (s = "") => s.replace(/<[^>]+>/g, "").trim();

// file name -> English Wikipedia article whose lead photo we use
const wanted = {
  "dishes/paneer-tikka": "Paneer tikka", "dishes/butter-chicken": "Butter chicken", "dishes/dal-makhani": "Dal makhani",
  "dishes/veg-biryani": "Biryani", "dishes/chicken-biryani": "Hyderabadi biryani", "dishes/masala-dosa": "Masala dosa",
  "dishes/butter-naan": "Naan", "dishes/gulab-jamun": "Gulab jamun", "dishes/masala-chai": "Masala chai", "dishes/cold-coffee": "Iced coffee",
  "categories/starters": "Samosa", "categories/mains": "Indian cuisine", "categories/breads": "Roti", "categories/rice": "Fried rice",
  "dishes/samosa": "Samosa",
  "categories/desserts": "Jalebi", "categories/beverages": "Lassi", "categories/default": "Thali",
};
const rooms = ["interior/login-hero", "interior/outlet-hero"];

async function credit(title) {
  const j = await api("commons.wikimedia.org", { titles: `File:${title}`, prop: "imageinfo", iiprop: "extmetadata|url", iiurlwidth: "1920" });
  const info = j.query?.pages?.[0]?.imageinfo?.[0];
  if (!info) throw new Error("no licence information");
  const m = info.extmetadata ?? {};
  return { url: info.thumburl, line: `${title} | ${plain(m.Artist?.value) || "unknown"} | ${plain(m.LicenseShortName?.value)} | ${info.descriptionurl}` };
}
async function save(name, url, line) {
  const bytes = Buffer.from(await (await get(url)).arrayBuffer());
  mkdirSync(new URL(name.split("/")[0] + "/", media), { recursive: true });
  writeFileSync(new URL(`${name}.jpg`, media), bytes);
  appendFileSync(new URL("CREDITS.md", media), `- ${name}.jpg: ${line}\n`);
}
const missing = (n) => !existsSync(new URL(`${n}.jpg`, media)) && !existsSync(new URL(`${n}.webp`, media));
let ok = 0, failed = 0;
async function attempt(name, job) {
  try { await job(); ok++; } catch (e) { failed++; console.warn(`  photo skipped: ${name} (${e.message})`); }
}
mkdirSync(media, { recursive: true });
for (const [name, article] of Object.entries(wanted).filter(([n]) => missing(n))) {
  await attempt(name, async () => {
    const page = (await api("en.wikipedia.org", { titles: article, redirects: "1", prop: "pageimages", piprop: "thumbnail|name", pithumbsize: "960" })).query.pages[0];
    if (!page.thumbnail) throw new Error("article has no photo");
    await save(name, page.thumbnail.source, (await credit(page.pageimage)).line);
  });
}
if (rooms.some(missing)) await attempt("interiors", async () => {
  let wide = [];
  for (const gsrsearch of ['restaurant interior filemime:image/jpeg incategory:"Quality images"', "restaurant interior tables filemime:image/jpeg"]) {
    const j = await api("commons.wikimedia.org", { generator: "search", gsrnamespace: "6", gsrlimit: "20", gsrsearch, prop: "imageinfo", iiprop: "size" });
    wide = (j.query?.pages ?? []).sort((a, b) => a.index - b.index).filter((p) => p.imageinfo?.[0].width > p.imageinfo?.[0].height);
    if (wide.length >= rooms.length) break;
  }
  if (!wide.length) throw new Error("no interior photo found");
  for (const [i, name] of rooms.entries()) if (missing(name) && wide[i]) {
    const c = await credit(wide[i].title.replace(/^File:/, ""));
    await save(name, c.url, c.line);
  }
});
console.log(`Photos: ${ok} steps done, ${failed} skipped`);
