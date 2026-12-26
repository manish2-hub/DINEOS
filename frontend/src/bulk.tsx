import { FormEvent, useState } from "react";
import type { Api } from "./manage";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { slug } from "@/assets/mediaManifest";

const t = (category: string, list: string) => list.split(",").map((p) => { const [name, price, station] = p.split(":"); return { category, name, price, station: station || "KITCHEN" }; });
const TEMPLATES: Record<string, ReturnType<typeof t>> = {
  "North Indian": [...t("Starters", "Paneer Tikka:240,Hara Bhara Kabab:180,Veg Crispy:170"), ...t("Mains", "Dal Makhani:260,Paneer Butter Masala:280,Veg Kolhapuri:230,Jeera Rice:150,Veg Biryani:220"), ...t("Breads", "Butter Naan:60,Tandoori Roti:30"), ...t("Desserts", "Gulab Jamun:90:DESSERT")],
  Cafe: [...t("Beverages", "Masala Chai:30:BAR,Filter Coffee:50:BAR,Cold Coffee:120:BAR,Fresh Lime Soda:80:BAR"), ...t("Snacks", "Samosa:30,Veg Sandwich:90,French Fries:110,Vada Pav:35"), ...t("Desserts", "Brownie:140:DESSERT")],
};
const SAMPLE = "category,name,price,station\nStarters,Paneer Tikka,240,KITCHEN\nBeverages,Masala Chai,30,BAR\n";

export default function BulkAdd({ api, outlet, menu, done }: { api: Api; outlet: number; menu: any[]; done: () => void }) {
  const base = `outlets/${outlet}/`;
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function job(work: () => Promise<string>) {
    setBusy(true); setNote("Working…");
    try { setNote(await work()); done(); } catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
  }
  const imported = (body: object) => job(async () => { const r: any = await api(`${base}menu/import/`, body); return `${r.added} items added, ${r.updated} updated.`; });
  const photos = (files: File[]) => job(async () => {
    let ok = 0; const missed: string[] = [];
    for (const [n, f] of files.entries()) {
      const item = menu.find((m) => slug(m.name) === slug(f.name.replace(/\.[^.]+$/, "")));
      if (!item) { missed.push(f.name); continue; }
      setNote(`Uploading ${n + 1} of ${files.length}…`);
      const body = new FormData(); body.append("image", f);
      try { await api(`${base}menu/${item.id}/image/`, body); ok++; } catch { missed.push(f.name); }
    }
    return `${ok} photos added.${missed.length ? ` Not matched or rejected: ${missed.join(", ")}` : ""}`;
  });
  const tables = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const body = Object.fromEntries(new FormData(e.currentTarget));
    job(async () => { const r: any = await api(`${base}tables/bulk/`, body); return `${r.added} tables added.`; }); };
  const pick = "cursor-pointer rounded-lg border border-line bg-card px-4 py-2.5 text-center font-semibold focus-within:outline-2";
  return <Card className="mb-4">
    <h2 className="m-0 mb-1 text-base font-semibold">Quick setup</h2>
    <p className="m-0 mb-3 text-sm text-muted-foreground">Add your whole menu, photos and tables in a few clicks.</p>
    <div className="grid gap-4 md:grid-cols-3">
      <div className="flex flex-col gap-2"><b>1. Menu</b>
        <label className={pick}>Upload Excel or CSV<input type="file" accept=".xlsx,.csv" disabled={busy} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const body = new FormData(); body.append("file", f); imported(body); }} /></label>
        <a className="text-sm text-primary" download="dineos-menu-sample.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE)}`}>Download sample file</a>
        <select aria-label="Menu template" className="m-0 min-h-11 rounded-lg border border-line bg-card px-3" value="" disabled={busy} onChange={(e) => { const rows = TEMPLATES[e.target.value]; if (rows && confirm(`Add ${rows.length} ${e.target.value} items? Items with the same name get the template price.`)) imported({ rows }); }}>
          <option value="">Use a ready menu…</option>{Object.keys(TEMPLATES).map((k) => <option key={k}>{k}</option>)}</select></div>
      <div className="flex flex-col gap-2"><b>2. Photos</b>
        <label className={pick}>Choose many photos<input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={busy} className="sr-only" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) photos(f); }} /></label>
        <span className="text-sm text-muted-foreground">Name each file like the dish, e.g. paneer-tikka.jpg (2 MB each).</span></div>
      <form onSubmit={tables} className="m-0 flex flex-col gap-2"><b>3. Tables</b>
        <div className="flex gap-2"><Input name="start" type="number" min="1" max="999" placeholder="From" required /><Input name="end" type="number" min="1" max="999" placeholder="To" required /></div>
        <Input name="floor" placeholder="Floor (optional)" /><Button disabled={busy}>Add tables</Button></form>
    </div>
    {note && <p role="status" className="mb-0 mt-3 rounded-lg border border-line bg-canvas p-2 text-ink text-sm">{note}</p>}
  </Card>;
}
