import { FormEvent, useState } from "react";
import QRCode from "qrcode";
import type { Api } from "./manage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Customer details for the invoice, and a gateway payment link. */
export default function BillExtras({ api, path, paid }: { api: Api; path: string; paid: (bill: any) => void }) {
  const [note, setNote] = useState("");
  const [link, setLink] = useState<any>(null);
  const [qr, setQr] = useState("");
  const fail = (e: Error) => setNote(e.message);
  const save = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); api(`${path}customer/`, Object.fromEntries(new FormData(e.currentTarget))).then(() => setNote("Customer added to this bill.")).catch(fail); };
  const create = () => api(`${path}pay-link/`, {}).then(async (r: any) => { setLink(r); setQr(await QRCode.toDataURL(r.url, { width: 220, margin: 1 })); setNote(""); }).catch(fail);
  const check = () => api(`${path}pay-link/check/`, { id: link.id }).then((r: any) => { if (r.paid) { setLink(null); setNote("Payment confirmed and recorded."); paid(r.bill); } else setNote("Not paid yet."); }).catch(fail);
  return <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
    <details><summary className="cursor-pointer font-semibold text-primary">Customer details (optional)</summary>
      <form onSubmit={save} className="m-0 mt-2 flex flex-col gap-2"><Input name="customer_name" placeholder="Name" /><Input name="customer_phone" placeholder="Phone" /><Input name="customer_gstin" placeholder="Customer GSTIN" /><Button variant="outline">Add to bill</Button></form></details>
    <Button variant="outline" onClick={create}>Razorpay payment link</Button>
    {link && <div className="text-center"><img src={qr} alt="Payment link QR" className="mx-auto" /><a className="break-all text-primary" href={link.url} target="_blank" rel="noreferrer">{link.url}</a><Button className="mt-2 w-full" onClick={check}>Check payment</Button></div>}
    {note && <p role="status" className="m-0 text-sm">{note}</p>}
  </div>;
}
