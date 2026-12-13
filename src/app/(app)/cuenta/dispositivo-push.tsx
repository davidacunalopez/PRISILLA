"use client";

import { useEffect, useState, useTransition } from "react";
import { Alerta, BOTON_SECUNDARIO } from "@/components/ui";
import { claveVapid, guardarSuscripcion, quitarSuscripcion } from "@/lib/acciones/avisos";

type Estado = "cargando" | "no-soportado" | "sin-clave" | "bloqueado" | "inactivo" | "activo";

const aBytes = (b64: string) => {
  const relleno = "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob((b64 + relleno).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const esIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const instalada = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

/** Activa o desactiva las notificaciones en ESTE dispositivo (cada celular o computadora se registra por separado). */
export function DispositivoPush({ servidorListo, registrados }: { servidorListo: boolean; registrados: number }) {
  const [estado, setEstado] = useState<Estado>("cargando");
  const [error, setError] = useState("");
  const [trabajando, empezar] = useTransition();

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setEstado("no-soportado");
      if (!servidorListo) return setEstado("sin-clave");
      if (Notification.permission === "denied") return setEstado("bloqueado");
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      setEstado((await reg?.pushManager.getSubscription()) ? "activo" : "inactivo");
    })().catch(() => setEstado("no-soportado"));
  }, [servidorListo]);

  const activar = () => empezar(async () => {
    setError("");
    try {
      const permiso = await Notification.requestPermission();
      if (permiso !== "granted") { setEstado(permiso === "denied" ? "bloqueado" : "inactivo"); return; }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const clave = await claveVapid();
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aBytes(clave) });
      const j = sub.toJSON();
      const r = await guardarSuscripcion({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" }, navigator.userAgent);
      if (r.errores.length) { setError(r.errores.join(" ")); return; }
      setEstado("activo");
    } catch { setError("No se pudo activar en este dispositivo. Revise que el navegador permita notificaciones e intente de nuevo."); }
  });

  const desactivar = () => empezar(async () => {
    setError("");
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) { await quitarSuscripcion(sub.endpoint); await sub.unsubscribe(); }
    setEstado("inactivo");
  });

  const iphoneSinInstalar = estado !== "cargando" && esIphone() && !instalada();
  return (
    <div className="rounded-xl border border-line bg-surface2/50 p-4 text-sm">
      {estado === "cargando" && <p className="text-soft">Comprobando este dispositivo…</p>}
      {estado === "sin-clave" && <p className="text-soft">Las notificaciones al celular aún no están activadas en el servidor (falta configurar las claves VAPID).</p>}
      {estado === "no-soportado" && <p className="text-soft">Este navegador no admite notificaciones. {esIphone() ? "En iPhone hay que instalar la app (Compartir → Agregar a pantalla de inicio) y abrirla desde el ícono." : "Pruebe con Chrome, Edge o Safari actualizado."}</p>}
      {estado === "bloqueado" && <p className="text-amber-700 dark:text-amber-300">Las notificaciones están bloqueadas para este sitio. Permítalas desde los ajustes del navegador (el candado junto a la dirección) y recargue la página.</p>}
      {(estado === "inactivo" || estado === "activo") && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className={estado === "activo" ? "font-medium text-emerald-700 dark:text-emerald-400" : "text-soft"}>
            {estado === "activo" ? "Este dispositivo recibe los avisos." : "Este dispositivo todavía no recibe avisos."}
            {registrados > 0 && <span className="ml-1 font-normal text-soft">({registrados} {registrados === 1 ? "dispositivo registrado" : "dispositivos registrados"} en total)</span>}
          </p>
          {estado === "activo"
            ? <button type="button" onClick={desactivar} disabled={trabajando} className={BOTON_SECUNDARIO}>Desactivar en este dispositivo</button>
            : <button type="button" onClick={activar} disabled={trabajando} className="inline-flex items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-[rgb(var(--c-primary-ink))] disabled:opacity-60">{trabajando ? "Activando…" : "Activar en este dispositivo"}</button>}
        </div>
      )}
      {iphoneSinInstalar && estado !== "no-soportado" && <p className="mt-2 text-xs text-soft">En iPhone solo funciona con la app instalada: Compartir → Agregar a pantalla de inicio, y abrirla desde ese ícono.</p>}
      {error && <div className="mt-3"><Alerta variante="danger" mensaje={error} /></div>}
    </div>
  );
}
