import { useEffect, useRef } from "react";

const EVENT = "dineos-live";
/** Calls reload when the server says this outlet changed. Screens keep polling as a fallback. */
export function useLive(reload: () => unknown) {
  const latest = useRef(reload);
  latest.current = reload;
  useEffect(() => { const run = () => { latest.current(); }; addEventListener(EVENT, run); return () => removeEventListener(EVENT, run); }, []);
}

export function connectLive(outlet: number, token: () => Promise<string>) {
  let socket: WebSocket | undefined, timer: number | undefined, stopped = false, wait = 1000;
  const open = async () => {
    try {
      const access = await token();
      if (stopped) return;
      socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/live/`);
      socket.onopen = () => socket!.send(JSON.stringify({ token: access, outlet }));
      socket.onmessage = () => { wait = 1000; dispatchEvent(new Event(EVENT)); };
      socket.onclose = retry;
    } catch { retry(); }
  };
  const retry = () => { if (!stopped) { timer = window.setTimeout(open, wait); wait = Math.min(wait * 2, 30000); } };
  open();
  return () => { stopped = true; clearTimeout(timer); socket?.close(); };
}
