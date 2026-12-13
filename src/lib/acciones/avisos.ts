"use server";

import { revalidatePath } from "next/cache";
import { camiones, gastos, leerConfig, seguros, viajes } from "@/lib/db/repo";
import { crearCliente } from "@/lib/supabase/servidor";
import { leerPrefsDeAvisos } from "@/lib/db/avisos";
import { prefsDeFormulario, seccionesDelDia, type SeccionAviso } from "@/lib/logica/avisos";
import { hoyIso, mostrarFecha } from "@/lib/logica/fechas";
import { correoDePrueba, enviarCorreo, estadoCorreo } from "@/lib/servicios/notificaciones";
import { claveVapidPublica, enviarPush, pushListo } from "@/lib/servicios/push";
import { exigirPerfil, type Estado } from "./util";

const prefsDe = leerPrefsDeAvisos;

export async function guardarPreferencias(_p: Estado, f: FormData): Promise<Estado> {
  const perfil = await exigirPerfil();
  const { prefs, errores } = prefsDeFormulario((n) => String(f.get(n) ?? ""), (n) => f.get(n) === "on");
  if (errores.length) return { errores };
  const sb = await crearCliente();
  const { error } = await sb.from("preferencias_avisos").upsert({ correo: perfil.correo, valor: prefs, actualizado_en: new Date().toISOString() }, { onConflict: "correo" });
  if (error) return { errores: ["No se pudieron guardar las preferencias. Intente de nuevo."] };
  revalidatePath("/cuenta");
  return { errores: [], ok: "Preferencias de avisos guardadas." };
}

// ------------------------------------------------------------------ celular (push)

export async function claveVapid(): Promise<string> { await exigirPerfil(); return claveVapidPublica(); }

export async function guardarSuscripcion(s: { endpoint: string; p256dh: string; auth: string }, agente: string): Promise<Estado> {
  const perfil = await exigirPerfil();
  if (!/^https:\/\//.test(s.endpoint) || !s.p256dh || !s.auth) return { errores: ["La suscripción del celular no es válida."] };
  const sb = await crearCliente();
  const { error } = await sb.from("suscripciones_push").upsert({ endpoint: s.endpoint, correo: perfil.correo, p256dh: s.p256dh, auth: s.auth, agente: agente.slice(0, 200) }, { onConflict: "endpoint" });
  if (error) return { errores: ["No se pudo registrar este dispositivo. Intente de nuevo."] };
  revalidatePath("/cuenta");
  return { errores: [], ok: "Este dispositivo recibirá los avisos." };
}

export async function quitarSuscripcion(endpoint: string): Promise<Estado> {
  const perfil = await exigirPerfil();
  const sb = await crearCliente();
  await sb.from("suscripciones_push").delete().eq("endpoint", endpoint).eq("correo", perfil.correo);
  revalidatePath("/cuenta");
  return { errores: [], ok: "Este dispositivo ya no recibirá avisos." };
}

// ------------------------------------------------------------------ prueba y vista previa

export interface VistaPreviaAvisos { secciones: Pick<SeccionAviso, "titulo" | "resumen" | "lineas">[]; hoy: string }

/** Qué avisos le tocarían hoy según lo que tiene guardado (sin enviar nada). */
export async function vistaPreviaDeHoy(): Promise<VistaPreviaAvisos> {
  const perfil = await exigirPerfil();
  const [prefs, ss, cs, vs, gs, cfg] = await Promise.all([prefsDe(perfil.correo), seguros(), camiones(), viajes(), gastos(), leerConfig()]);
  const hoy = hoyIso();
  return { hoy: mostrarFecha(hoy), secciones: seccionesDelDia({ seguros: ss, camiones: cs, viajes: vs, gastos: gs, config: cfg, hoy }, prefs).map(({ titulo, resumen, lineas }) => ({ titulo, resumen, lineas })) };
}

/** Manda una prueba real por los canales marcados (correo y/o celular). */
export async function enviarPruebaDeAvisos(): Promise<Estado> {
  const perfil = await exigirPerfil();
  const [prefs, cfg] = await Promise.all([prefsDe(perfil.correo), leerConfig()]);
  const resultados: string[] = [], errores: string[] = [];
  if (!prefs.canales.correo && !prefs.canales.push) return { errores: ["Marque al menos un canal (correo o celular) y guarde antes de probar."] };
  if (prefs.canales.correo) {
    const r = await enviarCorreo(correoDePrueba(cfg.nombre_app), [perfil.correo]);
    (r.ok ? resultados : errores).push(r.ok ? `Correo enviado a ${perfil.correo}.` : r.mensaje);
  }
  if (prefs.canales.push) {
    if (!pushListo()) errores.push("Las notificaciones al celular todavía no están activadas en el servidor (faltan las claves VAPID).");
    else {
      const sb = await crearCliente();
      const { data } = await sb.from("suscripciones_push").select("endpoint,p256dh,auth").eq("correo", perfil.correo);
      if (!data?.length) errores.push("Ningún dispositivo está registrado: pulse «Activar en este dispositivo».");
      for (const s of data ?? []) {
        const r = await enviarPush(s, { titulo: cfg.nombre_app, cuerpo: "Prueba: las notificaciones al celular funcionan.", url: "/cuenta", etiqueta: "bitacora-prueba" });
        if (r.expirada) await sb.from("suscripciones_push").delete().eq("endpoint", s.endpoint);
        (r.ok ? resultados : errores).push(r.ok ? "Notificación enviada al celular." : `Celular: ${r.expirada ? "el dispositivo ya no está registrado, actívelo de nuevo." : r.mensaje}`);
      }
    }
  }
  return errores.length ? { errores, ok: resultados.join(" ") || undefined } : { errores: [], ok: resultados.join(" ") };
}

export async function estadoDeEnvios(): Promise<{ smtpListo: boolean; pushListo: boolean }> {
  await exigirPerfil();
  return { smtpListo: estadoCorreo(await leerConfig()).smtpListo, pushListo: pushListo() };
}
