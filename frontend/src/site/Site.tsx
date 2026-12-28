import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import Lenis from "lenis";
import "./site.css";

const NAV = [["/features", "Features"], ["/solutions", "Solutions"], ["/pricing", "Pricing"], ["/contact", "Contact"]];
const PHONE = "6394484324", MAIL = "nirvatechsolutions@gmail.com";
const btn = "inline-flex min-h-12 items-center rounded-xl bg-primary px-6 font-semibold text-white no-underline hover:brightness-90";
const card = "rounded-2xl border border-black/8 bg-white p-6";
const wrap = "mx-auto max-w-6xl px-5";

function Up({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return <motion.div className={className} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: .45, delay }}>{children}</motion.div>;
}
/** A real capture of the product (demo data) in a browser or phone frame. */
function Shot({ name, alt, phone, flat }: { name: string; alt: string; phone?: boolean; flat?: boolean }) {
  const ref = useRef<HTMLElement>(null), still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], still || flat ? [0, 0] : [24, -24]);
  return <motion.figure ref={ref} style={{ y }} className={`m-0 overflow-hidden border border-black/10 bg-white shadow-2xl shadow-black/10 ${phone ? "rounded-[2rem] border-[8px] border-[#181615]" : "rounded-2xl"}`}>
    {!phone && <div className="flex gap-1.5 border-b border-black/8 p-3" aria-hidden>{[0, 1, 2].map((i) => <i key={i} className="size-2.5 rounded-full bg-black/15" />)}</div>}
    <img src={`/site/${name}.jpg`} alt={alt} width={phone ? 390 : 1280} height={800} className="block h-auto w-full" />
  </motion.figure>;
}
const Title = ({ h, p }: { h: string; p: string }) => <div className={`${wrap} pb-8 pt-10 md:pt-14`}><h1 className="max-w-3xl text-4xl font-bold md:text-6xl">{h}</h1><p className="mt-4 max-w-xl text-lg text-muted-foreground">{p}</p></div>;

const FLOW = [["Guest scans", "The table QR opens your menu on their phone. Nothing to install."], ["Waiter approves", "The first order waits for a waiter, so fake orders stay out of the kitchen."], ["Kitchen cooks", "The approved order shows on the kitchen screen."], ["Bill is paid", "Record UPI, cash or card and the table is free again."]];

/** Dashboard drifts slowly and tilts upright on scroll; the phone moves faster, so it reads as nearer. */
function Hero() {
  const ref = useRef<HTMLDivElement>(null), still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const slow = useTransform(scrollYProgress, [0, 1], still ? [0, 0] : [16, -16]);
  const fast = useTransform(scrollYProgress, [0, 1], still ? [0, 0] : [90, -90]);
  const rotateX = useTransform(scrollYProgress, [0, .5], still ? [0, 0] : [9, 0]);
  const rotateY = useSpring(0, { stiffness: 120, damping: 20 });
  const float = (d: number) => (still ? {} : { animate: { y: [0, -8, 0] }, transition: { duration: 7, repeat: Infinity, delay: d } });
  return <div ref={ref} className="relative mt-14 [perspective:1400px] md:pr-24"
    onPointerMove={(e) => { if (still || e.pointerType !== "mouse") return; const r = e.currentTarget.getBoundingClientRect(); rotateY.set(((e.clientX - r.left) / r.width - .5) * 6); }}
    onPointerLeave={() => rotateY.set(0)}>
    <motion.div style={{ y: slow, rotateX, rotateY }} className="relative [transform-style:preserve-3d]">
      <motion.div aria-hidden {...float(0)} className="absolute inset-x-8 -top-6 h-24 rounded-2xl border border-black/8 bg-white/60" />
      <motion.div aria-hidden {...float(.6)} className="absolute inset-x-4 -top-3 h-24 rounded-2xl border border-black/8 bg-white/90" />
      <div className="relative"><Shot flat name="dashboard" alt="DineOS owner dashboard with collections, occupancy and tables" /></div>
    </motion.div>
    <motion.div style={{ y: fast }} className="relative ml-auto -mt-10 w-40 md:absolute md:-bottom-10 md:right-0 md:w-56"><motion.div {...float(1.2)}><Shot flat phone name="qr" alt="Customer QR menu on a phone" /></motion.div></motion.div>
  </div>;
}

