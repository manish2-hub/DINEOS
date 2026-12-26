import { useEffect, useState } from "react";
import { Card as Chart, money } from "./charts";
import { DishImage, Photo } from "@/components/DishImage";
import { Card } from "@/components/ui/card";
import { heroes } from "@/assets/mediaManifest";
import { PhotoButton, useServerImage } from "./photos";
import { useLive } from "@/lib/live";
import type { Api } from "./manage";
import { cn } from "@/lib/utils";

const age = (from: string, now: number) => Math.max(0, Math.floor((now - Date.parse(from)) / 1000));
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const overdue = (o: any, now: number) => o.status === "PENDING_APPROVAL" && (o.escalated || age(o.created_at, now) >= 90);

function tableState(t: any, orders: any[], now: number): [string, string] {
  const mine = orders.filter((o) => o.table === t.label && o.status !== "CANCELLED");
  const has = (s: string) => mine.some((o) => o.status === s);
  if (mine.some((o) => overdue(o, now))) return ["Approval overdue", "border-pending bg-pending text-white"];
  if (has("PENDING_APPROVAL")) return ["Needs approval", "border-pending text-pending"];
  if (t.bill_requested) return ["Bill requested", "border-primary bg-accent text-foreground"];
  if (has("READY")) return ["Food ready", "border-primary text-primary"];
  if (has("NEW") || has("PREPARING")) return ["In kitchen", "border-foreground"];
  if (mine.length) return ["Served", "border-border bg-accent"];
  return ["Free", "border-dashed border-border text-muted-foreground"];
}

