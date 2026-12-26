import { FormEvent } from "react";
import { Photo } from "@/components/DishImage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { heroes } from "@/assets/mediaManifest";
import { useServerImage } from "./photos";

export default function Login({ onSubmit, error }: { onSubmit: (e: FormEvent<HTMLFormElement>) => void; error: string }) {
  const [hero] = useServerImage(null, "site/login-photo/", "image");
  return (
    <div className="grid min-h-dvh grid-rows-[220px_1fr] bg-background text-foreground lg:grid-cols-[1.25fr_1fr] lg:grid-rows-1">
      <div className="relative bg-sidebar">
        <Photo sources={[hero, ...heroes.login_hero].filter(Boolean)} label="DineOS" alt="Restaurant dining room" className="absolute! inset-0" />
        <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/80 to-transparent p-6 text-white lg:p-12">
          <p className="m-0 text-3xl font-bold tracking-tight lg:text-5xl">DineOS</p>
          <p className="mb-0 mt-2 max-w-sm text-white/85">QR ordering, the kitchen screen and GST billing for your restaurant.</p>
        </div>
      </div>
      <form onSubmit={onSubmit} className="m-auto flex w-full max-w-sm flex-col gap-4 px-6 py-10">
        <h1 className="m-0 text-2xl font-semibold">Staff sign in</h1>
        <label className="grid gap-1 text-sm font-medium">Email<Input name="email" type="email" autoComplete="username" required /></label>
        <label className="grid gap-1 text-sm font-medium">Password<Input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p role="alert" className="m-0 text-sm text-void">{error}</p>}
        <Button>Sign in</Button>
        <p className="m-0 flex justify-between text-sm"><a className="text-primary" href="/reset">Forgot password?</a><a className="text-primary" href="/register">Register restaurant</a></p>
      </form>
    </div>
  );
}
