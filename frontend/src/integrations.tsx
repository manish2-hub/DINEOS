import { FormEvent, useEffect, useState } from "react";
import type { Api } from "./manage";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const INFO: Record<string, [string, string]> = {
  webhook: ["Webhook", "DineOS sends new orders, order updates and payments to your URL."],
  whatsapp: ["WhatsApp Business", "New order alerts. Needs a Meta Cloud API account and an approved template."],
  razorpay: ["Razorpay", "Create a payment link on the bill and confirm the money before it is recorded."],
  smtp: ["Email (SMTP)", "Used for password reset mails."],
};
const LABEL: Record<string, string> = { url: "Your URL (https)", secret: "Signing secret (blank = create one)", phone_id: "Phone number ID", template: "Template name", token: "Access token", key_id: "Key ID", key_secret: "Key secret", host: "SMTP host", port: "Port (587)", username: "Username", password: "Password", from_email: "From email" };

export default function Integrations({ api, base }: { api: Api; base: string }) {
  const [items, setItems] = useState<any[]>([]);
  const [note, setNote] = useState<Record<string, string>>({});
  const say = (k: string, text: string) => setNote((n) => ({ ...n, [k]: text }));
  const load = () => api(base).then(setItems).catch((e) => say("page", e.message));
  useEffect(() => { load(); }, [base]);
  function save(e: FormEvent<HTMLFormElement>, kind: string) {
    e.preventDefault(); const form = e.currentTarget;
    api(`${base}${kind}/`, Object.fromEntries(new FormData(form))).then((r: any) => { setItems(r.items); form.reset();
      say(kind, r.webhook_secret ? `Saved. Copy this signing secret now, it is not shown again: ${r.webhook_secret}` : "Saved. Press Test to check it."); }).catch((x) => say(kind, x.message));
  }
  const check = (kind: string) => { say(kind, "Testing…"); api(`${base}${kind}/test/`, {}).then((r: any) => { say(kind, r.ok ? "Connection works." : r.error); load(); }).catch((x) => say(kind, x.message)); };
  return <div className="grid items-start gap-4 lg:grid-cols-2">
    {note.page && <p role="alert" className="m-0 text-void">{note.page}</p>}
    {items.map((i) => <Card key={i.kind}>
      <div className="flex items-center justify-between gap-2"><h2 className="m-0 text-base font-semibold">{INFO[i.kind][0]}</h2>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${i.last_status === "failed" ? "bg-void/10 text-void" : i.connected ? "bg-paid/10 text-paid" : "bg-line text-muted"}`}>{i.last_status === "failed" ? "Failed" : i.last_status === "ok" ? "Working" : i.connected ? "Saved, not tested" : "Not connected"}</span></div>
      <p className="mt-1 text-sm text-muted-foreground">{INFO[i.kind][1]}</p>
      <form key={JSON.stringify(i.config)} onSubmit={(e) => save(e, i.kind)} className="m-0 flex flex-col gap-2">
        {[...i.fields, ...i.secret_fields].map((f: string) => { const hidden = i.secret_fields.includes(f); return <label key={f} className="text-sm font-medium">{LABEL[f]}
          <Input name={f} type={hidden ? "password" : "text"} autoComplete="off" defaultValue={hidden ? "" : i.config[f] ?? ""} placeholder={hidden && i.connected ? "Saved. Type only to change it" : ""} /></label>; })}
        <div className="flex flex-wrap gap-2"><Button>Save</Button>
          {i.connected && <><Button type="button" variant="outline" onClick={() => check(i.kind)}>Test</Button>
            <Button type="button" variant="outline" className="text-void" onClick={() => confirm("Disconnect?") && api(`${base}${i.kind}/`, undefined, "DELETE").then((r: any) => { setItems(r); say(i.kind, "Disconnected."); })}>Disconnect</Button></>}</div>
      </form>
      {(note[i.kind] || i.last_error) && <p role="status" className="mb-0 mt-2 break-all rounded-lg border border-line bg-canvas p-2 text-ink text-sm">{note[i.kind] || i.last_error}</p>}
    </Card>)}
  </div>;
}
