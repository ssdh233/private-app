"use client";

import { supabase } from "@/lib/supabase";
import { callRss } from "./use-rss";

export type PushState =
  | "checking"
  | "unsupported" // no Push API (iPhone: only in the app added to the home screen)
  | "no-sw" // service worker not registered (dev server)
  | "denied"
  | "off"
  | "on";

const b64ToBytes = (b64: string) => {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

const registration = async () =>
  "serviceWorker" in navigator ? ((await navigator.serviceWorker.getRegistration()) ?? null) : null;

/** Stores the subscription so the Edge Function can push to it. */
async function save(sub: PushSubscription) {
  if (!supabase) throw new Error("Supabase が設定されていません");
  const j = sub.toJSON();
  const { error } = await supabase.from("push_subscriptions").upsert({
    endpoint: sub.endpoint,
    p256dh: j.keys?.p256dh,
    auth: j.keys?.auth,
    user_agent: navigator.userAgent,
  });
  if (error) throw new Error(error.message);
}

export async function pushState(): Promise<PushState> {
  if (!("PushManager" in window) || !("Notification" in window)) return "unsupported";
  const reg = await registration();
  if (!reg) return "no-sw";
  if (Notification.permission === "denied") return "denied";
  const sub = await reg.pushManager.getSubscription();
  if (!sub || Notification.permission !== "granted") return "off";
  // Keep the row in sync (the server drops subscriptions that expired).
  await save(sub).catch(() => {});
  return "on";
}

/** Must run from a tap (iOS asks for permission only then). */
export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";
  const reg = await registration();
  if (!reg) return "no-sw";
  const { publicKey } = await callRss<{ publicKey: string }>({ action: "vapid" });
  if (!publicKey) throw new Error("サーバーに VAPID 鍵が設定されていません");
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }));
  await save(sub);
  return "on";
}

export async function disablePush(): Promise<PushState> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (sub) {
    await supabase?.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe();
  }
  return "off";
}

export const testPush = () => callRss<{ sent: number }>({ action: "test-push" });
