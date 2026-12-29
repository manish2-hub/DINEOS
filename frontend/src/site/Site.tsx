import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import Lenis from "lenis";
import { BarChart3, ChefHat, Package, QrCode, ReceiptText } from "lucide-react";
import "./site.css";

const NAV = [["/features", "Features"], ["/solutions", "Solutions"], ["/pricing", "Pricing"], ["/contact", "Contact"]];
const PHONE = "6394484324", MAIL = "nirvatechsolutions@gmail.com";
const btn = "inline-flex min-h-12 items-center rounded-xl bg-primary px-6 font-semibold text-white no-underline hover:brightness-90";
const card = "rounded-3xl border border-black/8 bg-white p-6 shadow-[0_1px_2px_rgb(122_46_30/.06),0_16px_40px_-20px_rgb(122_46_30/.25)]";
const pill = "inline-block rounded-full bg-[#FFD6C2] px-3 py-1 text-sm font-semibold text-[#181615]";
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
const light = "inline-flex min-h-12 items-center rounded-xl bg-[#FFD6C2] px-6 font-semibold text-[#181615] no-underline hover:bg-[#FFA98A]";
const Title = ({ h, p }: { h: string; p: string }) => <div className={`${wrap} pb-8 pt-10 md:pt-14`}><h1 className="max-w-3xl text-4xl font-bold md:text-6xl">{h}</h1><p className="mt-4 max-w-xl text-lg text-muted-foreground">{p}</p></div>;

const FLOW = [["Guest scans", "The table QR opens your menu on their phone. Nothing to install."], ["Waiter approves", "The first order waits for a waiter, so fake orders stay out of the kitchen."], ["Kitchen cooks", "The approved order shows on the kitchen screen."], ["Bill is paid", "Record UPI, cash or card and the table is free again."]];

const STAGES = [["Scan", "dashboard", "A guest scans Table 1’s QR and the menu opens on their phone."], ["Approve", "waiter", "A waiter checks the first order before it reaches the kitchen."], ["Kitchen", "kitchen", "The approved order shows on the kitchen screen."], ["Bill", "billing", "The counter records UPI, cash or card and frees the table."]];
function Hero() {
  const [on, setOn] = useState(0);
  const ref = useRef<HTMLDivElement>(null), still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const phoneY = useTransform(scrollYProgress, [0, 1], still ? [0, 0] : [14, -14]);
  const [label, shot, line] = STAGES[on];
  return <section className="warm"><div className={`${wrap} grid items-center gap-10 py-14 md:py-20 lg:grid-cols-[5fr_7fr]`}>
    <div><span className={pill}>For cafes, restaurants and cloud kitchens</span>
      <h1 className="mt-5 text-5xl font-bold md:text-6xl">Every table.<br />Every order.<br />One system.</h1>
      <p className="mt-5 max-w-md text-lg text-white/80">QR ordering, kitchen screen and billing for Indian restaurants.</p>
      <div className="mt-8 flex flex-wrap items-center gap-6"><a className={btn} href="/contact">Book Demo</a><a className="font-semibold text-white" href="/features">See features</a></div></div>
    <div ref={ref} className="min-w-0">
      <div role="group" aria-label="Follow Table 1’s order" className="mb-4 grid grid-cols-4 gap-1 rounded-2xl bg-white/10 p-1">{STAGES.map(([l], i) => <button key={l} aria-pressed={on === i} onClick={() => setOn(i)} className={`relative rounded-xl border-0 bg-transparent! px-1 text-sm font-semibold ${on === i ? "text-[#181615]!" : "text-white!"}`}>
        {on === i && <motion.span layoutId="stage" className="absolute inset-0 rounded-xl bg-[#FFD6C2]" />}<span className="relative">{l}</span></button>)}</div>
      <div className="relative pb-14 pr-5 md:pr-14">
        <motion.div key={shot} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-foreground"><Shot flat name={shot} alt={`DineOS screen for the ${label} step`} /></motion.div>
        <motion.div style={{ y: phoneY }} className="absolute bottom-3 right-0 w-28 md:w-44"><Shot flat phone name="qr" alt="Customer QR menu on a phone" /></motion.div>
      </div>
      <p aria-live="polite" className="text-white/80">{line}</p>
    </div></div></section>;
}

