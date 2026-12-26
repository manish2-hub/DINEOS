import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { connectBluetooth, connectSerial, directPrint, printerName, upiLink } from "./printer";

const Line = ({ a, b, bold }: { a: string; b: string; bold?: boolean }) => <div className={bold ? "r-row r-bold" : "r-row"}><span>{a}</span><span>{b}</span></div>;

export default function Receipt({ r }: { r: any }) {
  const [qr, setQr] = useState("");
  const [note, setNote] = useState("");
  const [name, setName] = useState(printerName());
  useEffect(() => { setQr(""); if (r.upi_id) QRCode.toDataURL(upiLink(r), { width: 300, margin: 1 }).then(setQr); }, [r]);
  const half = Number(r.tax_percent) / 2;
  const act = (job: () => Promise<unknown>) => () => job().then(() => { setName(printerName()); setNote(""); }).catch((e) => { if (e.name !== "NotFoundError") setNote(e.message); });
  return <>
    <div className="receipt thermal">
      <p className="r-title">{r.gstin ? "GST INVOICE" : "BILL"}</p>
      <p>{r.outlet}{r.address && <><br />{r.address}</>}{r.gstin && <><br />GSTIN: {r.gstin}</>}{r.phone && <><br />Phone: {r.phone}</>}</p><hr />
      <p>Invoice No: {r.number}<br />Date: {new Date(r.created_at).toLocaleString("en-IN")}<br />Table: {r.table}{r.cashier && <><br />Cashier: {r.cashier}</>}
        {r.customer_name && <><br />Customer: {r.customer_name}</>}{r.customer_phone && <><br />Phone: {r.customer_phone}</>}{r.customer_gstin && <><br />GSTIN: {r.customer_gstin}</>}</p><hr />
      <table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amt</th></tr></thead>
        <tbody>{r.lines.map((l: any, i: number) => <tr key={i}><td>{l.name}</td><td>{l.qty}</td><td>{Number(l.price).toFixed(2)}</td><td>{Number(l.amount).toFixed(2)}</td></tr>)}</tbody></table><hr />
      <Line a="Subtotal" b={r.subtotal} />{Number(r.discount) > 0 && <Line a="Discount" b={`-${r.discount}`} />}
      {Number(r.cgst) > 0 && <><Line a={`CGST ${half}%`} b={r.cgst} /><Line a={`SGST ${half}%`} b={r.sgst} /></>}
      {Number(r.round_off) !== 0 && r.round_off && <Line a="Round Off" b={r.round_off} />}
      <Line a="Grand Total" b={`₹${r.total}`} bold /><hr />
      {qr && <><img src={qr} alt="UPI payment QR" /><p>Scan &amp; Pay<br />UPI ID: {r.upi_id}</p></>}
      <p>Thank you! Visit again.</p>
    </div>
    <div className="flex flex-col gap-2">
      <Button onClick={() => print()}>Print (installed printer)</Button>
      {name ? <Button variant="outline" onClick={act(() => directPrint(r))}>Direct print: {name}</Button> : <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={act(connectSerial)}>Connect USB/serial</Button><Button variant="outline" onClick={act(connectBluetooth)}>Connect Bluetooth</Button></div>}
      {note && <p role="alert" className="m-0 text-sm text-void">{note}</p>}
    </div>
  </>;
}
