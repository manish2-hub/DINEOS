import { useEffect, useState } from "react";
import type { Api } from "./manage";

export function useServerImage(api: Api | null, path: string, key: "image" | "banner") {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true; setUrl("");
    const get = api ? api(path) : fetch(`/api/v1/${path}`).then((r) => (r.ok ? r.json() : {}));
    get.then((d: any) => live && setUrl(d[key] ?? "")).catch(() => {});
    return () => { live = false; };
  }, [api, path]);
  return [url, setUrl] as const;
}

/** Uploads to the server, so every device sees the same photo. */
export function PhotoButton({ api, path, label, done, fail }: { api: Api; path: string; label: string; done: (d: any) => void; fail: (m: string) => void }) {
  return <label className="cursor-pointer rounded-lg bg-black/60 px-3 py-2 text-xs font-semibold text-white focus-within:outline-2 focus-within:outline-white">{label}
    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const body = new FormData(); body.append("image", f); api(path, body).then(done).catch((x) => fail(x.message)); }} />
  </label>;
}