const TILES: [typeof QrCode, string, string, string, string?][] = [[QrCode, "QR ordering", "Guests order from the table. No app to install.", "md:col-span-2", "menu"], [ChefHat, "Kitchen screen", "Approved orders appear for the cooks.", ""], [ReceiptText, "Billing", "Bills and payment records. GST on Growth and Pro.", ""], [BarChart3, "Reports", "Collections, payment mix and dishes sold.", ""], [Package, "Inventory", "Stock and reorder levels on Pro.", ""]];
const MORE = ["Excel or CSV menu import", "Bulk table setup", "Sizes and add-ons", "Sold-out switch", "Split bill (Growth)", "Discounts", "Refunds", "Waiter assignment", "Repeat orders (Growth)", "Razorpay link (your account)", "Webhooks", "WhatsApp (needs setup)"];
function Home() {
  return <><Hero />
    <section className="bg-[#FFD6C2] text-[#181615]"><ul className={`${wrap} m-0 grid list-none grid-cols-2 gap-6 py-8 md:grid-cols-4`}>{[["₹999", "a month per outlet, to start"], ["90 sec", "unattended order alert (Growth, Pro)"], ["UPI, cash, card", "payments recorded"], ["3 stations", "kitchen, bar and dessert (Pro)"]].map(([b, t]) => <li key={t}><b className="block text-2xl tabular-nums md:text-3xl">{b}</b><span className="text-sm">{t}</span></li>)}</ul></section>
    <section className={`${wrap} py-20`}><h2 className="max-w-xl text-3xl font-bold md:text-5xl">What runs on one screen</h2>
      <div className="mt-10 grid gap-4 md:grid-cols-3">{TILES.map(([Icon, h, p, span, img]) => <Up key={h} className={`${card} ${span} transition-transform hover:-translate-y-1 motion-reduce:transform-none!`}>
        <span className="mb-4 inline-grid size-11 place-items-center rounded-2xl bg-[#FFD6C2] text-[#181615]"><Icon size={22} aria-hidden /></span><h3 className="text-xl font-bold">{h}</h3><p className="mt-1 text-muted-foreground">{p}</p>
        {img && <img src={`/site/${img}.jpg`} alt="DineOS menu screen" loading="lazy" className="mt-5 block h-44 w-full rounded-xl border border-black/8 object-cover object-top" />}</Up>)}
        <Up className="warm rounded-3xl p-6 md:col-span-2"><h3 className="text-3xl font-bold">10+ More</h3><ul className="m-0 mt-4 flex list-none flex-wrap gap-2 p-0">{MORE.map((x) => <li key={x} className={pill}>{x}</li>)}</ul></Up></div></section>
    <section className="warm py-16"><div className={wrap}><h2 className="text-3xl font-bold">Built for Indian restaurants</h2>
      <div className="mt-8 grid gap-6 md:grid-cols-4">{[["UPI tracking", "See how much came by UPI, cash and card."], ["GST-ready billing", "CGST and SGST on bills, on Growth and Pro."], ["Table occupancy", "Know which tables are busy right now."], ["Daily reports", "Collections and orders for each day."]].map(([h, p]) => <div key={h} className="border-t border-white/20 pt-4"><h3 className="text-lg font-bold">{h}</h3><p className="mt-1 text-white/70">{p}</p></div>)}</div></div></section>
    <Reviews />
    <FaqBand items={FAQ} />
    <section className={`${wrap} py-16 md:py-20`}><div className="warm grid items-center gap-8 overflow-hidden rounded-[2rem] p-8 md:grid-cols-2 md:p-14">
      <div><p className="text-sm font-bold tracking-widest text-[#FFA98A]">READY TO GET STARTED?</p><h2 className="my-4 text-3xl font-bold md:text-5xl">Register Now &amp; Streamline Your Operations!</h2>
        <p className="mb-7 text-white/80">Register your restaurant, then add your menu and tables.</p><a className={light} href="/register">Register Now →</a></div>
      <Up className="min-w-0 text-foreground"><Shot flat name="waiter" alt="DineOS waiter orders screen" /></Up></div></section>
  </>;
}

