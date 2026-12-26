import { useState } from "react";
import { dishSources } from "@/assets/mediaManifest";
import { useMediaOverride } from "@/lib/media";
import { cn } from "@/lib/utils";

const FIELDS = [["#F6EAE4", "#C85A32"], ["#EDE8DF", "#6B6560"], ["#E6EFEA", "#1F6F54"], ["#F7EBDD", "#B45309"]];

/** Photo with a drawn plate behind it: a missing or failing file never shows a broken image. */
export function Photo({ sources, label, alt = label, className }: { sources: string[]; label: string; alt?: string; className?: string }) {
  const [failed, setFailed] = useState<string[]>([]);
  const [loaded, setLoaded] = useState("");
  const src = sources.find((s) => !failed.includes(s));
  const [bg, ink] = FIELDS[[...label].reduce((n, c) => n + c.charCodeAt(0), 0) % FIELDS.length];
  return (
    <span className={cn("relative block shrink-0 overflow-hidden", className)} style={{ background: bg }} role="img" aria-label={alt}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full" aria-hidden>
        <circle cx="50" cy="50" r="34" fill="#fff" /><circle cx="50" cy="50" r="26" fill="none" stroke={ink} strokeOpacity=".35" />
        <text x="50" y="61" textAnchor="middle" fontSize="30" fontWeight="600" fill={ink}>{label.trim().charAt(0).toUpperCase()}</text>
      </svg>
      {src && <img key={src} src={src} alt="" loading="lazy" onLoad={() => setLoaded(src)} onError={() => setFailed((f) => [...f, src])}
        className={cn("absolute inset-0 h-full w-full object-cover", loaded !== src && "opacity-0")} />}
    </span>
  );
}

export function DishImage({ id, name, category, src, className }: { id?: number; name: string; category?: string; src?: string | null; className?: string }) {
  const [override] = useMediaOverride(`dish:${id ?? name}`);
  return <Photo label={name} className={className} sources={[override, src, ...dishSources({ id, name, category })].filter(Boolean) as string[]} />;
}