function Flow() {
  const [on, setOn] = useState(0);
  return <section className={`${wrap} py-20`}><h2 className="text-3xl font-bold md:text-4xl">Follow Table 1’s order</h2>
    <div className="mt-6 h-1 rounded bg-black/8" aria-hidden><motion.div className="h-full rounded bg-primary" initial={false} animate={{ width: `${(on + 1) * 25}%` }} /></div>
    <ol className="mt-5 grid list-none gap-4 p-0 md:grid-cols-4">{FLOW.map(([h, p], i) => <li key={h}><Up className="h-full" delay={i * .08}>
      <button aria-pressed={on === i} onClick={() => setOn(i)} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)}
        className={`h-full w-full! rounded-2xl border p-6 text-left transition duration-200 ${on === i ? "-translate-y-1 border-primary bg-[#181615] text-white shadow-xl" : "border-black/8 bg-white text-foreground"}`}>
        <b className="text-primary">{i + 1}</b><span className="my-2 block text-xl font-bold">{h}</span><span className={`block ${on === i ? "text-white/75" : "text-muted-foreground"}`}>{p}</span></button></Up></li>)}</ol></section>;
}

function Home() {
  return <>
    <div className={`${wrap} pt-16 md:pt-24`}>
      <h1 className="text-5xl font-bold md:text-7xl">Every table. Every order.<br />One system.</h1>
      <p className="mt-5 max-w-lg text-lg text-muted-foreground">QR ordering, kitchen screen and billing for Indian restaurants.</p>
      <div className="mt-8 flex flex-wrap items-center gap-5"><a className={btn} href="/contact">Book Demo</a><a className="font-semibold text-foreground" href="/features">See features</a></div>
      <Hero />
    </div>
    <Flow />
    <section className="bg-[#181615] py-16 text-white"><div className={wrap}><h2 className="text-3xl font-bold">Built for Indian restaurants</h2>
      <div className="mt-8 grid gap-6 md:grid-cols-4">{[["UPI tracking", "See how much came by UPI, cash and card."], ["GST-ready billing", "CGST and SGST on bills, on Growth and Pro."], ["Table occupancy", "Know which tables are busy right now."], ["Daily reports", "Collections and orders for each day."]].map(([h, p]) => <div key={h} className="border-t border-white/20 pt-4"><h3 className="text-lg font-bold">{h}</h3><p className="mt-1 text-white/70">{p}</p></div>)}</div></div></section>
    <section className={`${wrap} py-20 text-center`}><h2 className="mb-6 text-3xl font-bold md:text-5xl">See it with your own menu</h2><a className={btn} href="/contact">Book Demo</a></section>
  </>;
}

const FEATURES = [["dashboard", "Dashboard", "Today’s collection, order count and table occupancy on one screen."], ["menu", "Menu", "Search and filter dishes, change photos, mark an item sold out, add sizes and add-ons."], ["setup", "Setup", "Upload your menu from Excel or CSV, add tables in bulk and print a QR for each."], ["billing", "Billing", "Open a table’s bill, apply a discount and record the payment."], ["reports", "Reports", "See what you collected, how guests paid and which dishes sold."], ["team", "Team", "Separate logins for managers, waiters, kitchen and cashiers."], ["inventory", "Inventory", "Keep stock levels and reorder points. Available on Pro."], ["integrations", "Integrations", "Connect Razorpay, WhatsApp or your own webhook. Each needs your own provider account."]];
function Features() {
  return <><Title h="Everything from the menu to the bill" p="These are real DineOS screens, shown with demo data." />
    {FEATURES.map(([img, h, p], i) => <section key={img} className={`${wrap} grid items-center gap-8 py-12 md:grid-cols-5`}>
      <Up className={`md:col-span-2 ${i % 2 ? "md:order-2" : ""}`}><h2 className="mb-3 text-3xl font-bold">{h}</h2><p className="text-muted-foreground">{p}</p></Up>
      <Up className="md:col-span-3" delay={.1}><Shot name={img} alt={`DineOS ${h} screen`} /></Up></section>)}</>;
}

const USES = [["Cafes", "Guests order from the table while your counter stays free. Mark sold-out bakes in one tap."], ["Fine Dine", "A waiter approves the first order, so service stays in your team’s hands. Split bills on Growth and Pro."], ["QSRs", "Orders reach the kitchen screen without paper running between counter and cook."], ["Cloud Kitchens", "Use the menu, kitchen screen, stock and reports. Swiggy and Zomato orders are not connected yet."]];
const USE_SHOT: Record<string, string> = { Cafes: "menu", "Fine Dine": "billing", QSRs: "dashboard", "Cloud Kitchens": "reports" };
function Solutions() {
  return <><Title h="Set up for how you serve" p="The same system, used differently." />
    <div className={`${wrap} grid gap-4 pb-12 md:grid-cols-2`}>{USES.map(([h, p], i) => <Up key={h} delay={(i % 2) * .1} className={`${card} overflow-hidden p-0!`}>
      <img src={`/site/${USE_SHOT[h]}.jpg`} alt={`DineOS ${USE_SHOT[h]} screen`} loading="lazy" className="block h-44 w-full border-b border-black/8 object-cover object-top" />
      <div className="p-6"><h2 className="mb-2 text-2xl font-bold">{h}</h2><p className="text-muted-foreground">{p}</p></div></Up>)}</div></>;
}

