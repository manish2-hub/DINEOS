import { ReactNode } from "react";
import { ResponsiveContainer, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import type { LucideIcon } from "lucide-react";

export const COLORS = ["#C85A32", "#3478C5", "#B45309", "#B91C1C", "#181615"];
export const money = (n: number | string) => "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
type Point = { name: string; value: number };

export function Kpi({ label, value, icon: Icon, tone = 0 }: { label: string; value: ReactNode; icon: LucideIcon; tone?: number }) {
  return <section className="panel kpi"><div><span>{label}</span><b>{value}</b></div>
    <i style={{ color: COLORS[tone], background: COLORS[tone] + "17" }}><Icon size={22} /></i></section>;
}
export function Card({ title, data, type, cash }: { title: string; data: Point[]; type: "area" | "bar" | "donut"; cash?: boolean }) {
  const show = (v: any) => (cash ? money(v) : v);
  const empty = !data.some((d) => d.value);
  const axes = <><CartesianGrid vertical={false} stroke="#eeece6" /><XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} />
    <YAxis tickLine={false} axisLine={false} fontSize={12} width={48} allowDecimals={false} /><Tooltip formatter={show} /></>;
  return <section className="panel"><h2>{title}</h2>
    {empty ? <div className="empty">No data for this period yet</div> : <ResponsiveContainer width="100%" height={240}>
      {type === "area" ? <AreaChart data={data}>{axes}<Area type="monotone" dataKey="value" stroke="#C85A32" strokeWidth={2.5} fill="#C85A32" fillOpacity={0.12} /></AreaChart>
        : type === "bar" ? <BarChart data={data}>{axes}<Bar dataKey="value" fill="#181615" radius={[6, 6, 0, 0]} maxBarSize={44} /></BarChart>
        : <PieChart><Pie data={data} dataKey="value" innerRadius={60} outerRadius={90} paddingAngle={2}>{data.map((d, i) => <Cell key={d.name} fill={COLORS[i % 5]} />)}</Pie><Tooltip formatter={show} /></PieChart>}
    </ResponsiveContainer>}
    {type === "donut" && !empty && <ul className="legend">{data.map((d, i) => <li key={d.name}><i style={{ background: COLORS[i % 5] }} />{d.name}<b>{show(d.value)}</b></li>)}</ul>}
  </section>;
}
