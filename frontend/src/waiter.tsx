import { useCallback, useEffect, useState } from "react";
import type { Api } from "./manage";
import { useLive } from "@/lib/live";
import NewOrder from "./neworder";
import { DishImage } from "@/components/DishImage";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Line = { id: number; name: string; qty: number; note: string };
type Order = { id: number; status: string; source: string; table: string; waiter: number | null; lines: Line[]; created_at: string; escalated?: boolean };
type Pick = { id: number; qty: number; options: number[]; note: string };
type Sheet = { title: string; path: string; start: Pick[]; edit: boolean };

const STATUS: Record<string, string> = { PENDING_APPROVAL: "Needs approval", NEW: "Sent to kitchen", PREPARING: "Cooking", READY: "Ready to serve", SERVED: "Served" };

/** Order lines carry names, not menu ids: match "Name" or "Name (opt, opt)" back to the menu. */
function toPick(l: Line, menu: any[]): Pick | null {
  const exact = menu.find((m) => m.available && m.name === l.name);
  if (exact) return { id: exact.id, qty: l.qty, options: [], note: l.note };
  for (const m of menu) {
    if (!m.available || !l.name.startsWith(`${m.name} (`)) continue;
    const names = l.name.slice(m.name.length + 2, -1).split(", ");
    const options = names.map((n) => m.options.find((o: any) => o.name === n)?.id);
    if (options.every(Boolean)) return { id: m.id, qty: l.qty, options, note: l.note };
  }
  return null;
}

