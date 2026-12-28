import { FormEvent, useEffect, useState } from "react";
import Assign from "./assign";
import Integrations from "./integrations";
import { PhotoButton } from "./photos";
import { connectLive } from "@/lib/live";
import Login from "./login";
import SuperAdmin from "./superadmin";
import Kitchen from "./kitchen";
import { Photo } from "@/components/DishImage";
import Counter from "./counter";
import Setup from "./setup";
import MenuPage from "./menupage";
import Waiter from "./waiter";
import { Account, ResetForm } from "./account";
import { LayoutDashboard, Store, Layers, ReceiptText, ClipboardList, ChefHat, SlidersHorizontal, BarChart3, Users, Package, Settings as Cog, LogOut, UtensilsCrossed, Menu as More, Plug } from "lucide-react";
import Dashboard from "./dashboard";
import { Api, Team, Reports, Inventory, Settings } from "./manage";

type User = { id?: number; email: string; role: string; outlet: number; api: Api; outlets?: { id: number; name: string }[]; logout?: () => void; token?: () => Promise<string> };
const SAVED = "dineos.refresh";
const claims = (jwt: string) => JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));

async function send(path: string, token: string, body?: object, method = body ? "POST" : "GET") {
  return fetch(`/api/v1/${path}`, {
    method,
    headers: { ...(!(body instanceof FormData) && { "Content-Type": "application/json" }), ...(token && { Authorization: `Bearer ${token}` }) },
    body: body instanceof FormData ? body : body && JSON.stringify(body),
  });
}
async function read(res: Response) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? (Object.values(data ?? {}).flat().filter((v) => typeof v === "string").join(" ") || `Request failed (${res.status})`));
  return data;
}

async function signIn(email: string, password: string): Promise<User> {
  const tokens = await read(await send("auth/login/", "", { email, password }));
  const user = await session(tokens.refresh, tokens.access);
  try { localStorage.setItem(SAVED, tokens.refresh); } catch { /* storage blocked: sign in lasts until reload */ }
  return user;
}

async function session(refresh: string, access = ""): Promise<User> {
  const renew = async () => (access = (await read(await send("auth/refresh/", "", { refresh }))).access);
  if (!access) await renew();
  const api: Api = async (path, body, method) => {
    let res = await send(path, access, body, method);
    if (res.status === 401) { await renew(); res = await send(path, access, body, method); }
    return read(res);
  };
  const token = async () => (claims(access).exp * 1000 - Date.now() < 30000 ? renew() : access);
  const logout = () => { try { localStorage.removeItem(SAVED); } catch { /* ignore */ } send("auth/logout/", "", { refresh }); };
  const me = await api("auth/me/");
  if (me.is_super_admin) return { email: me.email, role: "SUPER", outlet: 0, api, logout };
  const outlets = await api("outlets/");
  if (!me.memberships.length || !outlets.length) throw new Error("No outlet is assigned to this account.");
  // the access token's payload names the signed-in user; the server still checks every action
  return { id: Number(claims(access).user_id), email: me.email, role: me.memberships[0].role, outlet: outlets[0].id, outlets, api, token, logout };
}

const PAGES: Record<string, string[]> = { SUPER: ["Dashboard", "Restaurants", "Plans", "Revenue", "Audit logs", "Integrations"], OWNER: ["Dashboard", "Menu", "Setup", "Billing", "Reports", "Team", "Inventory", "Integrations", "Settings"], MANAGER: ["Dashboard", "Menu", "Setup", "Billing", "Reports", "Inventory"], WAITER: ["Orders"], KITCHEN: ["Kitchen"], CASHIER: ["Billing"] };

const ICONS: Record<string, any> = { Revenue: BarChart3, "Audit logs": ClipboardList, Overview: LayoutDashboard, Dashboard: LayoutDashboard, Restaurants: Store, Plans: Layers, Billing: ReceiptText, Integrations: Plug, Orders: ClipboardList, Kitchen: ChefHat, Menu: UtensilsCrossed, Setup: SlidersHorizontal, Reports: BarChart3, Team: Users, Inventory: Package, Settings: Cog };

