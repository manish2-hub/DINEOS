import { FormEvent, useEffect, useState } from "react";
import { ImagePlus, Trash2, Plus } from "lucide-react";
import type { Api } from "./manage";
import { money } from "./charts";
import { DishImage } from "@/components/DishImage";
import ItemEditor from "./item-editor";
import { uploadDishImage } from "@/lib/media";

const PRESETS = ["Starters", "Snacks", "Main Course", "Breads", "Rice", "Desserts", "Drinks"];

function CategoryField({ used }: { used: string[] }) {
  const [value, setValue] = useState("");
  const options = [...new Set([...used, ...PRESETS.filter((p) => !used.some((u) => u.toLowerCase() === p.toLowerCase()))])];
  if (value === "__new") return <input name="category" placeholder="New category name" autoFocus required onKeyDown={(e) => e.key === "Escape" && setValue("")} />;
  return <select name="category" aria-label="Category" required value={value} onChange={(e) => setValue(e.target.value)} className="min-h-11 min-w-0 rounded-lg border border-border bg-card px-3">
    <option value="" disabled>Category</option>
    {options.map((c) => <option key={c} value={c}>{c}</option>)}
    <option value="__new">+ New category</option>
  </select>;
}

export default function MenuPage({ api, outlet }: { api: Api; outlet: number }) {
  const base = `outlets/${outlet}/`;
  const [menu, setMenu] = useState<any[] | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [show, setShow] = useState("all");
  const [station, setStation] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [note, setNote] = useState({ text: "", bad: false });
  const fail = (e: Error) => setNote({ text: e.message, bad: true });
  const load = () => api(`${base}menu/`).then(setMenu).catch(fail);
  useEffect(() => { load(); }, []);
  const run = (p: string, body?: object, method?: string) => api(base + p, body, method).then(() => { setNote({ text: "", bad: false }); return load(); }).then(() => true, (e) => { fail(e); return false; });
  const upload = (i: any, file?: File) => { if (!file) return; setNote({ text: `Uploading photo for ${i.name}…`, bad: false });
    uploadDishImage(api, outlet, i.id, file).then(() => { setNote({ text: `Photo saved for ${i.name}.`, bad: false }); return load(); }).catch(fail); };
  const option = (id: number, kind: string) => {
    const name = prompt(kind === "VARIANT" ? "Size or variant name" : "Add-on name"); if (!name) return;
    const price = prompt("Extra price in ₹ (0 if none)", "0"); if (price !== null) run(`menu/${id}/options/`, { kind, name, price });
  };
  const all = menu ?? [];
  const categories = [...new Set<string>(all.map((i) => i.category))];
  const match: Record<string, (i: any) => boolean> = { all: () => true, on: (i) => i.available, off: (i) => !i.available, nophoto: (i) => !i.image };
  const shown = all.filter((i) => (category === "All" || i.category === category) && (!station || i.station === station) && match[show](i) && i.name.toLowerCase().includes(query.trim().toLowerCase()));
  const clear = () => { setQuery(""); setCategory("All"); setShow("all"); setStation(""); };

  return <div className="mp">
    <div className="mp-bar">
      <input type="search" aria-label="Search dishes" placeholder="Search dishes" value={query} onChange={(e) => setQuery(e.target.value)} />
      <select aria-label="Status" value={show} onChange={(e) => setShow(e.target.value)}><option value="all">All items</option><option value="on">Available</option><option value="off">Sold out</option><option value="nophoto">Without photo</option></select>
      <select aria-label="Station" value={station} onChange={(e) => setStation(e.target.value)}><option value="">All stations</option><option value="KITCHEN">Kitchen</option><option value="BAR">Bar</option><option value="DESSERT">Dessert</option></select>
      <button onClick={() => setAdding(!adding)} aria-expanded={adding}><Plus size={16} /> Add item</button>
    </div>
    {adding && <section className="panel"><form className="mp-bar" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = e.currentTarget; run("menu/", Object.fromEntries(new FormData(f))).then((ok) => ok && f.reset()); }}>
      <CategoryField key={all.length} used={categories} /><input name="name" placeholder="Item name" required />
      <input name="price" type="number" min="0.01" step="0.01" placeholder="Price" required />
      <select name="station" aria-label="Kitchen station" defaultValue="KITCHEN"><option value="KITCHEN">Kitchen</option><option value="BAR">Bar</option><option value="DESSERT">Dessert</option></select><button>Save item</button></form></section>}
    <div className="mp-cats">{["All", ...categories].map((c) => <button key={c} className={c === category ? "on" : ""} aria-pressed={c === category} onClick={() => setCategory(c)}>{c} ({c === "All" ? all.length : all.filter((i) => i.category === c).length})</button>)}</div>
    {note.text && <p role="status" className={note.bad ? "error" : "muted"}>{note.text}</p>}
    {!menu ? <p className="muted">Loading…</p> : !shown.length && <p className="muted">{all.length ? <>No dishes match. <button className="link" onClick={clear}>Clear filters</button></> : "No dishes yet. Use Add item, or upload your menu in Setup."}</p>}
    <div className="mp-grid">{shown.map((i) => <article key={i.id} className={i.available ? "" : "off"}>
      <label className="mp-photo"><DishImage id={i.id} name={i.name} category={i.category} src={i.image ? `/media/${i.image}` : null} className="h-full w-full" />
        <span><ImagePlus size={14} /> {i.image ? "Change photo" : "Add photo"}</span>
        <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" onChange={(e) => { upload(i, e.target.files?.[0]); e.target.value = ""; }} /></label>
      <div className="mp-body"><h3>{i.name}</h3><p>{i.category}</p><b>{money(i.price)}</b></div>
      <div className="mp-actions">
        <button className="link" onClick={() => setEditing(i)}>Edit</button>
        <button className="link" onClick={() => run(`menu/${i.id}/`, { available: !i.available }, "PATCH")}>{i.available ? "Mark sold out" : "Restore"}</button>
        <button className="link" onClick={() => option(i.id, "VARIANT")}>+ Size</button>
        <button className="link" onClick={() => option(i.id, "ADDON")}>+ Add-on</button>
        <button className="plain" aria-label={`Delete ${i.name}`} onClick={() => confirm(`Delete ${i.name}?`) && run(`menu/${i.id}/`, undefined, "DELETE")}><Trash2 size={16} /></button>
      </div></article>)}</div>
    {editing && <ItemEditor api={api} outlet={outlet} item={editing} close={() => setEditing(null)} done={load} />}
  </div>;
}
