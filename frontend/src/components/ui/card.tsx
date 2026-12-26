import { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";
export function Card({ className, ...p }: HTMLAttributes<HTMLElement>) {
  return <section className={cn("rounded-xl border border-border bg-card p-4 sm:p-5", className)} {...p} />;
}
