import { FormEvent, useEffect, useState } from "react";
import QRCode from "qrcode";
import { Trash2, QrCode, Printer } from "lucide-react";
import type { Api } from "./manage";
import BulkAdd from "./bulk";

export default function Setup({ api, outlet }: { api: Api; outlet: number }) {
  const base = `outlets/${outlet}/`;
  const [tables, setTables] = useState<any[]>([]);
  const [menu, setMenu] = useState<any[]>([]);
  const [qr, setQr] = useState<{ label: string; src: string; url: string } | null>(null);
  const [problem, setProblem] = useState("");
  const editTable = (t: any) => { const label = prompt("Table number", t.label); if (!label) return; const floor = prompt("Floor or section (may be empty)", t.floor ?? ""); if (floor !== null) run(`tables/${t.id}/`, { label, floor }, "PATCH"); };
  const load = () => Promise.all([api(`${base}tables/`).then(setTables), api(`${base}menu/`).then(setMenu)]).catch((e) => setProblem(e.message));
  useEffect(() => { load(); }, []);
  const run = (p: string, body?: object, method?: string) => api(base + p, body, method).then(() => { setProblem(""); return load(); }).catch((e) => setProblem(e.message));
  const add = (path: string) => (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = e.currentTarget; run(path, Object.fromEntries(new FormData(f))).then(() => f.reset()); };
  const showQr = async (t: any) => { const url = `${location.origin}/q/${t.qr_token}`; setQr({ label: t.label, url, src: await QRCode.toDataURL(url, { width: 480, margin: 1 }) }); };
  return <>
    {problem && <p className="error">{problem}</p>}
    {qr && <section className="panel qrcard">
      <div className="receipt"><h2>Table {qr.label}</h2><img src={qr.src} alt={`QR code for table ${qr.label}`} /><p>Scan to view the menu and order</p></div>
      <div><p className="muted">{qr.url}</p>{location.hostname === "localhost" && <p className="error">This QR points to localhost, so phones cannot open it. Open this app by your network or domain address before printing.</p>}
        <button onClick={() => print()}><Printer size={16} /> Print</button> <button className="plain" onClick={() => setQr(null)}>Close</button></div>
    </section>}
    <BulkAdd api={api} outlet={outlet} menu={menu} done={load} />
    <div>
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
    </div>
  </>;
}
