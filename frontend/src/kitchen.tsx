import { useCallback, useEffect, useRef, useState } from "react";
import type { Api } from "./manage";
import { useLive } from "@/lib/live";
import { DishImage } from "@/components/DishImage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const COLUMNS = [["NEW", "New", "border-pending"], ["PREPARING", "Preparing", "border-primary"], ["READY", "Ready", "border-paid"], ["SERVED", "Served", "border-white/20"]];
const STATIONS = [["", "All stations"], ["KITCHEN", "Kitchen"], ["BAR", "Bar"], ["DESSERT", "Dessert"]];

function beep() {
  try { const a = new AudioContext(); const o = a.createOscillator(); o.frequency.value = 880; o.connect(a.destination); o.start(); o.stop(a.currentTime + 0.25); o.onended = () => a.close(); } catch { /* sound blocked */ }
}

export default function Kitchen({ api, outlet }: { api: Api; outlet: number }) {
  const base = `outlets/${outlet}/orders/`;
  const [orders, setOrders] = useState<any[]>([]);
  const [station, setStation] = useState("");
  const [sound, setSound] = useState(false);
  const [error, setError] = useState("");
  const [down, setDown] = useState("");
  const [now, setNow] = useState(Date.now());
  const seen = useRef<Set<number> | null>(null);
  const soundOn = useRef(sound);
  soundOn.current = sound;
  const load = useCallback(() => api(base + (station ? `?station=${station}` : "")).then((list: any[]) => {
    const fresh = list.filter((o) => o.status === "NEW").map((o) => o.id);
    if (seen.current && soundOn.current && fresh.some((id) => !seen.current!.has(id))) beep();
    seen.current = new Set([...(seen.current ?? []), ...fresh]);
    setOrders(list); setDown("");
  }).catch((e) => { setDown(e.message); if (station) { setError(e.message); setStation(""); } }), [api, base, station]);
  useEffect(() => { seen.current = null; load(); const t = setInterval(load, 5000); const c = setInterval(() => setNow(Date.now()), 1000); return () => { clearInterval(t); clearInterval(c); }; }, [load]);
  useLive(load);
  const [ticket, setTicket] = useState<any>(null);
  useEffect(() => { if (!ticket) return; const done = () => setTicket(null); addEventListener("afterprint", done, { once: true }); print(); return () => removeEventListener("afterprint", done); }, [ticket]);
  const post = (path: string) => api(base + path, {}).then(() => setError("")).catch((e) => setError(e.message)).finally(load);

  return (
    <div className="flex flex-col gap-3 text-white">
      <div className="flex flex-wrap items-center gap-2">
        {STATIONS.map(([id, label]) => <Button key={id} size="sm" variant={station === id ? "default" : "outline"} onClick={() => { setError(""); setStation(id); }}>{label}</Button>)}
        <Button size="sm" variant="outline" className="ml-auto" aria-pressed={sound} onClick={() => { setSound(!sound); if (!sound) beep(); }}>{sound ? "Sound on" : "Sound off"}</Button>
        <span role="status" className={cn("text-sm font-semibold", down ? "text-red-400" : "text-emerald-400")}>{down ? "Not updating" : "Live"}</span>
      </div>
      {error && <p role="alert" className="m-0 text-red-400">{error}</p>}
      {ticket && <div className="receipt kot hidden print:block"><h2>KOT #{ticket.id}</h2><p>Table {ticket.table} · {new Date(ticket.created_at).toLocaleTimeString("en-IN")}</p>
        {ticket.lines.map((l: any) => <p key={l.id}><b>{l.qty} × {l.name}</b>{l.note && <><br />{l.note}</>}</p>)}</div>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map(([status, title, tone]) => { const list = orders.filter((o) => o.status === status); return (
          <div key={status} className="rounded-xl bg-white/5 p-3">
            <p className={cn("m-0 mb-3 border-b-4 pb-2 text-lg font-bold", tone)}>{title} ({list.length})</p>
            {(status === "SERVED" ? list.slice(-6) : list).map((o) => {
              const s = Math.max(0, Math.floor((now - Date.parse(o.created_at)) / 1000));
              const late = s >= 900 && status !== "SERVED";
              return (
                <article key={o.id} className={cn("mb-3 rounded-lg border-2 bg-[#1E252C]! p-3 text-white", late ? "border-red-500!" : "border-white/10!")}>
                  <p className="m-0 flex items-baseline justify-between"><b className="text-2xl">Table {o.table}</b>
                    <span className={cn("text-lg font-bold tabular-nums", late ? "text-red-400" : "text-white/80")}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span></p>
                  <p className="m-0 text-xs text-white/60">#{o.id} · {o.source}{late && " · LATE"}</p>
                  {o.lines.map((l: any) => <div key={l.id} className="mt-2 flex items-center gap-2">
                    <DishImage name={l.name.split(" (")[0]} className="size-10 rounded-md" />
                    <span className="flex-1 text-base font-semibold">{l.qty} × {l.name}{l.note && <em className="block text-sm font-normal text-amber-300">{l.note}</em>}</span>
                    {o.lines.length > 1 && ["NEW", "PREPARING"].includes(status) && (l.status === "READY" ? <b className="text-emerald-400">✓</b> : <Button size="sm" variant="outline" onClick={() => post(`${o.id}/lines/${l.id}/advance/`)}>{l.status === "NEW" ? "Start" : "Done"}</Button>)}
                  </div>)}
                  {status !== "SERVED" && <button className="mt-2 w-full bg-transparent text-sm text-white/60 underline" onClick={() => setTicket(o)}>Print KOT</button>}
                  {(status === "NEW" || status === "PREPARING") && <Button className="mt-3 w-full" onClick={() => post(`${o.id}/advance/`)}>{status === "NEW" ? "Start preparing" : "Mark ready"}</Button>}
                </article>);
            })}
          </div>); })}
      </div>
    </div>
  );
}