const FEATURES = [["dashboard", "Dashboard", "Today’s collection, order count and table occupancy on one screen."], ["menu", "Menu", "Search and filter dishes, change photos, mark an item sold out, add sizes and add-ons."], ["setup", "Setup", "Upload your menu from Excel or CSV, add tables in bulk and print a QR for each."], ["billing", "Billing", "Open a table’s bill, apply a discount and record the payment."], ["reports", "Reports", "See what you collected, how guests paid and which dishes sold."], ["team", "Team", "Separate logins for managers, waiters, kitchen and cashiers."], ["inventory", "Inventory", "Keep stock levels and reorder points. Available on Pro."], ["integrations", "Integrations", "Connect Razorpay, WhatsApp or your own webhook. Each needs your own provider account."]];
function Features() {
  const [on, setOn] = useState(0);
  const num = (i: number) => String(i + 1).padStart(2, "0");
  return <><Title h="Everything from the menu to the bill" p="Real DineOS screens, shown with demo data." />
    <div className={`${wrap} grid gap-10 pb-20 lg:grid-cols-[4fr_8fr]`}>
      <aside className="sticky top-24 hidden self-start lg:block"><p className="text-7xl font-bold tabular-nums text-primary">{num(on)}</p>
        <ol className="m-0 mt-6 list-none p-0">{FEATURES.map(([id, h], i) => <li key={id}><a href={`#${id}`} aria-current={on === i ? "step" : undefined} className={`block border-l-2 py-2 pl-4 font-semibold no-underline transition-colors ${on === i ? "border-primary text-foreground" : "border-black/10 text-muted-foreground"}`}>{h}</a></li>)}</ol></aside>
      <div className="grid gap-16">{FEATURES.map(([img, h, p], i) => <motion.section key={img} id={img} className="scroll-mt-28" viewport={{ margin: "-45% 0px -45% 0px" }} onViewportEnter={() => setOn(i)}>
        <Up><span className={pill}>{num(i)}</span><h2 className="mt-3 text-3xl font-bold md:text-4xl">{h}</h2><p className="mb-6 mt-2 max-w-xl text-lg text-muted-foreground">{p}</p><Shot flat name={img} alt={`DineOS ${h} screen`} /></Up></motion.section>)}</div>
    </div></>;
}

const USES = [["Cafes", "Guests order from the table while your counter stays free. Mark sold-out bakes in one tap."], ["Fine Dine", "A waiter approves the first order, so service stays in your team’s hands. Split bills on Growth and Pro."], ["QSRs", "Orders reach the kitchen screen without paper running between counter and cook."], ["Cloud Kitchens", "Use the menu, kitchen screen, stock and reports. Swiggy and Zomato orders are not connected yet."]];
const USE_MORE: Record<string, [string, string, string[]]> = {
  Cafes: ["menu", "Starter", ["QR menu at the table", "Sold-out switch", "Daily report"]], "Fine Dine": ["waiter", "Growth", ["Waiter approval", "Split bill", "GST billing"]],
  QSRs: ["kitchen", "Growth", ["Kitchen screen", "Repeat orders to kitchen", "UPI, cash and card records"]], "Cloud Kitchens": ["inventory", "Pro", ["Kitchen stations", "Inventory", "Reports"]]
};
function Solutions() {
  return <><Title h="Set up for how you serve" p="The same system, used differently." />
    <div className={`${wrap} grid gap-5 pb-12 md:grid-cols-2`}>{USES.map(([h, p], i) => {
      const [img, plan, list] = USE_MORE[h]; return <Up key={h} delay={(i % 2) * .1} className={`${card} overflow-hidden p-0!`}>
        <img src={`/site/${img}.jpg`} alt={`DineOS ${img} screen`} loading="lazy" className="block h-52 w-full border-b border-black/8 object-cover object-top" />
        <div className="p-6"><span className={pill}>Suggested plan: {plan}</span><h2 className="mb-2 mt-3 text-2xl font-bold">{h}</h2><p className="text-muted-foreground">{p}</p>
          <ul className="mb-0 mt-4 grid gap-1 pl-5 font-medium">{list.map((x) => <li key={x}>{x}</li>)}</ul></div></Up>;
    })}</div>
    <div className={`${wrap} pb-16`}><div className="warm flex flex-wrap items-center justify-between gap-4 rounded-3xl p-8"><h2 className="text-2xl font-bold">Not sure which fits your place?</h2><a className={btn} href="/contact">Book Demo</a></div></div></>;
}

