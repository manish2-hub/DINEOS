import { DishImage } from "@/components/DishImage";
import { uploadDishImage } from "@/lib/media";
import { FormEvent, ReactNode, useCallback, useEffect, useState } from "react";
import { IndianRupee, Store, BadgeCheck, Clock } from "lucide-react";
import { Kpi, Card, money } from "./charts";

export type Api = (path: string, body?: object, method?: string) => Promise<any>;
const fields = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };

function useApi(api: Api, path: string) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const fail = (e: Error) => setError(e.message);
  const load = useCallback(() => api(path).then(setData).catch(fail), [api, path]);
  useEffect(() => { load(); }, [load]);
  const save = (p: string, body: object, method?: string) => api(p, body, method).then(() => { setError(""); return load(); }).catch(fail);
  return { data, save, note: error ? <p className="error" role="alert">{error}</p> : !data && <p className="muted">Loading…</p> };
}

function Grid({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  return <div className="scroll"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>;
}

export function Platform({ api, page }: { api: Api; page: string }) {
  const stats = useApi(api, "platform/stats/");
  const tenants = useApi(api, "platform/tenants/");
  const plans = useApi(api, "platform/plans/");
  if (page === "Overview") {
    const d = stats.data, list: any[] = tenants.data ?? [];
    const count = (keys: string[]) => Object.entries(keys.reduce<Record<string, number>>((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {})).map(([name, value]) => ({ name, value }));
    return <>{stats.note}{d && <><div className="stats">
      <Kpi label="Monthly recurring revenue" value={money(d.mrr)} icon={IndianRupee} />
      <Kpi label="Active restaurants" value={`${d.active_tenants} / ${d.tenants}`} icon={Store} tone={1} />
      <Kpi label="Active subscriptions" value={d.subscriptions} icon={BadgeCheck} tone={4} />
      <Kpi label="Expiring in 7 days" value={d.expiring_in_7_days} icon={Clock} tone={2} /></div>
      <div className="wide">
        <Card title="Restaurants by status" type="bar" data={count(list.map((t) => t.status.toLowerCase()))} />
        <Card title="Outlets by plan" type="donut" data={count(list.flatMap((t) => t.outlets.map((o: any) => o.plan ?? "no plan")))} />
      </div></>}</>;
  }
  if (page === "Plans") return <section className="panel">{plans.note}<Grid head={["Plan", "Monthly", "Yearly"]} empty="No plans yet."
    rows={(plans.data ?? []).map((p: any) => [p.code, ...(["monthly_price", "yearly_price"] as const).map((k) => <button key={k} className="link" onClick={() => { const v = prompt(`New ${k.replace("_", " ")} for ${p.code}`, p[k]); if (v) plans.save(`platform/plans/${p.id}/`, { [k]: v }, "PATCH"); }}>{money(p[k])} · edit</button>)])} /></section>;
  return <section className="panel">{tenants.note}<Grid head={["Restaurant", "Status", "Outlets and plan", ""]} empty="No restaurants yet."
    rows={(tenants.data ?? []).map((t: any) => [t.name, <span className={`tag ${t.status}`}>{t.status.toLowerCase()}</span>,
      t.outlets.map((o: any) => <div key={o.id} className="inline">{o.name}
        <select aria-label={`Plan for ${o.name}`} value={o.plan ?? ""} onChange={(e) => confirm(`Start a 30-day ${e.target.value} plan for ${o.name}?`) && tenants.save(`platform/outlets/${o.id}/subscription/`, { plan: e.target.value, cycle: "monthly" })}>
          <option value="" disabled>No plan</option>{(plans.data ?? []).map((p: any) => <option key={p.id}>{p.code}</option>)}</select></div>),
      <button onClick={() => { const status = t.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE"; if (confirm(`Set ${t.name} to ${status.toLowerCase()}?`)) tenants.save(`platform/tenants/${t.id}/`, { status }, "PATCH"); }}>
        {t.status === "ACTIVE" ? "Suspend" : t.status === "PENDING" ? "Approve" : "Reactivate"}</button>])} /></section>;
}

export function Team({ api, outlet }: { api: Api; outlet: number }) {
  const base = `outlets/${outlet}/staff/`;
  const { data, save, note } = useApi(api, base);
  return <section className="panel">
    <form onSubmit={(e) => { const form = e.currentTarget; save(base, fields(e)).then(() => form.reset()); }}>
      <input name="email" type="email" placeholder="Email" required />
      <input name="password" type="password" minLength={8} placeholder="Temporary password" required />
      <select name="role" aria-label="Role">{["WAITER", "KITCHEN", "CASHIER", "MANAGER"].map((r) => <option key={r}>{r}</option>)}</select>
      <button>Add staff member</button></form>{note}
    <Grid head={["Email", "Role", "Access"]} empty="No staff yet." rows={(data ?? []).map((m: any) => [m.email, m.role.toLowerCase(),
      m.role === "OWNER" ? "Owner" : <button onClick={() => save(`${base}${m.id}/`, { is_active: !m.is_active }, "PATCH")}>{m.is_active ? "Deactivate" : "Activate"}</button>])} />
  </section>;
}

export function Reports({ api, outlet }: { api: Api; outlet: number }) {
  const [range, setRange] = useState("");
  const { data, note } = useApi(api, `outlets/${outlet}/reports/sales/${range}`);
  const rows: any[] = data ?? [];
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([["date,method,payments,total", ...rows.map((r) => [r.date, r.method, r.payments, r.total].join(","))].join("\n")], { type: "text/csv" }));
    a.download = "sales.csv"; a.click(); URL.revokeObjectURL(a.href);
  };
  const days = rows.reduce<Record<string, number>>((m, r) => ({ ...m, [r.date]: (m[r.date] ?? 0) + Number(r.total) }), {});
  return <><Card title="Net collections by day" type="bar" cash data={Object.keys(days).sort().map((k) => ({ name: k.slice(5), value: days[k] }))} /><section className="panel">
    <form onSubmit={(e) => setRange("?" + new URLSearchParams(fields(e)))}>
      <input name="from" type="date" aria-label="From" required /><input name="to" type="date" aria-label="To" required />
      <button>Show sales</button><button type="button" onClick={download} disabled={!rows.length}>Download CSV</button></form>{note}
    {data && <h2>Net collected {money(rows.reduce((s, r) => s + Number(r.total), 0))}</h2>}
    <Grid head={["Date", "Method", "Payments", "Amount"]} empty="No payments in this period." rows={rows.map((r) => [r.date, r.method, r.payments, money(r.total)])} />
  </section></>;
}

export function Inventory({ api, outlet }: { api: Api; outlet: number }) {
  const base = `outlets/${outlet}/stock/`;
  const { data, save, note } = useApi(api, base);
  return <section className="panel">
    <form onSubmit={(e) => { const form = e.currentTarget; save(base, fields(e)).then(() => form.reset()); }}>
      <input name="name" placeholder="Ingredient" required /><input name="unit" placeholder="Unit (kg, l)" required />
      <input name="reorder_level" type="number" step="0.001" placeholder="Reorder level" required /><button>Add ingredient</button></form>{note}
    <Grid head={["Ingredient", "In stock", "Reserved", ""]} empty="No ingredients yet." rows={(data ?? []).map((i: any) => [
      <>{i.name} {i.low && <span className="tag SUSPENDED">low</span>}</>, `${i.quantity} ${i.unit}`, i.reserved,
      <button onClick={() => { const qty = prompt(`Add or remove ${i.unit} of ${i.name} (use - to remove)`); if (qty) save(`${base}${i.id}/adjust/`, { qty }); }}>Adjust stock</button>])} />
  </section>;
}

export function Settings({ api, outlet }: { api: Api; outlet: number }) {
  const path = `outlets/${outlet}/settings/`;
  const { data, save, note } = useApi(api, path);
  return <section className="panel narrow">{note}{data && <>
    <p>Current plan: <strong>{data.plan ?? "none"}</strong></p>
    <form className="stack" onSubmit={(e) => save(path, fields(e), "PATCH")}>
      {[["name", "Outlet name"], ["address", "Address"], ["timezone", "Timezone"], ["gstin", "GSTIN"], ["gst_percent", "GST %"], ["phone", "Phone on bill"], ["round_off", "Round bill to whole rupee (true / false)"], ["upi_id", "UPI ID for bill QR"], ["alert_phone", "WhatsApp alert number (with 91, Pro plan)"]].map(([k, label]) =>
        <label key={k}>{label}<input name={k} defaultValue={data[k]} /></label>)}
      <button>Save settings</button></form>
    <form className="stack" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; api(`outlets/${outlet}/add-outlet/`, fields(e)).then(() => { form.reset(); alert("Outlet added. Sign in again to see it."); }).catch((x) => alert(x.message)); }}>
      <label>New outlet (Pro plan)<input name="name" required /></label><button>Add outlet</button></form></>}
    <PhotoManager api={api} outlet={outlet} />
  </section>;
}

/** Menu Photo Manager: uploads are stored on the server, so every device sees them. */
function PhotoManager({ api, outlet }: { api: Api; outlet: number }) {
  const base = `outlets/${outlet}/menu/`;
  const [menu, setMenu] = useState<any[]>([]);
  const [problem, setProblem] = useState("");
  const load = () => api(base).then(setMenu).catch((e) => setProblem(e.message));
  useEffect(() => { load(); }, [base]);
  return <><h2>Menu photos</h2>{problem && <p className="error">{problem}</p>}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{menu.map((i) => <label key={i.id} className="cursor-pointer text-center text-sm focus-within:outline-2">
      <DishImage id={i.id} name={i.name} category={i.category} src={i.image ? `/media/${i.image}` : null} className="aspect-square w-full rounded-lg" />
      {i.name}<small className="muted block">{i.image ? "Change photo" : "Upload photo"}</small>
      <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadDishImage(api, outlet, i.id, f).then(() => { setProblem(""); load(); }).catch((x) => setProblem(x.message)); }} />
    </label>)}</div></>;
}
