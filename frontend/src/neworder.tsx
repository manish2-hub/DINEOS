import { useEffect, useState } from "react";
import type { Api } from "./manage";
import { money } from "./charts";

export default function NewOrder({ api, outlet }: { api: Api; outlet: number }) {
  const base = `outlets/${outlet}/`;
  const [show, setShow] = useState(false);
  const [tables, setTables] = useState<any[]>([]);
  const [menu, setMenu] = useState<any[]>([]);
  const [table, setTable] = useState("");
  const [cart, setCart] = useState<Record<number, number>>({});
  const [picks, setPicks] = useState<Record<number, number[]>>({});
  const [key, setKey] = useState(() => `w${Date.now()}`);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (show) Promise.all([api(`${base}tables/`).then(setTables), api(`${base}menu/`).then(setMenu)]).catch((e) => setNote(e.message)); }, [show]);
  const change = (id: number, by: number) => { setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(50, (c[id] ?? 0) + by)) })); setKey(`w${Date.now()}`); };
  const items = Object.entries(cart).filter(([, q]) => q > 0).map(([id, qty]) => ({ id: Number(id), qty, options: picks[Number(id)] ?? [] }));
  async function send() {
    setBusy(true);
    try { await api(`${base}tables/${table}/order/`, { items, idem_key: key }); setCart({}); setPicks({}); setKey(`w${Date.now()}`); setNote("Order sent to the kitchen."); }
    catch (e) { setNote((e as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="panel">
    <button onClick={() => setShow(!show)}>{show ? "Close" : "+ New order"}</button>{note && <p className="note">{note}</p>}
    {show && <>
      <p><select aria-label="Table" value={table} onChange={(e) => { setTable(e.target.value); setKey(`w${Date.now()}`); }}><option value="">Choose table</option>{tables.map((t) => <option key={t.id} value={t.id}>Table {t.label}</option>)}</select></p>
      {menu.filter((m) => m.available).map((m) => <div className="line" key={m.id}>
        <div className="row"><span>{m.name} <span className="muted">{money(m.price)}</span></span><span className="tools"><button className="link" aria-label={`Remove ${m.name}`} onClick={() => change(m.id, -1)}>−</button><b>{cart[m.id] ?? 0}</b><button className="link" aria-label={`Add ${m.name}`} onClick={() => change(m.id, 1)}>+</button></span></div>
        {cart[m.id] > 0 && m.options.map((o: any) => <label key={o.id}><input type="checkbox" checked={picks[m.id]?.includes(o.id) ?? false} onChange={(e) => {
          const others = (picks[m.id] ?? []).filter((x) => x !== o.id && !(o.kind === "VARIANT" && m.options.some((v: any) => v.id === x && v.kind === "VARIANT")));
          setPicks({ ...picks, [m.id]: e.target.checked ? [...others, o.id] : others }); setKey(`w${Date.now()}`); }} /> {o.name} </label>)}
      </div>)}
      <button disabled={!table || !items.length || busy} onClick={send}>Send to kitchen</button>
    </>}
  </section>;
}
