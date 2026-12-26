import seed from "./media-seed.json";

// Set VITE_MEDIA_BASE to a CDN origin to serve all static media from there.
const BASE = (import.meta as any).env?.VITE_MEDIA_BASE ?? "/media";
export const slug = (s: string) => s.toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
const files = (path: string) => [`${BASE}/${path}.webp`, `${BASE}/${path}.jpg`, `${BASE}/${path}.svg`];

/** Fixed URLs per menu_item_id, for items whose file name should not follow the dish name. */
export const itemOverrides: Record<number, string> = {};
export const dishPaths = Object.fromEntries(seed.dishes.map((d) => [d, files(`dishes/${d}`)]));
export const categoryPaths = Object.fromEntries(seed.categories.map((c) => [c, files(`categories/${c}`)]));
// Interior photo first; if it is not downloaded yet, a real food photo; the drawing only as a last resort.
const hero = (name: string, food: string[]) => {
  const [webp, jpg, svg] = files(`interior/${name}`);
  return [webp, jpg, ...food.map((f) => `${BASE}/${f}.jpg`), svg];
};
export const heroes = {
  login_hero: hero("login-hero", ["categories/default", "dishes/paneer-tikka", "dishes/masala-dosa"]),
  outlet_hero: hero("outlet-hero", ["dishes/paneer-tikka", "categories/default", "dishes/masala-dosa"]),
};

// Names that should reuse a seeded photo, e.g. "Garlic Naan" or "Plain Dosa".
const aliases: [RegExp, string][] = [[/paneer.*tikka/, "paneer-tikka"], [/butter-chicken/, "butter-chicken"], [/chicken.*biryani/, "chicken-biryani"], [/biryani/, "veg-biryani"], [/dosa/, "masala-dosa"], [/naan/, "butter-naan"], [/jamun/, "gulab-jamun"], [/chai|(^|-)tea($|-)/, "masala-chai"], [/coffee/, "cold-coffee"]];

const categoryAliases: [RegExp, string][] = [[/starter|appetizer|snack/, "starters"], [/main|curr/, "mains"], [/bread|roti|naan/, "breads"], [/rice|biryani/, "rice"], [/dessert|sweet/, "desserts"], [/beverage|drink/, "beverages"]];

/** Best candidate first. Menus are tenant data, so unknown dishes and categories resolve by slug. */
export function dishSources({ id, name, category }: { id?: number; name: string; category?: string }) {
  const raw = slug(category ?? "") || "default";
  const c = categoryAliases.find(([re]) => re.test(raw))?.[1] ?? raw;
  const all = [
    ...(id && itemOverrides[id] ? [itemOverrides[id]] : []),
    ...(dishPaths[slug(name)] ?? files(`dishes/${slug(name)}`)),
    ...(dishPaths[aliases.find(([re]) => re.test(slug(name)))?.[1] ?? ""] ?? []),
    ...(categoryPaths[c] ?? files(`categories/${c}`)),
    ...categoryPaths.default,
  ];
  // Real photos (including the default) win over SVG placeholders.
  return [...all.filter((s) => !s.endsWith(".svg")), ...all.filter((s) => s.endsWith(".svg"))];
}
