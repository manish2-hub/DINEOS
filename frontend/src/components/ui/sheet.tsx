import { ReactNode } from "react";
import { Button } from "./button";

/** Bottom sheet on phones, centred dialog on larger screens. */
export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center" onKeyDown={(e) => e.key === "Escape" && close()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl bg-card text-foreground sm:rounded-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-border p-4"><b className="text-lg">{title}</b><Button autoFocus variant="outline" size="sm" onClick={close}>Close</Button></div>
        <div className="flex flex-col gap-3 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}