export default function Staff() {
  const [user, setUser] = useState<User | null>(null);
  const [page, setPage] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [restoring, setRestoring] = useState(() => { try { return !!localStorage.getItem(SAVED); } catch { return false; } });
  useEffect(() => {
    if (!restoring) return;
    session(localStorage.getItem(SAVED)!).then((u) => { setUser(u); setPage(PAGES[u.role][0]); })
      .catch((e) => { if (/401|token|blacklist|not valid|No active/i.test(e.message)) localStorage.removeItem(SAVED); else setError("Could not reconnect. Check the server and reload."); })
      .finally(() => setRestoring(false));
  }, []);
  useEffect(() => (user?.token && user.outlet ? connectLive(user.outlet, user.token) : undefined), [user?.token, user?.outlet]);
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try { const u = await signIn(String(f.get("email")), String(f.get("password"))); setUser(u); setPage(PAGES[u.role][0]); setError(""); }
    catch (err) { setError((err as Error).message); }
  }
  if (location.pathname.startsWith("/reset") || location.pathname === "/register") return <ResetForm />;
  if (restoring) return <p className="p-8 text-center text-muted-foreground" role="status">Signing you in…</p>;
  if (!user) return <Login onSubmit={login} error={error} />;
  return (
    <div className={page === "Kitchen" ? "app kds" : "app"}>
      <nav className={open ? "open" : ""}>
        <b><UtensilsCrossed size={22} /> DineOS</b>
        {PAGES[user.role].map((p) => <button key={p} className={p === page ? "on" : ""} onClick={() => { setPage(p); setOpen(false); }}>{(() => { const I = ICONS[p]; return <I size={18} />; })()}{p}</button>)}
        <button className="more" aria-expanded={open} onClick={() => setOpen(!open)}><More size={18} />More</button>
        <div className="who"><span>{user.email}</span><small>{user.role}</small><button onClick={() => { user.logout?.(); setUser(null); }}><LogOut size={15} /> Log out</button></div>
      </nav>
      <div className="body">
        <header className="top"><div><h1>{page}</h1><p>{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</p></div>{(user.outlets?.length ?? 0) > 1 && <select className="outlet" aria-label="Outlet" value={user.outlet} onChange={(e) => setUser({ ...user, outlet: Number(e.target.value) })}>{user.outlets!.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}<Photo sources={[]} label={user.email} className="size-10 rounded-full" /></header>
        {user.role === "SUPER" && page === "Dashboard" && <div className="mb-4 flex items-center justify-end gap-3">{error && <span role="status" className="text-sm">{error}</span>}<PhotoButton api={user.api} path="platform/login-photo/" label="Change login photo" done={() => setError("Login photo updated.")} fail={setError} /></div>}
        {user.role === "SUPER" && <SuperAdmin api={user.api} page={page} />}
        {(user.role === "OWNER" || user.role === "MANAGER") && page === "Dashboard" && <div className="mb-4"><Assign key={user.outlet} api={user.api} outlet={user.outlet} /></div>}
        {page === "Integrations" && <Integrations key={user.outlet} api={user.api} base={user.role === "SUPER" ? "platform/integrations/" : `outlets/${user.outlet}/integrations/`} />}
        {page === "Reports" && <Reports api={user.api} outlet={user.outlet} />}
        {page === "Team" && <Team api={user.api} outlet={user.outlet} />}
        {page === "Inventory" && <Inventory api={user.api} outlet={user.outlet} />}
        {page === "Settings" && <><Settings api={user.api} outlet={user.outlet} /><Account api={user.api} /></>}
        {user.role !== "SUPER" && page === "Dashboard" && <Dashboard api={user.api} outlet={user.outlet} name={user.outlets?.find((o) => o.id === user.outlet)?.name} />}
        {page === "Orders" && <Waiter key={user.outlet} api={user.api} outlet={user.outlet} me={user.id} />}
        {page === "Kitchen" && <Kitchen key={user.outlet} api={user.api} outlet={user.outlet} />}
        {page === "Billing" && <Counter key={user.outlet} api={user.api} outlet={user.outlet} role={user.role} />}
        {page === "Menu" && <MenuPage key={user.outlet} api={user.api} outlet={user.outlet} />}
        {page === "Setup" && <Setup key={user.outlet} api={user.api} outlet={user.outlet} />}
      </div>
    </div>
  );
}
