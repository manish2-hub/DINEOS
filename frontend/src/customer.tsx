import { useEffect, useState } from "react";
import { Search, Plus, Minus, ShoppingBag, ReceiptText, X } from "lucide-react";
import "./customer.css";
import { DishImage } from "@/components/DishImage";

type Item = { id: number; category: string; name: string; price: number | string; image?: string | null; options?: { id: number; kind: string; name: string; price: number }[] };
type Menu = { restaurant: string; banner?: string | null; outlet: string; table: string; menu: Item[] };
// crypto.randomUUID is unavailable over plain http on a phone
const newKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const rupees = (n: number | string) => `₹${Number(n).toFixed(2)}`;
const STATUS: Record<string, string> = { PENDING_APPROVAL: "Waiting for waiter", NEW: "Sent to kitchen", PREPARING: "Being prepared", READY: "Ready to serve", SERVED: "Served", CANCELLED: "Cancelled" };

export default function Customer({ token }: { token: string }) {
  const url = `/api/v1/public/${token}/`;
  const store = `dineos-session-${token}`;
  const [data, setData] = useState<Menu | null>(null);
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<Record<number, number>>({});
  const [picks, setPicks] = useState<Record<number, number[]>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [idem, setIdem] = useState(newKey);
  const [view, setView] = useState<"" | "cart" | "orders">("");
  const [status, setStatus] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setError("");
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(res.status === 404 ? "This QR code is not valid." : "Menu could not be loaded.");
      setData(await res.json());
    } catch (e) { setError((e as Error).message); }
  }
  async function track() {
    const key = localStorage.getItem(store);
    if (!key) return setStatus(null);
    const res = await fetch(`${url}status/`, { headers: { "X-Session-Key": key } }).catch(() => null);
    if (res?.ok) setStatus(await res.json());
    else if (res?.status === 404) { localStorage.removeItem(store); setStatus(null); }
  }
  useEffect(() => { load(); track(); const t = setInterval(track, 10000); return () => clearInterval(t); }, [token]);

  function change(id: number, by: number) {
    setCart((c) => ({ ...c, [id]: Math.min(50, Math.max(0, (c[id] ?? 0) + by)) }));
    setIdem(newKey());
  }
  async function send(path: string, body: object) {
    setBusy(true); setError("");
    try {
      const res = await fetch(url + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (String(out.detail).includes("session is closed")) { localStorage.removeItem(store); throw new Error("Your earlier visit is closed. Tap Place order again to start a new one."); }
        throw new Error(out.detail ?? "Something went wrong. Please try again.");
      }
      return out;
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function order() {
    const items = Object.entries(cart).filter(([, q]) => q > 0).map(([id, qty]) => ({ id: Number(id), qty, note: notes[Number(id)] ?? "", options: picks[Number(id)] ?? [] }));
    const out = await send("", { items, idem_key: idem, session_key: localStorage.getItem(store) ?? "" });
    if (!out) return;
    if (out.session_key) localStorage.setItem(store, out.session_key);
    setCart({}); setPicks({}); setNotes({}); setIdem(newKey()); setView("orders"); track();
  }
  async function askBill() {
    if (await send("request-bill/", { session_key: localStorage.getItem(store) })) track();
  }

  if (!data) return <div className="c state"><p>{error || "Loading menu…"}</p>{error && <button className="cta" onClick={load}>Retry</button>}</div>;

  const categories = ["All", ...new Set(data.menu.map((i) => i.category))];
  const shown = data.menu.filter((i) => (category === "All" || i.category === category) && i.name.toLowerCase().includes(query.toLowerCase()));
  const chosen = data.menu.filter((i) => cart[i.id] > 0);
  const count = chosen.reduce((s, i) => s + cart[i.id], 0);
  const unit = (i: Item) => Number(i.price) + (i.options ?? []).filter((o) => picks[i.id]?.includes(o.id)).reduce((s, o) => s + Number(o.price), 0);
  const total = chosen.reduce((s, i) => s + unit(i) * cart[i.id], 0);
  function pick(i: Item, id: number, kind: string, on: boolean) {
    const variants = (i.options ?? []).filter((o) => o.kind === "VARIANT").map((o) => o.id);
    const rest = (picks[i.id] ?? []).filter((x) => x !== id && (kind !== "VARIANT" || !variants.includes(x)));
    setPicks({ ...picks, [i.id]: on ? [...rest, id] : rest }); setIdem(newKey());
  }
  // Display only: the server decides whether an order needs approval.
  const latest = status?.orders.reduce((a: any, o: any) => (!a || o.id > a.id ? o : a), null);
  const approved = status?.orders.some((o: any) => !["PENDING_APPROVAL", "CANCELLED"].includes(o.status));
  const banner = latest?.status === "PENDING_APPROVAL" ? ["wait", "Waiting for a waiter to confirm", "Your order reaches the kitchen once it is approved."]
    : latest?.status === "NEW" ? ["ok", "Sent to the kitchen", "You can keep adding dishes."] : null;
  const stepper = (i: Item) => cart[i.id]
    ? <div className="step"><button aria-label={`Remove one ${i.name}`} onClick={() => change(i.id, -1)}><Minus size={16} /></button><span>{cart[i.id]}</span><button aria-label={`Add one ${i.name}`} onClick={() => change(i.id, 1)}><Plus size={16} /></button></div>
    : <button className="add" onClick={() => change(i.id, 1)}><Plus size={16} /> Add</button>;

  return <div className="c">
    <header style={data.banner ? { backgroundImage: `linear-gradient(rgb(24 22 21 / .45), rgb(24 22 21 / .92)), url(${data.banner})` } : undefined}>
      <div className="top"><span className="table">Table {data.table}</span>
        {status && <button onClick={() => setView("orders")}><ReceiptText size={16} /> My order</button>}</div>
      <h1>{data.restaurant}</h1>
      {/* a branch name such as "1" or one equal to the restaurant name adds nothing */}
      {data.outlet !== data.restaurant && !/^\d+$/.test(data.outlet) && <p>{data.outlet}</p>}
      <label><Search size={18} /><input placeholder="Search dishes" aria-label="Search dishes" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
    </header>
    <nav>{categories.map((c) => <button key={c} className={c === category ? "on" : ""} aria-pressed={c === category} onClick={() => setCategory(c)}>{c}</button>)}</nav>
    <main>
      {!shown.length && <p className="state">No dishes found.</p>}
      {categories.slice(1).filter((c) => shown.some((i) => i.category === c)).map((c) => <section key={c}>
        <h2>{c}</h2>
        <div className="list">{shown.filter((i) => i.category === c).map((i) => <article key={i.id}>
          <div className="info"><h3>{i.name}</h3><b>{rupees(i.price)}</b>{!!i.options?.length && <small>Customisable</small>}</div>
          <div className="media"><DishImage id={i.id} name={i.name} category={i.category} src={i.image} className="art" />{stepper(i)}</div>
        </article>)}</div>
      </section>)}
    </main>
    {count > 0 && !view && <button className="bar" onClick={() => setView("cart")}><span><ShoppingBag size={18} /> {count} item{count > 1 && "s"}</span><span>View cart, {rupees(total)}</span></button>}
    {view && <div className="shade"><section role="dialog" aria-modal="true">
      <div className="head"><h2>{view === "cart" ? "Your cart" : "My order"}</h2><button aria-label="Close" onClick={() => setView("")}><X /></button></div>
      {view === "cart" ? <>
        {!chosen.length && <p>Your cart is empty.</p>}
        {chosen.map((i) => <div className="line" key={i.id}>
          <div className="buy"><span>{i.name}<br /><b>{rupees(unit(i) * cart[i.id])}</b></span>{stepper(i)}</div>
          {!!i.options?.length && <div className="opts">{i.options.map((o) => <label key={o.id}><input type={o.kind === "VARIANT" ? "radio" : "checkbox"} name={`v${i.id}`} checked={picks[i.id]?.includes(o.id) ?? false} onChange={(e) => pick(i, o.id, o.kind, e.target.checked)} />{o.name}{Number(o.price) > 0 && ` +${rupees(o.price)}`}</label>)}</div>}
          <input maxLength={200} placeholder="Add a note, e.g. less spicy" value={notes[i.id] ?? ""} onChange={(e) => { setNotes({ ...notes, [i.id]: e.target.value }); setIdem(newKey()); }} />
        </div>)}
        {count > 0 && !approved && <p className="hint">A waiter confirms your first order before it goes to the kitchen.</p>}
        {count > 0 && <button className="cta" disabled={busy} onClick={order}>{busy ? "Placing…" : `Place order, ${rupees(total)}`}</button>}
      </> : status ? <>
        {banner && <div className={`banner ${banner[0]}`} role="status"><b>{banner[1]}</b><span>{banner[2]}</span></div>}
        {status.orders.map((o: any) => <div className="line" key={o.id}>
          <div className="buy"><b>Order #{o.id}</b><em className={o.status}>{STATUS[o.status] ?? o.status}</em></div>
          {o.lines.map((l: any, n: number) => <div key={n}>{l.qty} × {l.name}</div>)}
        </div>)}
        {[["Subtotal", status.subtotal], ["CGST", status.cgst], ["SGST", status.sgst], ["Total", status.total], ["Due", status.due]].map(([k, v]) => <div className="buy sum" key={k}><span>{k}</span><span>{rupees(v)}</span></div>)}
        <button className="cta" disabled={busy || status.bill_requested} onClick={askBill}>{status.bill_requested ? "Bill requested" : "Request bill"}</button>
      </> : <p>No active order.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section></div>}
  </div>;
}