const PLANS: [string, number, number, string[]][] = [["Starter", 999, 9990, ["Up to 10 tables", "2 waiter logins", "QR menu and ordering", "Kitchen screen and daily report"]], ["Growth", 1999, 19990, ["Up to 30 tables", "Unlimited waiter logins", "GST billing and split bill", "Repeat orders straight to kitchen", "Unattended order alerts"]], ["Pro", 3499, 34990, ["Everything in Growth", "Multiple kitchen stations", "Inventory", "Multiple outlets", "WhatsApp alerts (provider setup needed)"]]];
const FAQ = [["Do guests need an app?", "No. The QR opens the menu in the phone’s browser."], ["Does it work without internet?", "No. Orders need a connection, and DineOS tells you when it is lost."], ["Do you connect to Swiggy or Zomato?", "Not yet."], ["How do I start?", "Book a demo and we will set up your menu and tables with you."]];
function Faq({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return <div className="border-b border-black/10">
    <button aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full! items-center justify-between gap-4 border-0 bg-transparent! px-0 py-4 text-left font-semibold text-foreground!">{q}<motion.span aria-hidden className="text-xl text-primary" animate={{ rotate: open ? 45 : 0 }}>+</motion.span></button>
    <AnimatePresence initial={false}>{open && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: .25 }} className="overflow-hidden"><p className="pb-4 text-muted-foreground">{a}</p></motion.div>}</AnimatePresence>
  </div>;
}

function Pricing() {
  const [yearly, setYearly] = useState(false);
  return <><Title h="Plans per outlet" p="Pay monthly, or yearly and get about two months free." />
    <div className={`${wrap} pb-24`}>
      <div className="mb-6 inline-flex rounded-xl border border-black/10 bg-white p-1">{["Monthly", "Annual"].map((l, k) => <button key={l} aria-pressed={yearly === !!k} onClick={() => setYearly(!!k)} className={`relative rounded-lg border-0 bg-transparent! px-5 font-semibold transition-colors ${yearly === !!k ? "text-white!" : "text-foreground!"}`}>
        {yearly === !!k && <motion.span layoutId="pill" className="absolute inset-0 rounded-lg bg-[#181615]" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}<span className="relative">{l}</span></button>)}</div>
      <div className="grid gap-4 md:grid-cols-3">{PLANS.map(([n, m, y, list]) => <div key={n} className={`${card} flex flex-col`}><h2 className="text-xl font-bold">{n}</h2>
        <p className="my-4 text-4xl font-bold tabular-nums">₹{(yearly ? y : m).toLocaleString("en-IN")}<span className="text-base font-normal text-muted-foreground"> /{yearly ? "year" : "month"}</span></p>
        <ul className="mb-6 flex-1 pl-5">{list.map((x) => <li key={x}>{x}</li>)}</ul><a className={`${btn} justify-center`} href="/contact">Book Demo</a></div>)}</div>
      <h2 className="mb-4 mt-14 text-3xl font-bold">Questions</h2>
      {FAQ.map(([q, a]) => <Faq key={q} q={q} a={a} />)}
    </div></>;
}

