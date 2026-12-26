import { useCallback, useEffect, useState } from "react";
import type { Api } from "./manage";
import { money } from "./charts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import QRCode from "qrcode";
import Receipt from "./receipt";
import BillExtras from "./billextras";
import { useLive } from "@/lib/live";
import { cn } from "@/lib/utils";

const Row = ({ k, v, big }: { k: string; v: number | string; big?: boolean }) => <p className={cn("m-0 flex justify-between py-0.5", big && "mt-1 border-t border-border pt-2 text-2xl font-bold")}><span>{k}</span><span className="tabular-nums">{money(v)}</span></p>;
const Lines = ({ lines }: { lines: any[] }) => <div className="my-2 border-y border-dashed border-border py-1">{lines.map((l, i) => <p key={i} className="m-0 flex justify-between gap-3"><span>{l.qty} × {l.name}</span><span className="tabular-nums">{money(l.amount)}</span></p>)}</div>;
const Totals = ({ b }: { b: any }) => <><Row k="Subtotal" v={b.subtotal} />{Number(b.discount) > 0 && <Row k="Discount" v={-b.discount} />}{Number(b.cgst) > 0 && <><Row k="CGST" v={b.cgst} /><Row k="SGST" v={b.sgst} /></>}<Row k="Total" v={b.total} /></>;

