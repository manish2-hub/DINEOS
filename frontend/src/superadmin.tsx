import { FormEvent, useCallback, useEffect, useState } from "react";
import type { Api } from "./manage";
import { money } from "./charts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const PILL: Record<string, string> = { pro: "bg-accent text-primary", growth: "bg-amber-100 text-pending", starter: "bg-stone-100 text-muted-foreground" };
const date = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const soon = (d?: string | null) => !!d && Date.parse(d) - Date.now() <= 7 * 864e5;
const label = (k: string) => k.replace(/_/g, " ");
const fields = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
const select = "min-h-11 w-full rounded-lg border border-border bg-card px-3";

export default function SuperAdmin({ api, page }: { api: Api; page: string }) {
  const [tenants, setTenants] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [tab, setTab] = useState("All");
  const [query, setQuery] = useState("");
  const [sheet, setSheet] = useState<{ kind: "add" | "edit" | "audit" | "plan"; row?: any } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => Promise.all([api("platform/tenants/").then(setTenants), api("platform/plans/").then(setPlans), api("platform/stats/").then(setStats), api("platform/audit/").then(setLogs)])
    .catch((e) => setError(e.message)), [api]);
  useEffect(() => { load(); }, [load, page]);
  const send = (path: string, body: object, method?: string) => api(path, body, method).then(() => { setError(""); setSheet(null); return load(); }).catch((e) => setError(e.message));

  const plan = (code: string) => plans.find((p) => p.code === code);
  const expiring = (t: any) => t.outlets.some((o: any) => soon(o.ends_at));
  const tabs: Record<string, (t: any) => boolean> = { All: () => true, "Pending approval": (t) => t.status === "PENDING", Suspended: (t) => t.status === "SUSPENDED", Expiring: expiring };
  const rows = tenants.filter((t) => tabs[tab](t) && t.name.toLowerCase().includes(query.toLowerCase()));
  const nameOf = (id: number) => tenants.find((t) => t.id === id)?.name ?? (id ? `#${id}` : "Platform");

  function exportCsv() {
    const cell = (v: unknown) => `"${String(v ?? "").replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const lines = [["Restaurant", "Status", "Outlet", "Plan", "Tables", "Renewal"], ...rows.flatMap((t) => t.outlets.map((o: any) => [t.name, t.status, o.name, o.plan, o.tables, o.ends_at?.slice(0, 10)]))];
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([lines.map((l) => l.map(cell).join(",")).join("\n")], { type: "text/csv" })), download: "tenants.csv" });
    a.click(); URL.revokeObjectURL(a.href);
  }
  const entitlements = (code?: string) => Object.entries(plan(code ?? "")?.features ?? {}).filter(([, v]) => v !== false).slice(0, 3)
    .map(([k, v]) => <span key={k} className="block">{label(k)}{v === true ? "" : `: ${v ?? "unlimited"}`}</span>);

  const directory = (
    <Card className="p-0!">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4">
        <b className="text-lg">Tenant directory</b>
        <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => setSheet({ kind: "add" })}>+ Add tenant</Button><Button size="sm" variant="outline" onClick={exportCsv}>Export CSV</Button></div>
        <Input aria-label="Search restaurants" placeholder="Search restaurants" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="flex gap-1 overflow-x-auto border-b border-border px-4">{Object.keys(tabs).map((t) => <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}
        className={cn("m-0 w-auto shrink-0 rounded-none border-b-2 bg-transparent px-3 py-2 text-sm font-semibold", t === tab ? "border-primary text-primary" : "border-transparent text-muted-foreground")}>{t} ({tenants.filter(tabs[t]).length})</button>)}</div>
      <div className="hidden grid-cols-[2fr_1fr_1fr_1.3fr_2fr_1fr_1.2fr] gap-3 bg-background px-4 py-2 text-xs font-semibold text-muted-foreground xl:grid">
        {["Restaurant", "Plan", "Outlets / tables", "Renewal", "Entitlements", "Status", "Actions"].map((h) => <span key={h}>{h}</span>)}</div>
      {!rows.length && <p className="px-4 text-muted-foreground">No restaurants here.</p>}
      {rows.map((t) => {
        const first = t.outlets[0]; const next = t.outlets.map((o: any) => o.ends_at).filter(Boolean).sort()[0]; const on = t.status === "ACTIVE";
        return <div key={t.id} className="grid gap-2 border-t border-border p-4 text-sm sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1.3fr_2fr_1fr_1.2fr] xl:items-center xl:gap-3">
          <b>{t.name}</b>
          <span>{first?.plan ? <span className={cn("rounded-md px-2 py-1 text-xs font-bold uppercase", PILL[first.plan] ?? "bg-accent")}>{first.plan}</span> : <span className="text-muted-foreground">No plan</span>}</span>
          <span>{t.outlets.length} outlet{t.outlets.length !== 1 && "s"}<span className="block text-muted-foreground">{t.outlets.reduce((s: number, o: any) => s + (o.tables ?? 0), 0)} tables</span></span>
          <span className={soon(next) ? "font-semibold text-pending" : ""}>{next ? <>{date(next)}{soon(next) && " (expiring)"}</> : "—"}</span>
          <span className="text-xs">{entitlements(first?.plan)}</span>
          <span className="flex items-center gap-2"><button role="switch" aria-checked={on} aria-label={`${t.name} active`} className={cn("m-0 h-6 w-11 shrink-0 rounded-full p-0.5", on ? "bg-paid" : "bg-stone-300")}
            onClick={() => confirm(`${on ? "Suspend" : t.status === "PENDING" ? "Approve" : "Reactivate"} ${t.name}?`) && send(`platform/tenants/${t.id}/`, { status: on ? "SUSPENDED" : "ACTIVE" }, "PATCH")}>
            <span className={cn("block size-5 rounded-full bg-white", on && "translate-x-5")} /></button>{on ? "Active" : t.status === "PENDING" ? "Pending" : "Suspended"}</span>
          <span className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setSheet({ kind: "audit", row: t })}>Audit</Button><Button size="sm" variant="outline" onClick={() => setSheet({ kind: "edit", row: t })}>Edit</Button></span>
        </div>;
      })}
    </Card>
  );

  const logList = (list: any[]) => <>{!list.length && <p className="m-0 text-muted-foreground">No activity recorded.</p>}{list.map((l, i) => <div key={i} className="border-b border-border py-2 text-sm">
    <p className="m-0 flex flex-wrap justify-between gap-2"><b>{l.action}</b><span className="text-muted-foreground">{new Date(l.at).toLocaleString("en-IN")}</span></p>
    <p className="m-0 break-words text-muted-foreground">{nameOf(l.tenant)} · {Object.entries(l.detail ?? {}).map(([k, v]) => `${label(k)}: ${v}`).join(", ")}</p></div>)}</>;

  return (
    <div className="flex flex-col gap-4 tabular-nums">
      {error && <p role="alert" className="m-0 rounded-lg bg-red-50 p-3 text-void">{error}</p>}
      {(page === "Dashboard" || page === "Revenue") && stats && <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[
        ["Monthly recurring revenue", money(stats.mrr), `${stats.subscriptions} active subscriptions`],
        ["Active tenants", `${stats.active_tenants} / ${stats.tenants}`, `${stats.outlets} outlets`],
        ["Expiring soon (7 days)", stats.expiring_in_7_days, "subscriptions"],
        ["Pending approval", tenants.filter((t) => t.status === "PENDING").length, "new registrations"],
      ].map(([k, v, hint]) => <Card key={k}><p className="m-0 text-sm font-medium">{k}</p><p className="my-1 text-2xl font-bold sm:text-3xl">{v}</p><p className="m-0 text-xs text-muted-foreground">{hint}</p></Card>)}</div>}
      {(page === "Dashboard" || page === "Restaurants") && directory}
      {page === "Plans" && <div className="grid gap-4 md:grid-cols-3">{plans.map((p) => <Card key={p.id}>
        <span className={cn("rounded-md px-2 py-1 text-xs font-bold uppercase", PILL[p.code] ?? "bg-accent")}>{p.code}</span>
        <p className="mb-0 mt-3 text-3xl font-bold">{money(p.monthly_price)}<small className="text-sm font-normal text-muted-foreground"> / month</small></p>
        <p className="m-0 text-muted-foreground">{money(p.yearly_price)} / year</p>
        <ul className="my-3 list-none p-0 text-sm">{Object.entries(p.features ?? {}).map(([k, v]) => <li key={k} className="flex justify-between border-b border-border py-1"><span>{label(k)}</span><b>{v === true ? "Yes" : v === false ? "No" : String(v ?? "Unlimited")}</b></li>)}</ul>
        <Button className="w-full" variant="outline" onClick={() => setSheet({ kind: "plan", row: p })}>Edit plan</Button></Card>)}</div>}
      {page === "Revenue" && <Card><b>Monthly revenue by outlet</b>{tenants.flatMap((t) => t.outlets.filter((o: any) => o.plan && plan(o.plan)).map((o: any) =>
        <p key={o.id} className="m-0 flex justify-between gap-3 border-b border-border py-2"><span>{t.name}, {o.name} <small className="text-muted-foreground">{o.plan} · {o.cycle}</small></span>
          <b>{money(o.cycle === "yearly" ? plan(o.plan).yearly_price / 12 : plan(o.plan).monthly_price)}</b></p>))}</Card>}
      {page === "Audit logs" && <Card>{logList(logs)}</Card>}

      {sheet?.kind === "add" && <Sheet title="Add tenant" close={() => setSheet(null)}>
        {error && <p className="m-0 text-void">{error}</p>}
        <form className="m-0 flex flex-col gap-2" onSubmit={(e) => send("platform/tenants/", fields(e))}>
          <Input name="name" placeholder="Restaurant name" required />
          <Input name="slug" placeholder="Short code, e.g. royal-bistro" pattern="[a-zA-Z0-9_\-]+" required />
          <Input name="outlet" placeholder="First outlet name" required />
          <Input name="owner_email" type="email" placeholder="Owner email" required />
          <Input name="password" type="password" minLength={8} autoComplete="new-password" placeholder="Temporary password" required />
          <Button>Create tenant</Button></form></Sheet>}
      {sheet?.kind === "edit" && <Sheet title={`Plans for ${sheet.row.name}`} close={() => setSheet(null)}>
        {error && <p className="m-0 text-void">{error}</p>}
        {sheet.row.outlets.map((o: any) => <form key={o.id} className="m-0 flex flex-col gap-2 border-b border-border pb-3" onSubmit={(e) => { const body = fields(e); if (confirm(`Start a new ${body.cycle} ${body.plan} subscription for ${o.name} from today?`)) send(`platform/outlets/${o.id}/subscription/`, body); }}>
          <b>{o.name}</b>
          <select name="plan" aria-label="Plan" className={select} defaultValue={o.plan ?? plans[0]?.code}>{plans.map((p) => <option key={p.id}>{p.code}</option>)}</select>
          <select name="cycle" aria-label="Billing cycle" className={select} defaultValue={o.cycle ?? "monthly"}><option value="monthly">monthly</option><option value="yearly">yearly</option></select>
          <Button>Set subscription</Button></form>)}</Sheet>}
      {sheet?.kind === "audit" && <Sheet title={`Activity: ${sheet.row.name}`} close={() => setSheet(null)}>{logList(logs.filter((l) => l.tenant === sheet.row.id))}</Sheet>}
      {sheet?.kind === "plan" && <Sheet title={`Edit ${sheet.row.code} plan`} close={() => setSheet(null)}>
        {error && <p className="m-0 text-void">{error}</p>}
        <form className="m-0 flex flex-col gap-2" onSubmit={(e) => { const body = fields(e); const features = Object.fromEntries(Object.entries(sheet.row.features ?? {}).map(([k, v]) => [k, typeof v === "boolean" ? body[`f:${k}`] === "on" : body[`f:${k}`] === "" ? null : Number(body[`f:${k}`])]));
          send(`platform/plans/${sheet.row.id}/`, { monthly_price: body.monthly_price, yearly_price: body.yearly_price, features }, "PATCH"); }}>
          <label className="text-sm">Monthly price (₹)<Input name="monthly_price" type="number" min="0" step="0.01" defaultValue={sheet.row.monthly_price} required /></label>
          <label className="text-sm">Yearly price (₹)<Input name="yearly_price" type="number" min="0" step="0.01" defaultValue={sheet.row.yearly_price} required /></label>
          {Object.entries(sheet.row.features ?? {}).map(([k, v]) => typeof v === "boolean"
            ? <label key={k} className="flex items-center gap-2"><input type="checkbox" name={`f:${k}`} defaultChecked={v} className="m-0 size-5 w-5" />{label(k)}</label>
            : <label key={k} className="text-sm">{label(k)} (empty = unlimited)<Input name={`f:${k}`} type="number" min="0" defaultValue={(v as number) ?? ""} /></label>)}
          <Button>Save plan</Button></form></Sheet>}
    </div>
  );
}