function OrderSheet({ api, menu, sheet, close, done }: { api: Api; menu: any[]; sheet: Sheet; close: () => void; done: () => void }) {
  const [picks, setPicks] = useState<Pick[]>(sheet.start);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(() => `w${Date.now()}`);
  const change = (next: Pick[]) => { setPicks(next); setKey(`w${Date.now()}`); };
  const update = (n: number, part: Partial<Pick>) => change(picks.map((p, i) => (i === n ? { ...p, ...part } : p)).filter((p) => p.qty > 0));
  const add = (id: number) => {
    const n = picks.findIndex((p) => p.id === id && !p.options.length && !p.note);
    n < 0 ? change([...picks, { id, qty: 1, options: [], note: "" }]) : update(n, { qty: Math.min(50, picks[n].qty + 1) });
  };
  async function save() {
    setBusy(true);
    try { await api(sheet.path, sheet.edit ? { items: picks } : { items: picks, idem_key: key }); done(); close(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center">
      <div role="dialog" aria-modal="true" aria-label={sheet.title} className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl bg-card sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-border p-4">
          <b className="text-lg">{sheet.title}</b><Button variant="outline" size="sm" onClick={close}>Close</Button>
        </div>
        <div className="overflow-y-auto p-4">
          {picks.map((p, n) => { const m = menu.find((x) => x.id === p.id); return (
            <div key={n} className="mb-3 rounded-lg border border-border p-3">
              <div className="flex items-center gap-3">
                <span className="flex-1 font-semibold">{m?.name}</span>
                <Button variant="outline" size="sm" aria-label={`Remove one ${m?.name}`} onClick={() => update(n, { qty: p.qty - 1 })}>−</Button>
                <b className="tabular-nums">{p.qty}</b>
                <Button variant="outline" size="sm" aria-label={`Add one ${m?.name}`} onClick={() => update(n, { qty: Math.min(50, p.qty + 1) })}>+</Button>
              </div>
              {m?.options.map((o: any) => <label key={o.id} className="mr-3 mt-2 inline-flex items-center gap-1 text-sm">
                <input type="checkbox" className="m-0 w-auto" checked={p.options.includes(o.id)} onChange={(e) => {
                  const rest = p.options.filter((x) => x !== o.id && !(o.kind === "VARIANT" && m.options.some((v: any) => v.id === x && v.kind === "VARIANT")));
                  update(n, { options: e.target.checked ? [...rest, o.id] : rest }); }} />{o.name}</label>)}
              <Input className="mt-2" maxLength={200} placeholder="Note, e.g. less spicy" value={p.note} onChange={(e) => update(n, { note: e.target.value })} />
            </div>); })}
          <Input placeholder="Search dishes to add" value={query} onChange={(e) => setQuery(e.target.value)} />
          {menu.filter((m) => m.available && m.name.toLowerCase().includes(query.toLowerCase())).map((m) => (
            <div key={m.id} className="flex items-center gap-3 border-b border-border py-2">
              <DishImage id={m.id} name={m.name} category={m.category} src={m.image ? `/media/${m.image}` : null} className="size-12 rounded-lg" />
              <span className="flex-1">{m.name}<span className="block text-sm text-muted-foreground">₹{Number(m.price).toFixed(2)}</span></span>
              <Button size="sm" onClick={() => add(m.id)}>Add</Button>
            </div>))}
        </div>
        <div className="border-t border-border p-4">
          {error && <p role="alert" className="mb-2 mt-0 text-void">{error}</p>}
          <Button className="w-full" disabled={busy || !picks.length} onClick={save}>{busy ? "Saving…" : sheet.edit ? "Save changes" : "Send to kitchen"}</Button>
        </div>
      </div>
    </div>
  );
}

export default function Waiter({ api, outlet, me: signedIn }: { api: Api; outlet: number; me?: number }) {
  // the server’s answer to a claim also names this waiter, in case the sign-in did not
  const [claimedAs, setClaimedAs] = useState<number>();
  const me = claimedAs ?? signedIn;
  const base = `outlets/${outlet}/`;
  const [tab, setTab] = useState<"requests" | "mine" | "all">("requests");
  const [orders, setOrders] = useState<Order[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [menu, setMenu] = useState<any[]>([]);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => Promise.all([api(`${base}orders/`).then(setOrders), api(`${base}tables/`).then(setTables), api(`${base}menu/`).then(setMenu)])
    .catch((e) => setError(e.message)), [api, base]);
  useLive(load);
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);
  const act = (o: Order, name: string) => api(`${base}orders/${o.id}/${name}/`, {}).then((r) => { if (name === "claim") setClaimedAs(r.waiter); setError(""); }).catch((e) => setError(e.message)).finally(load);

  const live = orders.filter((o) => o.status !== "CANCELLED");
  const pending = live.filter((o) => o.status === "PENDING_APPROVAL");
  const mine = [...new Set(live.filter((o) => o.waiter === me && o.status !== "PENDING_APPROVAL").map((o) => o.table))];

  function edit(o: Order) {
    const start = o.lines.map((l) => toPick(l, menu));
    if (start.some((p) => !p)) return setError("A dish on this order is no longer on the menu, so it cannot be edited. Cancel it and place a new order.");
    setSheet({ title: `Edit order #${o.id}, table ${o.table}`, path: `${base}orders/${o.id}/items/`, start: start as Pick[], edit: true });
  }

  const orderBlock = (o: Order) => (
    <div key={o.id} className="border-t border-border py-3">
      <p className="m-0 mb-1 flex justify-between text-sm"><span className="text-muted-foreground">Order #{o.id} · {o.source === "QR" ? "Customer QR" : "Waiter"}</span>
        <b className={o.status === "PENDING_APPROVAL" ? "text-pending" : o.status === "READY" ? "text-primary" : "text-paid"}>{STATUS[o.status] ?? o.status}</b></p>
      {o.lines.map((l) => <p key={l.id} className="m-0">{l.qty} × {l.name}{l.note && <em className="text-muted-foreground"> ({l.note})</em>}</p>)}
      <div className="mt-2 flex flex-wrap gap-2">
        {o.status === "PENDING_APPROVAL" && !o.waiter && <Button size="sm" onClick={() => act(o, "claim")}>Claim to edit or approve</Button>}
        {o.status === "PENDING_APPROVAL" && o.waiter === me && <><Button size="sm" onClick={() => act(o, "approve")}>Approve</Button><Button size="sm" variant="outline" onClick={() => edit(o)}>Edit order</Button></>}
        {o.status === "PENDING_APPROVAL" && o.waiter && o.waiter !== me && <span className="text-sm text-muted-foreground">Claimed by another waiter</span>}
        {o.status === "READY" && <Button size="sm" onClick={() => act(o, "advance")}>Mark served</Button>}
        {["PENDING_APPROVAL", "NEW"].includes(o.status) && <Button size="sm" variant="outline" className="text-void" onClick={() => confirm(`Cancel order #${o.id}?`) && act(o, "cancel")}>Cancel</Button>}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2">
        {([["requests", `Requests (${pending.length})`], ["mine", `My tables (${mine.length})`], ["all", "All orders"]] as const).map(([id, label]) =>
          <Button key={id} size="sm" variant={tab === id ? "default" : "outline"} className={cn("min-h-11 px-2")} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</Button>)}
      </div>
      {error && <p role="alert" className="m-0 text-void">{error}</p>}
      {!me && <p role="alert" className="m-0 text-pending">Log out and sign in again to see your own tables.</p>}
      {tab === "requests" && <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {!pending.length && <p className="text-muted-foreground">No new requests right now.</p>}
        {pending.map((o) => <Card key={o.id} className={o.escalated ? "border-2 border-pending" : ""}><p className="m-0 mb-2 text-xl font-bold">Table {o.table}{o.escalated && <span className="ml-2 text-sm text-pending">Waiting over 90s</span>}</p>{orderBlock(o)}</Card>)}
      </div>}
      {tab === "mine" && <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {!mine.length && <p className="text-muted-foreground">Tables appear here after you approve their order.</p>}
        {mine.map((label) => { const t = tables.find((x) => x.label === label); return (
          <Card key={label}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xl font-bold">Table {label}{t?.bill_requested && <span className="ml-2 rounded-full bg-accent px-2 py-1 text-xs text-primary">Bill requested</span>}</span>
              {t && <Button size="sm" onClick={() => setSheet({ title: `Add items, table ${label}`, path: `${base}tables/${t.id}/order/`, start: [], edit: false })}>+ Add items</Button>}
            </div>
            {live.filter((o) => o.table === label).map(orderBlock)}
          </Card>); })}
      </div>}
      {tab === "all" && <>
        <NewOrder key={outlet} api={api} outlet={outlet} />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {!live.length && <p className="text-muted-foreground">No open orders.</p>}
          {Object.keys(STATUS).flatMap((s) => live.filter((o) => o.status === s)).map((o) => <Card key={o.id}><p className="m-0 mb-2 text-xl font-bold">Table {o.table}</p>{orderBlock(o)}</Card>)}
        </div>
      </>}
      {sheet && <OrderSheet api={api} menu={menu} sheet={sheet} close={() => setSheet(null)} done={load} />}
    </div>
  );
}
