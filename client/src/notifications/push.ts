/**
 * Notifications of the device (FR-53) with Web Push: the browser subscribes at its push service with the public key of
 * the server; the server sends the notifications there and the service worker shows them (public/push-handler.js),
 * also when the app is closed. On iPhones only in the app added to the home screen (decision 15).
 */
import { api } from '../lib/http'

export type PushState = 'unsupported' | 'denied' | 'off' | 'on'

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

async function registration(): Promise<ServiceWorkerRegistration> {
  // the service worker of the PWA (vite-plugin-pwa); it may still be starting
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('The app is not fully installed yet. Reload the page and try again.')), 10000),
  )
  return Promise.race([navigator.serviceWorker.ready, timeout])
}

/** Whether this browser sends the notifications to this device now. */
export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = reg ? await reg.pushManager.getSubscription() : null
  return sub && Notification.permission === 'granted' ? 'on' : 'off'
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64url.length % 4)) % 4)
  const raw = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** Asks for the permission, subscribes and tells the server. */
export async function turnPushOn(publicKey: string): Promise<PushState> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  const reg = await registration()
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }))
  await api('/api/notifications/push-subscription', { method: 'POST', body: sub.toJSON() })
  return 'on'
}

export async function turnPushOff(): Promise<PushState> {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = reg ? await reg.pushManager.getSubscription() : null
  if (sub) {
    await api('/api/notifications/push-subscription', { method: 'DELETE', body: { endpoint: sub.endpoint } })
    await sub.unsubscribe()
  }
  return 'off'
}
