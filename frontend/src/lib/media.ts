import { useSyncExternalStore } from "react";
import type { Api } from "@/manage";

// URL/CDN override kept in this browser only; uploads go to the server and reach every device.
const EVENT = "dineos-media";
const read = (key: string) => { try { return localStorage.getItem(`media:${key}`) ?? ""; } catch { return ""; } };
export function useMediaOverride(key: string) {
  const url = useSyncExternalStore((cb) => { addEventListener(EVENT, cb); return () => removeEventListener(EVENT, cb); }, () => read(key));
  const set = (next: string) => { try { next ? localStorage.setItem(`media:${key}`, next) : localStorage.removeItem(`media:${key}`); } catch { /* storage blocked */ } dispatchEvent(new Event(EVENT)); };
  return [url, set] as const;
}

/** Storage adapter: swap this implementation for Cloudinary or S3 presigned uploads. */
export type MediaUploader = (api: Api, outlet: number, itemId: number, file: File) => Promise<{ image: string }>;
export const uploadDishImage: MediaUploader = async (api, outlet, itemId, file) => {
  // Phone photos are often over the 2 MB limit (and nginx allows 1 MB by default), so shrink them first.
  if (file.size > 900_000) file = new File([await (await fetch(await shrinkImage(file, 1400))).blob()], "photo.jpg", { type: "image/jpeg" });
  const body = new FormData();
  body.append("image", file);
  return api(`outlets/${outlet}/menu/${itemId}/image/`, body);
};

/** Shrinks a chosen photo so it fits in browser storage, and returns it as a data URL. */
export async function shrinkImage(file: File, max = 1600) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: bitmap.width * scale, height: bitmap.height * scale });
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}