export default function Counter({ api, outlet, role }: { api: Api; outlet: number; role: string }) {
  const base = `outlets/${outlet}/`;
  const manage = role === "OWNER" || role === "MANAGER";
  const [tables, setTables] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[] | null>(null);
  const [table, setTable] = useState<any>(null);
  const [bill, setBill] = useState<any>(null);
  const [receipt, setReceipt] = useState<any>(null);
  const [amount, setAmount] = useState("");
  const [parts, setParts] = useState("2");
  const [items, setItems] = useState<{ list: any[]; picked: number[] } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [upi, setUpi] = useState("");
  const [qr, setQr] = useState("");
  const [notes, setNotes] = useState<any[]>([]);
  const [note, setNote] = useState<any>(null);
  useEffect(() => { api(`${base}branding/`).then((d) => setUpi(d.upi_id)).catch(() => {}); }, [api, base]);
  useEffect(() => { api(`${base}credit-notes/`).then(setNotes).catch(() => {}); }, [api, base, bill, payments]);
  useEffect(() => {
    setQr("");
    if (upi && bill && Number(amount) > 0) QRCode.toDataURL(`upi://pay?pa=${encodeURIComponent(upi)}&am=${Number(amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Table ${table?.label}`)}`, { width: 240, margin: 1 }).then(setQr);
  }, [upi, bill, amount]);
  const fail = (e: Error) => setMessage(e.message);
  const refresh = useCallback(() => { api(`${base}tables/`).then(setTables).catch(fail); api(`${base}invoices/`).then(setInvoices).catch(fail); }, [api, base]);
  useEffect(() => { refresh(); const t = setInterval(refresh, 10000); return () => clearInterval(t); }, [refresh]);

  useLive(() => { refresh(); if (table && !busy) api(`${base}tables/${table.id}/bill/`).then(setBill).catch(() => {}); });

  const show = (b: any) => { setBill(b); setAmount(Number(b.due) > 0 ? Number(b.due).toFixed(2) : ""); };
  const open = (t: any) => { setTable(t); setBill(null); setReceipt(null); setItems(null); setMessage("");
    api(`${base}tables/${t.id}/bill/`).then(show).catch(() => setMessage(`No open bill for table ${t.label}.`)); };
  async function run(job: () => Promise<any>) {
    setBusy(true); setMessage("");
    try { show(await job()); refresh(); } catch (e) { fail(e as Error); } finally { setBusy(false); }
  }
  const pay = (method: string) => {
    const value = Number(amount);
    if (!(value > 0) || value > Number(bill.due)) return setMessage("Enter an amount up to the balance due.");
    if (confirm(`Record ${money(value)} received by ${method}?`))
      run(() => api(`${base}tables/${table.id}/bill/`, { session: bill.session, method, amount: value.toFixed(2), idem_key: `${bill.session}-${bill.paid}` }));
  };
  const discount = () => {
    const value = prompt("Discount amount in ₹"); if (!value) return;
    const reason = prompt("Reason for discount"); if (reason) run(() => api(`${base}tables/${table.id}/discount/`, { amount: value, reason }));
  };
  const share = (body: object) => api(`${base}tables/${table.id}/split/`, body).then((r) => { setItems(null); setAmount(r.shares[0]); setMessage("Shares: " + r.shares.map((v: string) => money(v)).join(", ") + ". The first is filled in below."); }).catch(fail);
  const loadPayments = () => api(`${base}payments/`).then(setPayments).catch(fail);
  const refund = (p: any) => {
    const value = prompt("Refund amount in ₹", String(Number(p.amount) - Number(p.refunded))); if (!value) return;
    const reason = prompt("Reason for refund");
    if (reason) api(`${base}payments/${p.id}/refund/`, { amount: value, reason, idem_key: `${p.id}-${p.refunded}` }).then(() => { loadPayments(); if (table) open(table); }).catch(fail);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">{tables.map((t) => <Button key={t.id} variant={table?.id === t.id ? "default" : "outline"} className={cn("min-h-14 min-w-24 flex-col gap-0", t.bill_requested && table?.id !== t.id && "border-pending text-pending")} onClick={() => open(t)}>
        Table {t.label}{t.bill_requested && <small>Bill asked</small>}</Button>)}</div>
      {message && <p role="status" className="m-0 rounded-lg bg-accent p-3">{message}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          {!bill ? <p className="m-0 text-muted-foreground">Select a table to see its bill. QR and waiter orders are merged.</p> : <>
            <p className="m-0 text-xl font-bold">Table {table.label}</p>
            <Lines lines={bill.lines} />
            {!bill.lines.length && <p className="text-muted-foreground">No approved orders yet.</p>}
            <Totals b={bill} />{Number(bill.round_off) !== 0 && <Row k="Round off" v={bill.round_off} />}<Row k="Paid" v={bill.paid} /><Row k="Due" v={bill.due} big />
            {Number(bill.due) > 0 && <div className="mt-3 flex flex-col gap-3">
              <label className="text-sm font-medium">Amount to collect (₹)<Input type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
              <div className="grid grid-cols-3 gap-2">{["UPI", "CASH", "CARD"].map((m) => <Button key={m} className="bg-paid min-h-12" disabled={busy} onClick={() => pay(m)}>{m}</Button>)}</div>
              <div className="flex flex-wrap items-center gap-2">
                <Input aria-label="Number of people" type="number" min="2" max="20" className="w-20" value={parts} onChange={(e) => setParts(e.target.value)} />
                <Button variant="outline" onClick={() => share({ parts: Number(parts) })}>Split equally</Button>
                <Button variant="outline" onClick={() => api(`${base}tables/${table.id}/split/`).then((list) => setItems({ list, picked: [] })).catch(fail)}>Split by items</Button>
                {manage && <Button variant="outline" onClick={discount}>Discount</Button>}
              </div>
              <BillExtras key={bill.session} api={api} path={`${base}tables/${table.id}/`} paid={(b) => { show(b); refresh(); }} />
            </div>}
          </>}
        </Card>
        <Card>
          <p className="m-0 mb-2 font-bold">Recent invoices</p>
          {!invoices.length && <p className="m-0 text-muted-foreground">Invoices appear after a bill is fully paid.</p>}
          {invoices.slice(0, 8).map((i) => <Button key={i.id} variant="outline" className="mb-2 w-full justify-between" onClick={() => api(`${base}invoices/${i.id}/`).then(setReceipt).catch(fail)}><span>{i.number}</span><span>{money(i.total)}</span></Button>)}
          {qr && <details className="mt-3"><summary className="cursor-pointer font-semibold text-primary">Show UPI QR for {money(amount)}</summary>
            <img src={qr} alt="UPI payment QR" className="mx-auto" /><p className="m-0 text-center text-sm text-muted-foreground">Check the money arrived in your UPI app, then record it as UPI.</p></details>}
          {!!notes.length && <div className="mt-4"><h3 className="m-0 text-base">Credit notes</h3>{notes.slice(0, 8).map((n) => <button key={n.id} className="flex w-full justify-between bg-transparent px-0 text-ink" onClick={() => { setReceipt(null); setNote(n); }}><span>{n.number}</span><b>{money(n.total)}</b></button>)}</div>}
          {note && !receipt && <><div className="receipt rounded-lg border border-border bg-card p-4"><p className="m-0 text-center text-lg font-bold">{note.outlet}</p>{note.gstin && <p className="m-0 text-center">GSTIN {note.gstin}</p>}
            <p>Credit note {note.number}<br />Against invoice {note.invoice_number}<br />{new Date(note.created_at).toLocaleString("en-IN")}<br />Reason: {note.reason}</p>
            <p className="m-0">Taxable {money(note.taxable)}<br />CGST {money(note.cgst)}<br />SGST {money(note.sgst)}<br /><b>Total {money(note.total)}</b></p></div>
            <Button className="mt-2 w-full" onClick={() => print()}>Print credit note</Button></>}
          {receipt && <Receipt r={receipt} />}
        </Card>
      </div>
      <Card>
        <Button variant="outline" onClick={loadPayments}>Show recent payments</Button>
        {payments?.slice(0, 15).map((p) => <div key={p.id} className="flex items-center justify-between gap-2 border-t border-border py-2 first-of-type:mt-3"><span>Table {p.table} · {p.method} · {money(p.amount)}{Number(p.refunded) > 0 && ` (refunded ${money(p.refunded)})`}</span>
          {manage && Number(p.refunded) < Number(p.amount) && <Button size="sm" variant="outline" className="text-void" onClick={() => refund(p)}>Refund</Button>}</div>)}
      </Card>
      {items && <Sheet title="Split by items" close={() => setItems(null)}>
        {items.list.map((l) => <label key={l.id} className="flex items-center gap-3"><input type="checkbox" className="m-0 size-5 w-5" checked={items.picked.includes(l.id)} onChange={(e) => setItems({ ...items, picked: e.target.checked ? [...items.picked, l.id] : items.picked.filter((x) => x !== l.id) })} /><span className="flex-1">{l.qty} × {l.name}</span><b>{money(l.amount)}</b></label>)}
        <Button disabled={!items.picked.length} onClick={() => share({ lines: items.picked })}>Calculate share</Button>
      </Sheet>}
    </div>
  );
}