function Faq({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return <div className="mb-3 rounded-2xl border border-white/20 bg-white/5 px-5">
    <button aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full! items-center justify-between gap-4 border-0 bg-transparent! px-0 py-4 text-left font-semibold text-white!">{q}<motion.span aria-hidden className="text-xl text-[#FFA98A]" animate={{ rotate: open ? 45 : 0 }}>+</motion.span></button>
    <AnimatePresence initial={false}>{open && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: .25 }} className="overflow-hidden"><p className="pb-4 text-white/80">{a}</p></motion.div>}</AnimatePresence>
  </div>;
}

function FaqBand({ items }: { items: string[][] }) {
  return <section className="warm py-16 md:py-20"><div className={`${wrap} grid gap-10 md:grid-cols-[5fr_7fr]`}>
    <div className="self-start md:sticky md:top-28"><span className={pill}>Support &amp; Help</span><h2 className="mt-4 text-4xl font-bold md:text-5xl">Frequently Asked <span className="text-[#FFA98A]">Questions</span></h2>
      <div className="mt-8 rounded-2xl border border-white/20 bg-white/5 p-6"><h3 className="text-lg font-bold">Still have questions?</h3><p className="mb-4 mt-1 text-white/80">Ask us on WhatsApp or send the demo form.</p>
        <a className={light} href="/contact">Contact Support</a></div></div>
    <div>{items.map(([q, a]) => <Faq key={q} q={q} a={a} />)}</div></div></section>;
}

/* Only reviews marked real reach the live site; samples show on the development server for layout. */
const REVIEWS: { who: string; text: string; real?: boolean }[] = [
  { who: "Cafe owner, Pune", text: "Guests order from the table and my counter queue stays short." },
  { who: "Family restaurant, Lucknow", text: "The waiter checks each first order, so the kitchen gets fewer mistakes." },
  { who: "QSR manager, Indore", text: "Cooks see orders on the screen instead of chasing paper slips." },
  { who: "Cloud kitchen founder, Bengaluru", text: "I can see stock running low before the evening rush." },
  { who: "Restaurant owner, Jaipur", text: "At closing time I know what came in by UPI and by cash." },
];
function Reviews() {
  const list = REVIEWS.filter((r) => r.real || import.meta.env.DEV);
  if (!list.length) return null;
  return <section className={`${wrap} py-20`}><h2 className="text-3xl font-bold md:text-5xl">Trusted by growing food businesses</h2>
    <div className="mt-8 grid gap-4 md:grid-cols-6">{list.map((r, i) => <Up key={r.who} delay={(i % 3) * .08} className={`${card} ${i < 3 ? "md:col-span-2" : "md:col-span-3"}`}>
      {!r.real && <span className={pill}>Sample preview</span>}<p className="my-4 text-lg">{r.text}</p><b className="text-sm text-muted-foreground">{r.who}</b></Up>)}</div></section>;
}

