import * as webpushModulo from "web-push";

// web-push es CommonJS: según el empaquetador sus funciones llegan en el módulo o en `default`.
const webpush = ((webpushModulo as unknown as { default?: typeof webpushModulo }).default ?? webpushModulo) as typeof webpushModulo;

export interface SuscripcionPush { endpoint: string; p256dh: string; auth: string }
export interface MensajePush { titulo: string; cuerpo: string; url?: string; etiqueta?: string }

export const claveVapidPublica = () => (process.env.VAPID_PUBLIC_KEY ?? "").trim();
export const pushListo = () => !!claveVapidPublica() && !!(process.env.VAPID_PRIVATE_KEY ?? "").trim();

/** Envía una notificación al celular. `expirada` indica que la suscripción ya no existe y conviene borrarla. */
export async function enviarPush(s: SuscripcionPush, m: MensajePush): Promise<{ ok: boolean; expirada: boolean; mensaje: string }> {
  if (!pushListo()) return { ok: false, expirada: false, mensaje: "Faltan VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY en las variables de entorno." };
  const asunto = (process.env.VAPID_SUBJECT || process.env.SMTP_USER || "").trim();
  try {
    webpush.setVapidDetails(asunto.startsWith("mailto:") || asunto.startsWith("http") ? asunto : `mailto:${asunto || "admin@example.com"}`, claveVapidPublica(), process.env.VAPID_PRIVATE_KEY!.trim());
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(m), { TTL: 60 * 60 * 12, urgency: "normal" });
    return { ok: true, expirada: false, mensaje: "Enviada." };
  } catch (e) {
    const err = e as { statusCode?: number; body?: string; message?: string };
    return { ok: false, expirada: err.statusCode === 404 || err.statusCode === 410, mensaje: err.body || err.message || "No se pudo enviar la notificación." };
  }
}
