import { FormEvent, useEffect, useState } from "react";
import type { Api } from "./manage";
import { DishImage } from "@/components/DishImage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";

export default function ItemEditor({ api, outlet, item, close, done }: { api: Api; outlet: number; item: any; close: () => void; done: () => void }) {
  const base = `outlets/${outlet}/`;
  const [options, setOptions] = useState<any[]>([]);
  const [stock, setStock] = useState<any[]>([]);
  const [image, setImage] = useState(item.image);
  const [message, setMessage] = useState("");
  const fail = (e: Error) => setMessage(e.message);
  useEffect(() => {
    api(`${base}menu/${item.id}/options/`).then(setOptions).catch(fail);
    api(`${base}stock/`).then(setStock).catch(() => setStock([])); // inventory is a Pro feature
  }, []);
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    api(`${base}menu/${item.id}/`, Object.fromEntries(new FormData(e.currentTarget)), "PATCH").then(() => { done(); close(); }).catch(fail);
  }
  function recipe(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    api(`${base}menu/${item.id}/recipe/`, Object.fromEntries(new FormData(form))).then(() => { setMessage("Recipe saved."); form.reset(); }).catch(fail);
  }
  return (
    <Sheet title={`Edit ${item.name}`} close={close}>
      {message && <p role="status" className="m-0 rounded-lg bg-accent p-2">{message}</p>}
      <form onSubmit={save} className="m-0 flex flex-col gap-2">
        <label className="text-sm font-medium">Name<Input name="name" defaultValue={item.name} required /></label>
        <label className="text-sm font-medium">Category<Input name="category" defaultValue={item.category} required /></label>
        <label className="text-sm font-medium">Price (₹)<Input name="price" type="number" min="0.01" step="0.01" defaultValue={item.price} required /></label>
        <Button>Save changes</Button>
      </form>
      <div className="flex items-center gap-3 border-t border-border pt-3">
        <DishImage id={item.id} name={item.name} category={item.category} src={image ? `/media/${image}` : null} className="size-16 rounded-lg" />
        {image ? <Button variant="outline" size="sm" onClick={() => api(`${base}menu/${item.id}/image/`, undefined, "DELETE").then(() => { setImage(""); done(); }).catch(fail)}>Remove uploaded photo</Button> : <span className="text-sm text-muted-foreground">No uploaded photo.</span>}
      </div>
      {!!options.length && <div className="border-t border-border pt-3"><b>Sizes and add-ons</b>{options.map((o) => <div key={o.id} className="flex items-center justify-between py-1"><span>{o.name} (+₹{o.price}){!o.active && " · hidden"}</span>
        <Button size="sm" variant="outline" onClick={() => api(`${base}options/${o.id}/`, { active: !o.active }, "PATCH").then(() => api(`${base}menu/${item.id}/options/`)).then((list) => { setOptions(list); done(); }).catch(fail)}>{o.active ? "Hide" : "Show"}</Button></div>)}</div>}
      {!!stock.length && <form onSubmit={recipe} className="m-0 flex flex-col gap-2 border-t border-border pt-3"><b>Recipe: stock used per plate</b>
        <select name="stock" required aria-label="Ingredient" className="min-h-11 rounded-lg border border-border bg-card px-3">{stock.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}</select>
        <Input name="qty" type="number" min="0.001" step="0.001" placeholder="Quantity" required /><Button variant="outline">Save ingredient</Button></form>}
    </Sheet>
  );
}