const PLANS: [string, number, number, string[]][] = [["Starter", 999, 9990, ["Up to 10 tables", "2 waiter logins", "QR menu and ordering", "Kitchen screen and daily report"]], ["Growth", 1999, 19990, ["Up to 30 tables", "Unlimited waiter logins", "GST billing and split bill", "Repeat orders straight to kitchen", "Unattended order alerts"]], ["Pro", 3499, 34990, ["Everything in Growth", "Multiple kitchen stations", "Inventory", "Multiple outlets", "WhatsApp alerts (provider setup needed)"]]];
const FAQ = [["Do guests need an app?", "No. The QR opens the menu in the phone’s browser."], ["Does it work without internet?", "No. Orders need a connection, and DineOS tells you when it is lost."], ["Do you connect to Swiggy or Zomato?", "Not yet."], ["Is WhatsApp included?", "It is on Pro, and needs your own WhatsApp provider account to be set up."], ["How do I start?", "Register your restaurant or send the demo form."]];
// Each row mirrors the plan limits and feature flags enforced by the backend (seed_plans).
const COMPARE: [string, (string | boolean)[]][] = [["Tables", ["10", "30", "Unlimited"]], ["Waiter logins", ["2", "Unlimited", "Unlimited"]],
...["QR menu and ordering", "Waiter approval", "Kitchen screen", "Sizes and add-ons", "Billing and payment records", "Sales reports", "Razorpay and webhooks (your account)"].map((x): [string, boolean[]] => [x, [true, true, true]]),
...["GST billing", "Split bill", "Repeat orders to kitchen", "Unattended order alerts"].map((x): [string, boolean[]] => [x, [false, true, true]]),
...["Multiple kitchen stations", "Inventory", "Multiple outlets", "WhatsApp alerts (needs setup)"].map((x): [string, boolean[]] => [x, [false, false, true]])];
const CUSTOM = [["Multiple outlets", "Run branches from one account on Pro."], ["Menu and table setup", "Import from Excel or CSV and add tables in bulk."], ["Your own accounts", "Connect Razorpay, WhatsApp or a webhook."], ["Talk to us directly", "Call, WhatsApp or email our team."]];
function Pricing() {
  const [yearly, setYearly] = useState(false);
  return <><div className={`${wrap} pt-10 text-center md:pt-14`}><span className={pill}>Pricing</span><h1 className="mt-4 text-4xl font-bold md:text-6xl">Plans per outlet</h1>
    <p className="mt-3 text-muted-foreground">Prices in Indian rupees. Yearly billing gives about two months free.</p>
    <div className="mt-6 inline-flex rounded-full border border-black/10 bg-white p-1">{["Monthly", "Yearly"].map((l, k) => <button key={l} aria-pressed={yearly === !!k} onClick={() => setYearly(!!k)} className={`relative rounded-full border-0 bg-transparent! px-7 font-semibold ${yearly === !!k ? "text-white!" : "text-foreground!"}`}>
      {yearly === !!k && <motion.span layoutId="pill" className="absolute inset-0 rounded-full bg-[#181615]" />}<span className="relative">{l}</span></button>)}</div></div>
    <div className={`${wrap} grid gap-5 py-10 md:grid-cols-3`}>{PLANS.map(([n, m, y, list]) => <div key={n} className={`${card} flex flex-col ${n === "Growth" ? "border-2! border-primary!" : ""}`}>
      <div className="flex items-center justify-between gap-2"><h2 className="text-xl font-bold">{n}</h2>{n === "Growth" && <span className={pill}>Most popular</span>}</div>
      <p className="my-4 text-4xl font-bold tabular-nums">₹{(yearly ? y : m).toLocaleString("en-IN")}<span className="text-base font-normal text-muted-foreground"> /{yearly ? "yr" : "mo"}</span></p>
      <a className={`${btn} mb-5 justify-center`} href="/contact">Book Demo</a><ul className="m-0 grid list-none gap-2 p-0">{list.map((x) => <li key={x} className="flex gap-2"><b aria-hidden className="text-primary">✓</b>{x}</li>)}</ul></div>)}</div>

    <section className={wrap}><div className="warm grid gap-8 rounded-[2rem] p-7 md:grid-cols-2 md:p-12">
      <div><span className={pill}>Multi-outlet &amp; custom setup</span><h2 className="mt-5 text-3xl font-bold md:text-4xl">Running several outlets?<br /><span className="text-[#FFA98A]">Let’s plan your setup.</span></h2>
        <p className="my-5 text-white/80">Tell us your outlets, tables and how you serve, and we will suggest a setup and quote.</p>
        <div className="flex flex-wrap gap-3"><a className={light} href={`mailto:${MAIL}`}>Email us</a><a className={light} href={`https://wa.me/91${PHONE}`}>WhatsApp</a><a className="inline-flex min-h-12 items-center rounded-xl border border-white/40 px-6 font-semibold text-white no-underline" href="/contact">Book Demo</a></div></div>
      <div className="grid gap-3 sm:grid-cols-2">{CUSTOM.map(([h, p]) => <Up key={h} className="rounded-2xl border border-white/20 bg-white/5 p-5"><h3 className="font-bold">{h}</h3><p className="mt-2 text-sm text-white/80">{p}</p></Up>)}</div></div></section>

    <section className={`${wrap} py-16`}><h2 className="mb-6 text-center text-3xl font-bold">Compare Full Plan Features</h2>
      <div className="overflow-hidden rounded-2xl border border-black/10 bg-white"><table className="w-full table-fixed border-collapse text-xs md:text-base">
        <thead className="bg-[#FFD6C2]"><tr><th scope="col" className="w-[40%] p-3 text-left md:p-4">Features</th>{PLANS.map(([n]) => <th scope="col" key={n} className="p-2 md:p-4">{n}</th>)}</tr></thead>
        <tbody>{COMPARE.map(([name, cells]) => <tr key={name} className="border-t border-black/8"><th scope="row" className="p-3 text-left font-medium md:px-4">{name}</th>{cells.map((c, k) => <td key={k} className="p-2 text-center tabular-nums">{c === true ? <span className="font-bold text-primary" aria-label="Included">✓</span> : c === false ? <span className="text-muted-foreground" aria-label="Not included">—</span> : c}</td>)}</tr>)}</tbody></table></div></section>
    <FaqBand items={FAQ} /></>;
}