function Contact() {
  const [state, setState] = useState<"" | "busy" | "done" | "error">("");
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setState("busy");
    const res = await fetch("/api/v1/public-leads/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) }).catch(() => null);
    setState(res?.ok ? "done" : "error");
  }
  return <><Title h="Book a demo" p="Tell us about your restaurant and we will call you back." />
    <div className={`${wrap} grid items-start gap-6 pb-12 md:grid-cols-2`}>
      {state === "done" ? <p role="status" className={card}>Request received. We will contact you on the number you gave.</p> :
        <form onSubmit={send} className={`${card} grid gap-4`}>
          {[["name", "Name", 80], ["restaurant", "Restaurant name", 120], ["city", "City", 80], ["phone", "Phone / WhatsApp", 20]].map(([n, l, max]) => <label key={n} className="font-semibold">{l}<input name={String(n)} maxLength={Number(max)} type={n === "phone" ? "tel" : "text"} required /></label>)}
          <label className="font-semibold">Message (optional)<textarea name="message" rows={3} maxLength={1000} /></label>
          <button disabled={state === "busy"} className={`${btn} justify-center border-0`}>{state === "busy" ? "Sending…" : "Book Demo"}</button>
          {state === "error" && <p role="alert" className="text-void">Not sent. Check the phone number, or call or WhatsApp us.</p>}
        </form>}
      <Up delay={.1} className="grid gap-4"><div className={`${card} grid gap-4`}>{[["Phone", `+91 ${PHONE}`, `tel:+91${PHONE}`], ["WhatsApp", `+91 ${PHONE}`, `https://wa.me/91${PHONE}`], ["Email", MAIL, `mailto:${MAIL}`]].map(([k, v, h]) => <p key={k}><b className="block">{k}</b><a className="break-all text-primary" href={h}>{v}</a></p>)}</div>
        <div className="rounded-2xl bg-[#181615] p-6 text-white"><h2 className="mb-3 text-xl font-bold">What happens next</h2><ol className="m-0 grid list-decimal gap-2 pl-5 text-white/80"><li>We call or message you on your number.</li><li>We show you DineOS on a call or visit.</li><li>You decide whether to try it.</li></ol></div></Up>
    </div></>;
}

const PAGES: Record<string, [string, () => ReactNode]> = { "/": ["Restaurant management software", Home], "/features": ["Features", Features], "/solutions": ["Solutions", Solutions], "/pricing": ["Pricing", Pricing], "/contact": ["Book a demo", Contact] };

const COLS: [string, string[][]][] = [
  ["Product", [["Features", "/features"], ["Pricing", "/pricing"], ["Book a demo", "/contact"]]],
  ["Solutions", ["Cafes", "Fine Dine", "QSRs", "Cloud Kitchens"].map((x) => [x, "/solutions"])],
  ["Contact", [[`Call +91 ${PHONE}`, `tel:+91${PHONE}`], ["WhatsApp", `https://wa.me/91${PHONE}`], ["Email us", `mailto:${MAIL}`]]],
  ["App", [["Login", "/login"], ["Open app", "/app"]]],
];
function Footer() {
  return <footer className="bg-[#181615] py-12 text-sm text-white/70"><div className={`${wrap} grid grid-cols-2 gap-8 md:grid-cols-6`}>
    <div className="col-span-2"><b className="text-xl text-white">DineOS</b><p className="mt-2">Every table. Every order. One system.</p><p className="mt-2">A product of Nirvatech Solutions.</p></div>
    {COLS.map(([h, links]) => <nav key={h} aria-label={h}><b className="text-white">{h}</b><ul className="m-0 mt-3 grid list-none gap-2 p-0">{links.map(([l, href]) => <li key={l}><a className="text-white/70 no-underline transition-colors hover:text-white hover:underline" href={href}>{l}</a></li>)}</ul></nav>)}
  </div></footer>;
}

export default function Site() {
  const [title, Page] = PAGES[location.pathname.replace(/(.)\/$/, "$1")] ?? PAGES["/"];
  const still = useReducedMotion();
  useEffect(() => { document.title = `DineOS | ${title}`; }, [title]);
  useEffect(() => { if (still) return; const lenis = new Lenis({ autoRaf: true }); return () => lenis.destroy(); }, [still]);
  const link = (href: string, label: string) => <a key={href} href={href} aria-current={location.pathname === href ? "page" : undefined} className="relative py-1 text-foreground no-underline transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:scale-x-0 after:bg-primary after:transition-transform hover:text-primary hover:after:scale-x-100 focus-visible:after:scale-x-100 aria-[current]:text-primary aria-[current]:after:scale-x-100 motion-reduce:after:transition-none">{label}</a>;
  return <MotionConfig reducedMotion="user"><div className="site">
    <header className="sticky top-0 z-20 border-b border-black/8"><nav className={`${wrap} flex flex-wrap items-center gap-x-6 gap-y-2 py-3`}>
      <a href="/" className="mr-auto text-xl font-bold text-foreground no-underline">DineOS</a>
      <div className="order-last flex w-full justify-between text-sm font-medium md:order-none md:w-auto md:gap-6">{NAV.map(([h, l]) => link(h, l))}</div>
      {link("/login", "Login")}<a className={`${btn} min-h-10! px-4! text-sm`} href="/contact">Book Demo</a></nav></header>
    <main><Page /></main>
    <Footer />
  </div></MotionConfig>;
}
