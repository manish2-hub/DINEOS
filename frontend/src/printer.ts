// Direct ESC/POS printing for 80mm thermal printers over Web Serial or Web Bluetooth (Chrome and Edge).
type Send = (bytes: Uint8Array) => Promise<void>;
let link: { name: string; send: Send } | null = null;
export const printerName = () => link?.name ?? "";

export async function connectSerial() {
  const nav = navigator as any;
  if (!nav.serial) throw new Error("This browser cannot open a serial printer. Use Chrome or Edge on a computer.");
  const port = await nav.serial.requestPort();
  await port.open({ baudRate: 9600 });
  link = { name: "USB/serial printer", send: async (b) => { const w = port.writable.getWriter(); try { await w.write(b); } finally { w.releaseLock(); } } };
}

export async function connectBluetooth() {
  const nav = navigator as any;
  if (!nav.bluetooth) throw new Error("This browser has no Bluetooth printing. Use Chrome on Android or a computer.");
  const service = "000018f0-0000-1000-8000-00805f9b34fb";
  const device = await nav.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: [service] });
  const server = await device.gatt.connect();
  const ch = await (await server.getPrimaryService(service)).getCharacteristic("00002af1-0000-1000-8000-00805f9b34fb");
  link = { name: device.name || "Bluetooth printer", send: async (b) => { for (let i = 0; i < b.length; i += 180) await ch.writeValue(b.slice(i, i + 180)); } };
}

const W = 48;
// thermal code pages have no rupee sign or Devanagari
const plain = (t: unknown) => String(t ?? "").replace(/₹/g, "Rs.").replace(/[^\x20-\x7e]/g, "?");
const pair = (a: string, b: string) => plain(a).slice(0, W - b.length - 1).padEnd(W - b.length) + b;

export function escpos(r: any) {
  const out: number[] = [];
  const cmd = (...n: number[]) => out.push(...n);
  const line = (t = "") => { for (const c of plain(t)) out.push(c.charCodeAt(0)); out.push(10); };
  const rule = () => line("-".repeat(W));
  cmd(27, 64, 27, 97, 1, 27, 69, 1); line(r.gstin ? "TAX INVOICE" : "BILL"); line(r.outlet); cmd(27, 69, 0);
  if (r.address) line(r.address);
  if (r.gstin) line("GSTIN: " + r.gstin);
  if (r.phone) line("Phone: " + r.phone);
  cmd(27, 97, 0); rule();
  line("Invoice No: " + r.number); line("Date: " + new Date(r.created_at).toLocaleString("en-IN")); line("Table: " + r.table);
  if (r.cashier) line("Cashier: " + r.cashier);
  if (r.customer_name) line("Customer: " + r.customer_name);
  if (r.customer_phone) line("Phone: " + r.customer_phone);
  if (r.customer_gstin) line("GSTIN: " + r.customer_gstin);
  rule(); line("Item".padEnd(26) + "Qty".padStart(4) + "Rate".padStart(8) + "Amt".padStart(10)); rule();
  for (const l of r.lines) {
    const name = plain(l.name);
    line(name.slice(0, 26).padEnd(26) + String(l.qty).padStart(4) + Number(l.price).toFixed(2).padStart(8) + Number(l.amount).toFixed(2).padStart(10));
    for (let i = 26; i < name.length; i += 26) line(name.slice(i, i + 26));
  }
  rule(); line(pair("Subtotal", r.subtotal)); if (Number(r.discount)) line(pair("Discount", "-" + r.discount));
  if (Number(r.cgst)) { const h = Number(r.tax_percent) / 2; line(pair(`CGST ${h}%`, r.cgst)); line(pair(`SGST ${h}%`, r.sgst)); }
  if (Number(r.round_off)) line(pair("Round Off", r.round_off));
  cmd(27, 69, 1); line(pair("GRAND TOTAL", "Rs." + r.total)); cmd(27, 69, 0); rule();
  cmd(27, 97, 1);
  if (r.upi_id) {
    const data = Array.from(new TextEncoder().encode(upiLink(r)));
    const n = data.length + 3;
    cmd(29, 40, 107, 4, 0, 49, 65, 50, 0, 29, 40, 107, 3, 0, 49, 67, 6, 29, 40, 107, 3, 0, 49, 69, 48);
    cmd(29, 40, 107, n % 256, Math.floor(n / 256), 49, 80, 48, ...data, 29, 40, 107, 3, 0, 49, 81, 48);
    line("Scan & Pay: " + r.upi_id);
  }
  line("Thank you! Visit again."); cmd(10, 10, 10, 29, 86, 66, 0);
  return new Uint8Array(out);
}
export const upiLink = (r: any) => `upi://pay?pa=${encodeURIComponent(r.upi_id)}&pn=${encodeURIComponent(r.outlet)}&am=${Number(r.total).toFixed(2)}&cu=INR&tn=${encodeURIComponent(r.number)}`;
export async function directPrint(receipt: any) {
  if (!link) throw new Error("Connect a printer first.");
  await link.send(escpos(receipt));
}
