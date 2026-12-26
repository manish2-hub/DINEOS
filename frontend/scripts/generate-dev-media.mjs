// Writes SVG placeholders into public/media. A .webp with the same name takes priority.
// Extra dishes: node scripts/generate-dev-media.mjs "Fish Curry" "Lassi"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const root = new URL("../", import.meta.url);
const seed = JSON.parse(readFileSync(new URL("src/assets/media-seed.json", root)));
const slug = (s) => s.toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
const inks = ["#C85A32", "#B45309", "#1F6F54", "#6B6560"];
function write(dir, name, body) {
  const out = new URL(`public/media/${dir}/`, root);
  mkdirSync(out, { recursive: true });
  writeFileSync(new URL(`${name}.svg`, out), body);
}
const svg = (w, h, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">${inner}</svg>`;
const dish = (i) => svg(400, 300, `<path fill="#F6EAE4" d="M0 0h400v300H0z"/><circle cx="200" cy="150" r="112" fill="#fff"/><circle cx="200" cy="150" r="80" fill="${inks[i % 4]}" opacity=".85"/><circle cx="174" cy="132" r="26" fill="#F6EAE4" opacity=".7"/><circle cx="228" cy="170" r="18" fill="#FAF7F2" opacity=".6"/>`);
[...seed.dishes, ...process.argv.slice(2).map(slug)].forEach((n, i) => write("dishes", n, dish(i)));
seed.categories.forEach((n, i) => write("categories", n, dish(i + 1)));
// A dining room at dusk: arches, pendant lamps, tables.
const arch = (x) => `<path fill="#3A231A" d="M${x} 900V420a130 130 0 0 1 260 0v480z"/>`;
const lamp = (x, y) => `<path stroke="#6B6560" d="M${x} 0v${y}"/><circle cx="${x}" cy="${y + 60}" r="110" fill="#E8A066" opacity=".14"/><path fill="#C85A32" d="M${x - 46} ${y + 40}a46 46 0 0 1 92 0z"/><circle cx="${x}" cy="${y + 44}" r="12" fill="#FFE2B8"/>`;
const table = (x) => `<ellipse cx="${x}" cy="760" rx="150" ry="28" fill="#8A5238"/><path stroke="#8A5238" stroke-width="14" d="M${x} 760v140"/>`;
const room = svg(1200, 900, `<path fill="#221A17" d="M0 0h1200v900H0z"/>${[80, 470, 860].map(arch).join("")}${lamp(210, 190)}${lamp(600, 130)}${lamp(990, 220)}${[230, 610, 980].map(table).join("")}`);
seed.interior.forEach((n) => write("interior", n, room));
console.log("Placeholder media written to public/media");