export default function Dashboard({ api, outlet, name }: { api: Api; outlet: number; name?: string }) {
  const [data, setData] = useState<any>(null);
  const [floor, setFloor] = useState<{ tables: any[]; orders: any[] } | null>(null);
  const [error, setError] = useState("");
  const [liveError, setLiveError] = useState("");
  const [now, setNow] = useState(Date.now());
  const [range, setRange] = useState(() => { const day = (n: number) => new Date(Date.now() - n * 864e5).toLocaleDateString("en-CA"); return { from: day(29), to: day(0) }; });
  const [sales, setSales] = useState<any>(null);
  const [hero, setHero] = useServerImage(api, `outlets/${outlet}/branding/`, "banner");
  const [tick, setTick] = useState(0);
  useLive(() => setTick((t) => t + 1));
  useEffect(() => {
    if (!tick) return;
    api(`outlets/${outlet}/dashboard/`).then(setData).catch(() => {});
    Promise.all([api(`outlets/${outlet}/tables/`), api(`outlets/${outlet}/orders/`)]).then(([tables, orders]) => setFloor({ tables, orders })).catch(() => {});
  }, [tick]);
  useEffect(() => {
    const q = new URLSearchParams(range);
    Promise.all([api(`outlets/${outlet}/reports/sales/?${q}`), api(`outlets/${outlet}/reports/items/?${q}`)])
      .then(([rows, items]) => setSales({ total: rows.reduce((s: number, r: any) => s + Number(r.total), 0), ...items })).catch((e) => setError(e.message));
  }, [api, outlet, range]);
  useEffect(() => {
    setData(null); setFloor(null);
    const load = () => api(`outlets/${outlet}/dashboard/`).then((d) => { setData(d); setError(""); }).catch((e) => setError(e.message));
    const live = () => Promise.all([api(`outlets/${outlet}/tables/`), api(`outlets/${outlet}/orders/`)])
      .then(([tables, orders]) => { setFloor({ tables, orders }); setLiveError(""); }).catch((e) => setLiveError(e.message));
    load(); live();
    const timers = [setInterval(load, 30000), setInterval(live, 5000), setInterval(() => setNow(Date.now()), 1000)];
    return () => timers.forEach(clearInterval);
  }, [api, outlet]);

  if (!data) return <p className={error ? "text-void" : "text-muted-foreground"}>{error || "Loading…"}</p>;
  const week = data.week.map((d: any) => ({ name: new Date(d.date + "T00:00").toLocaleDateString("en-IN", { weekday: "short" }), value: Number(d.total) }));
  const late = floor?.orders.filter((o) => overdue(o, now)) ?? [];
  const occupancy = data.tables ? Math.round((data.open_tables / data.tables) * 100) : 0;
  const kpis = [
    ["Collected today", money(data.collected_today), "Net of refunds"],
    ["Occupancy", `${occupancy}%`, `${data.open_tables} of ${data.tables} tables`],
    ["Orders today", data.orders_today, "Excludes cancelled"],
    ["Last 7 days", money(week.reduce((s: number, d: any) => s + d.value, 0)), "Net collected"],
  ];

  return (
    <div className="flex flex-col gap-4 tabular-nums">
      {(error || liveError) && <p role="alert" className="m-0 text-void">{error || liveError}</p>}
      <div className="relative min-h-52 overflow-hidden rounded-xl bg-sidebar sm:min-h-60">
        <Photo sources={[hero, ...heroes.outlet_hero].filter(Boolean) as string[]} label={name || "Outlet"} alt="Restaurant banner" className="absolute! inset-0" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/10" />
        <div className="relative flex min-h-52 flex-col justify-between gap-4 p-5 text-white sm:min-h-60 sm:p-7">
          <div className="flex flex-wrap justify-end gap-2"><PhotoButton api={api} path={`outlets/${outlet}/banner/`} label="Change banner" done={(d) => setHero(d.banner)} fail={setError} /></div>
          <div>
            <p className="m-0 text-sm text-white/80">{new Date(now).getHours() < 12 ? "Good morning" : new Date(now).getHours() < 17 ? "Good afternoon" : "Good evening"}</p>
            <p className="my-1 text-2xl font-bold sm:text-4xl">{name || "Your restaurant"}</p>
            <p className="m-0 text-sm text-white/90">{money(data.collected_today)} collected today · {data.orders_today} orders · {data.open_tables} of {data.tables} tables occupied</p>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {kpis.map(([label, value, hint]) => <Card key={label}>
          <p className="m-0 text-sm text-muted-foreground">{label}</p>
          <p className="my-1 text-2xl font-bold sm:text-3xl">{value}</p>
          <p className="m-0 text-xs text-muted-foreground">{hint}</p>
        </Card>)}
      </div>

      <div role="status" className={cn("rounded-xl border p-4", late.length ? "border-pending bg-pending/10" : "border-border bg-card")}>
        <p className={cn("m-0 font-semibold", late.length ? "text-pending" : floor ? "text-paid" : "text-muted-foreground")}>
          {!floor ? "Checking approvals…" : late.length ? `${late.length} order${late.length > 1 ? "s" : ""} waiting over 90 seconds for approval` : "No approvals overdue"}
        </p>
        {late.map((o) => <p key={o.id} className="mb-0 mt-2 flex justify-between text-sm"><span>Table {o.table}, order #{o.id}{!o.waiter && " (unclaimed)"}</span><b>{clock(age(o.created_at, now))}</b></p>)}
      </div>

      <Card>
        <h2 className="m-0 mb-3 text-base font-semibold">Tables right now</h2>
        {floor && !floor.tables.length && <p className="m-0 text-muted-foreground">No tables yet. Add them under Setup.</p>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {floor?.tables.map((t) => { const [label, tone] = tableState(t, floor.orders, now); return (
            <div key={t.id} className={cn("rounded-lg border-2 p-3", tone)}>
              <p className="m-0 text-xl font-bold">{t.label}</p><p className="m-0 text-xs font-medium">{label}</p>
            </div>); })}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr] [&>*]:m-0! [&>*]:min-w-0">
        <Chart title="Collections, last 7 days" type="area" cash data={week} />
        <Card>
          <h2 className="m-0 mb-3 text-base font-semibold">Top dishes today</h2>
          {!data.top.length && <p className="m-0 text-muted-foreground">Nothing sold yet today.</p>}
          {data.top.map((i: any) => <div key={i.name} className="flex items-center gap-3 py-2">
            <DishImage name={i.name} className="size-12 rounded-full" />
            <span className="min-w-0 flex-1 truncate font-medium">{i.name}</span>
            <span className="text-right text-sm"><b className="block">{money(i.value)}</b><span className="text-muted-foreground">{i.qty} sold</span></span>
          </div>)}
        </Card>
        <Chart title="Payment methods today" type="donut" cash data={data.methods.map((m: any) => ({ name: m.method, value: Number(m.total) }))} />
        <Chart title="Order status today" type="donut" data={data.status.map((s: any) => ({ name: s.status.replace("_", " ").toLowerCase(), value: s.n }))} />
        <Card>
          <h2 className="m-0 mb-3 text-base font-semibold">Selected period</h2>
          <div className="flex flex-wrap gap-2">{(["from", "to"] as const).map((k) => <input key={k} type="date" aria-label={k} value={range[k]} className="m-0 min-w-0 flex-1" onChange={(e) => e.target.value && setRange({ ...range, [k]: e.target.value })} />)}</div>
          {sales && <><p className="mb-2 mt-3 flex justify-between text-lg font-bold"><span>Net collected</span><span>{money(sales.total)}</span></p>
            {sales.categories.map((c: any) => <p key={c.name} className="m-0 flex justify-between border-t border-border py-2"><span>{c.name} ({c.qty})</span><b>{money(c.value)}</b></p>)}</>}
        </Card>
      </div>
    </div>
  );
}
