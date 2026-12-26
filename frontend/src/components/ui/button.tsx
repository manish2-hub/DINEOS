import { ButtonHTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
const variants = cva("m-0 inline-flex w-auto items-center justify-center gap-2 rounded-lg px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60", {
  variants: { variant: { default: "bg-primary text-primary-foreground hover:brightness-105", outline: "border border-border bg-card text-foreground hover:bg-accent" }, size: { default: "min-h-11", sm: "min-h-9 text-sm" } },
  defaultVariants: { variant: "default", size: "default" },
});
export function Button({ className, variant, size, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof variants>) {
  return <button className={cn(variants({ variant, size }), className)} {...p} />;
}