function Contact() {
  const [state, setState] = useState<"" | "busy" | "done" | "error">("");
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setState("busy");
    const res = await fetch("/api/v1/public-leads/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) }).catch(() => null);
    setState(res?.ok ? "done" : "error");
  }
  return <><section className="warm"><div className={`${wrap} flex flex-wrap items-end justify-between gap-6 py-9 md:py-12`}>
    <div><span className={pill}>Usually replies within a few hours</span><h1 className="mt-4 text-4xl font-bold md:text-5xl">Book a demo</h1><p className="mt-2 text-white/80">Tell us about your restaurant and we will call you back.</p></div>
    <div className="flex flex-wrap gap-3"><a className={light} href={`https://wa.me/91${PHONE}`}>WhatsApp us</a><a className={light} href={`tel:+91${PHONE}`}>Call +91 {PHONE}</a></div></div></section>
    <div className={`${wrap} grid items-start gap-5 py-8 md:grid-cols-2`}>
      {state === "done" ? <p role="status" className={card}>Request received. We will contact you on the number you gave.</p> :
        <form onSubmit={send} className={`${card} grid gap-4`}>
          {[["name", "Name", 80], ["restaurant", "Restaurant name", 120], ["city", "City", 80], ["phone", "Phone / WhatsApp", 20]].map(([n, l, max]) => <label key={n} className="font-semibold">{l}<input name={String(n)} maxLength={Number(max)} type={n === "phone" ? "tel" : "text"} required /></label>)}
          <label className="font-semibold">Message (optional)<textarea name="message" rows={3} maxLength={1000} /></label>
          <button disabled={state === "busy"} className={`${btn} justify-center border-0`}>{state === "busy" ? "Sending…" : "Book Demo"}</button>
          {state === "error" && <p role="alert" className="text-void">Not sent. Check the phone number, or call or WhatsApp us.</p>}
        </form>}
      <Up delay={.1} className="grid gap-4"><div className={`${card} grid gap-4`}>{[["Phone", `+91 ${PHONE}`, `tel:+91${PHONE}`], ["WhatsApp", `+91 ${PHONE}`, `https://wa.me/91${PHONE}`], ["Email", MAIL, `mailto:${MAIL}`]].map(([k, v, h]) => <p key={k}><b className="block">{k}</b><a className="break-all text-primary" href={h}>{v}</a></p>)}</div>
        <div className="warm rounded-3xl p-6"><h2 className="mb-3 text-xl font-bold">What happens next</h2><ol className="m-0 grid list-decimal gap-2 pl-5 text-white/80"><li>We call or message you on your number.</li><li>We show you DineOS on a call or visit.</li><li>You decide whether to try it.</li></ol></div>
        <a className={`${card} block text-foreground no-underline hover:border-primary!`} href="/pricing"><b className="block">Need a multi-outlet quote? →</b><span className="text-muted-foreground">See plans and the multi-outlet option on Pricing.</span></a></Up>
    </div>
    <FaqBand items={FAQ} /></>;
}

const PAGES: Record<string, [string, () => ReactNode]> = { "/": ["Restaurant management software", Home], "/features": ["Features", Features], "/solutions": ["Solutions", Solutions], "/pricing": ["Pricing", Pricing], "/contact": ["Book a demo", Contact] };

const COLS: [string, string[][]][] = [
  ["Product", [["Features", "/features"], ["Pricing", "/pricing"], ["Book a demo", "/contact"]]],
  ["Solutions", ["Cafes", "Fine Dine", "QSRs", "Cloud Kitchens"].map((x) => [x, "/solutions"])],
  ["Contact", [[`Call +91 ${PHONE}`, `tel:+91${PHONE}`], ["WhatsApp", `https://wa.me/91${PHONE}`], ["Email us", `mailto:${MAIL}`]]],
  ["App", [["Login", "/login"], ["Open app", "/app"]]],
];
function Footer() {
  return <footer className="warm border-t border-white/15 py-12 text-sm text-white/70"><div className={`${wrap} grid grid-cols-2 gap-8 md:grid-cols-6`}>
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
