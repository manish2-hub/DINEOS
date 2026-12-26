import { FormEvent, useState } from "react";
import type { Api } from "./manage";

const values = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)); };

export function Account({ api }: { api: Api }) {
  const [note, setNote] = useState("");
  return <section className="panel narrow"><h2>Change password</h2>
    <form className="stack" onSubmit={(e) => api("auth/password/", values(e)).then(() => setNote("Password changed.")).catch((x) => setNote(x.message))}>
      <input name="old" type="password" placeholder="Current password" required /><input name="new" type="password" minLength={8} placeholder="New password" required /><button>Change password</button></form>
    {note && <p className="note">{note}</p>}</section>;
}

export function ResetForm() {
  const [, , uid, token] = location.pathname.split("/");
  const register = location.pathname === "/register";
  const [note, setNote] = useState("");
  const path = register ? "register/" : token ? "auth/reset/confirm/" : "auth/reset/";
  const fields = register ? [["name", "Restaurant name"], ["outlet", "Outlet name"], ["email", "Owner email"], ["password", "Password"]]
    : token ? [["new", "New password"]] : [["email", "Your email"]];
  async function submit(e: FormEvent<HTMLFormElement>) {
    const body = { ...values(e), ...(token && { uid, token }) };
    const res = await fetch(`/api/v1/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) return setNote(out.detail ?? Object.values(out).flat().join(" ") ?? "Request failed.");
    setNote(register ? "Registered. You can sign in after approval." : token ? "Password changed. You can sign in now." : out.detail);
  }
  return <div className="signin"><aside><b>DineOS</b><h1>Every table. Every order.<br />One system.</h1><small>Restaurant operating system</small></aside>
    <form onSubmit={submit}><h2>{register ? "Register your restaurant" : token ? "Set a new password" : "Reset password"}</h2>
      {fields.map(([k, label]) => <input key={k} name={k} placeholder={label} aria-label={label} type={["password", "new"].includes(k) ? "password" : k === "email" ? "email" : "text"} required />)}
      <button>Continue</button>{note && <p className="note">{note}</p>}<p><a href="/">Back to sign in</a></p></form></div>;
}
