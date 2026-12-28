import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import Customer from "./customer";
import Staff from "./staff";
import Site from "./site/Site";

const qr = location.pathname.match(/^\/q\/([^/]+)/);
createRoot(document.getElementById("root")!).render(<StrictMode>{qr ? <Customer token={qr[1]} /> : /^\/(app|login|register|reset)(\/|$)/.test(location.pathname) ? <Staff /> : <Site />}</StrictMode>);

// Orders are never queued offline: tell the person the connection is gone.
const offline = Object.assign(document.createElement("div"), { textContent: "No internet connection. Orders cannot be sent.", className: "fixed inset-x-0 top-0 z-[100] bg-void p-2 text-center font-semibold text-white" });
offline.setAttribute("role", "alert");
if (import.meta.env.PROD && "serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js"));
const network = () => (navigator.onLine ? offline.remove() : document.body.append(offline));
addEventListener("online", network); addEventListener("offline", network); network();
