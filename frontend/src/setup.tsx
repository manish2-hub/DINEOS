import { FormEvent, useEffect, useState } from "react";
import QRCode from "qrcode";
import { ImagePlus, Trash2, QrCode, Printer } from "lucide-react";
import type { Api } from "./manage";
import BulkAdd from "./bulk";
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

export default function Setup({ api, outlet }: { api: Api; outlet: number }) {
  const base = `outlets/${outlet}/`;
  const [tables, setTables] = useState<any[]>([]);
  const [menu, setMenu] = useState<any[]>([]);
  const [qr, setQr] = useState<{ label: string; src: string; url: string } | null>(null);
  const [problem, setProblem] = useState("");
  const [editing, setEditing] = useState<any>(null);
  const editTable = (t: any) => { const label = prompt("Table number", t.label); if (!label) return; const floor = prompt("Floor or section (may be empty)", t.floor ?? ""); if (floor !== null) run(`tables/${t.id}/`, { label, floor }, "PATCH"); };
  const load = () => Promise.all([api(`${base}tables/`).then(setTables), api(`${base}menu/`).then(setMenu)]).catch((e) => setProblem(e.message));
  useEffect(() => { load(); }, []);
  const run = (p: string, body?: object, method?: string) => api(base + p, body, method).then(() => { setProblem(""); return load(); }).catch((e) => setProblem(e.message));
  const add = (path: string) => (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = e.currentTarget; run(path, Object.fromEntries(new FormData(f))).then(() => f.reset()); };
  const showQr = async (t: any) => { const url = `${location.origin}/q/${t.qr_token}`; setQr({ label: t.label, url, src: await QRCode.toDataURL(url, { width: 480, margin: 1 }) }); };
  const upload = (id: number, file?: File) => { if (!file) return; uploadDishImage(api, outlet, id, file).then(() => { setProblem(""); return load(); }).catch((e) => setProblem(e.message)); };
  const option = (id: number, kind: string) => {
    const name = prompt(kind === "VARIANT" ? "Size or variant name" : "Add-on name"); if (!name) return;
    const price = prompt("Extra price in ₹ (0 if none)", "0"); if (price !== null) run(`menu/${id}/options/`, { kind, name, price });
  };
  return <>
    {problem && <p className="error">{problem}</p>}
    {qr && <section className="panel qrcard">
      <div className="receipt"><h2>Table {qr.label}</h2><img src={qr.src} alt={`QR code for table ${qr.label}`} /><p>Scan to view the menu and order</p></div>
      <div><p className="muted">{qr.url}</p>{location.hostname === "localhost" && <p className="error">This QR points to localhost, so phones cannot open it. Open this app by your network or domain address before printing.</p>}
        <button onClick={() => print()}><Printer size={16} /> Print</button> <button className="plain" onClick={() => setQr(null)}>Close</button></div>
    </section>}
    <BulkAdd api={api} outlet={outlet} menu={menu} done={load} />
    <div className="split">
      <section className="panel">
        <h2>Tables <span className="muted">({tables.length})</span></h2>
        <form onSubmit={add("tables/")}><input name="label" placeholder="Table number" required /><input name="floor" placeholder="Floor (optional)" /><button>Add table</button></form>
        {tables.map((t) => <div key={t.id} className="row line"><strong>Table {t.label}{t.floor && <small className="muted"> {t.floor}</small>}</strong><span className="tools">
          <button className="link" onClick={() => editTable(t)}>Edit</button>
          <button className="link" onClick={() => confirm(`New QR for table ${t.label}? The printed one stops working.`) && run(`tables/${t.id}/rotate-qr/`, {}).then(() => setQr(null))}>New QR</button>
          <button className="link" onClick={() => showQr(t)}><QrCode size={16} /> QR</button>
          <a href={`/q/${t.qr_token}`} target="_blank">Menu</a>
          <button className="plain" aria-label={`Remove table ${t.label}`} onClick={() => confirm(`Remove table ${t.label}?`) && run(`tables/${t.id}/`, undefined, "DELETE")}><Trash2 size={16} /></button></span></div>)}
      </section>
      <section className="panel">
        <h2>Menu <span className="muted">({menu.length})</span></h2>
        <form onSubmit={add("menu/")}><CategoryField key={menu.length} used={[...new Set<string>(menu.map((i) => i.category))]} /><input name="name" placeholder="Item name" required />
          <input name="price" type="number" min="0.01" step="0.01" placeholder="Price" required />
          <select name="station" aria-label="Kitchen station" defaultValue="KITCHEN"><option value="KITCHEN">Kitchen</option><option value="BAR">Bar</option><option value="DESSERT">Dessert</option></select><button>Add item</button></form>
        {menu.map((i) => <div key={i.id} className="row line"><DishImage id={i.id} name={i.name} category={i.category} src={i.image ? `/media/${i.image}` : null} className="size-12 self-center rounded-lg" /><span className="flex-1">{i.name}<small className="muted"> {i.category} · {money(i.price)}</small></span><span className="tools">
          <button className="link" onClick={() => setEditing(i)}>Edit</button>
          <button className={i.available ? "link" : "plain"} aria-pressed={!i.available} onClick={() => run(`menu/${i.id}/`, { available: !i.available }, "PATCH")}>{i.available ? "Mark sold out" : "Sold out · restore"}</button>
          <label className="link"><ImagePlus size={16} /> Photo<input type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(e) => upload(i.id, e.target.files?.[0])} /></label>
          <button className="link" onClick={() => option(i.id, "VARIANT")}>+ Size</button><button className="link" onClick={() => option(i.id, "ADDON")}>+ Add-on</button>
          <button className="plain" aria-label={`Delete ${i.name}`} onClick={() => confirm(`Delete ${i.name}?`) && run(`menu/${i.id}/`, undefined, "DELETE")}><Trash2 size={16} /></button></span></div>)}
      </section>
    </div>
    {editing && <ItemEditor api={api} outlet={outlet} item={editing} close={() => setEditing(null)} done={load} />}
  </>;
}
