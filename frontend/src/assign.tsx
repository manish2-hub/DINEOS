import { useCallback, useEffect, useState } from "react";
import type { Api } from "./manage";
import { Card } from "@/components/ui/card";
import { useLive } from "@/lib/live";

export default function Assign({ api, outlet }: { api: Api; outlet: number }) {
  const base = `outlets/${outlet}/`;
  const [orders, setOrders] = useState<any[]>([]);
  const [waiters, setWaiters] = useState<any[]>([]);
  const [note, setNote] = useState("");
  const load = useCallback(() => Promise.all([api(`${base}orders/`).then(setOrders), api(`${base}waiters/`).then(setWaiters)]).catch((e) => setNote(e.message)), [api, base]);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  useLive(load);
  const pending = orders.filter((o) => o.status === "PENDING_APPROVAL");
  const assign = (order: number, member: string) => member && api(`${base}orders/${order}/assign/`, { member }).then(() => { setNote("Order assigned."); load(); }).catch((e) => setNote(e.message));
  return <Card>
    <h2 className="m-0 mb-3 text-base font-semibold">Assign waiting orders</h2>
    {note && <p role="status" className="m-0 mb-2 text-sm text-muted-foreground">{note}</p>}
    {!pending.length && <p className="m-0 text-muted-foreground">No orders are waiting for approval.</p>}
    {!!pending.length && !waiters.length && <p className="m-0 text-pending">Add a waiter under Team first.</p>}
    {pending.map((o) => <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3">
      <span><b>Table {o.table}</b> · order #{o.id}<span className="block text-sm text-muted-foreground">{o.lines.map((l: any) => `${l.qty} × ${l.name}`).join(", ")}</span></span>
      <select aria-label={`Waiter for order ${o.id}`} className="min-h-11 rounded-lg border border-border bg-card px-3" value={waiters.find((w) => w.user === o.waiter)?.id ?? ""} onChange={(e) => assign(o.id, e.target.value)}>
        <option value="">{o.waiter ? "Reassign (claimed)" : "Choose waiter"}</option>{waiters.map((w) => <option key={w.id} value={w.id}>{w.email}</option>)}</select>
    </div>)}
  </Card>;
}
