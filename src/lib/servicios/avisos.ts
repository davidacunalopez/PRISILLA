import type { Config } from "@/lib/db/tipos";
import { PREFS_POR_DEFECTO, normalizarPrefs, seccionesDelDia, type DatosAvisos, type PrefsAvisos, type SeccionAviso } from "@/lib/logica/avisos";
import { esc, marco, tablaPolizas, type Correo } from "./notificaciones";
import type { MensajePush } from "./push";

const RUTA_DE: Record<SeccionAviso["clave"], string> = { diario_rojas: "/seguros", escalonadas: "/seguros", sin_renovar: "/seguros", viajes_sin_enviar: "/viajes?enviada=no", gasolina: "/gasolina", resumen_semanal: "/" };

/** Un solo correo con todo lo que toca hoy (en vez de varios correos sueltos). */
export function correoDeAvisos(nombreApp: string, hoyTexto: string, secciones: SeccionAviso[]): Correo {
  const h3 = "margin:18px 0 6px;font-size:15px";
  const cuerpo = secciones.map((s) => `<h3 style='${h3}'>${esc(s.titulo)}</h3><p style='margin:0 0 8px;color:#57534e'>${esc(s.resumen)}</p>${s.polizas?.length ? tablaPolizas(s.polizas) : `<ul style='margin:0;padding-left:20px'>${s.lineas.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`}${s.polizas?.length && s.lineas.some((l) => !l.includes(" · ")) ? `<p style='margin:8px 0 0'>${esc(s.lineas.filter((l) => !l.includes(" · ")).join(" "))}</p>` : ""}`).join("");
  const texto = secciones.map((s) => `${s.titulo.toUpperCase()}\n${s.resumen}\n${s.lineas.map((l) => `- ${l}`).join("\n")}`).join("\n\n");
  return {
    asunto: secciones.length === 1 ? `${nombreApp}: ${secciones[0].resumen}` : `${nombreApp}: ${secciones.length} avisos de hoy`,
    texto, html: marco(nombreApp, `Avisos del ${hoyTexto}`, cuerpo),
  };
}

export function mensajePush(nombreApp: string, secciones: SeccionAviso[]): MensajePush {
  const cuerpo = secciones.map((s) => s.resumen).join(" · ");
  return { titulo: nombreApp, cuerpo: cuerpo.length > 170 ? `${cuerpo.slice(0, 167)}…` : cuerpo, url: secciones.length === 1 ? RUTA_DE[secciones[0].clave] : "/", etiqueta: "bitacora-avisos" };
}

export interface DestinatarioAvisos { correo: string; nombre: string; prefs: PrefsAvisos; extra?: boolean }
export interface EnvioPreparado { correo: string; nombre: string; prefs: PrefsAvisos; secciones: SeccionAviso[]; mail: Correo; push: MensajePush }

/** Decide, para cada persona, qué avisos le tocan hoy y arma sus mensajes. Quien no tiene novedades no recibe nada. */
export function prepararEnvios(d: DatosAvisos, destinatarios: DestinatarioAvisos[], hoyTexto: string): EnvioPreparado[] {
  const out: EnvioPreparado[] = [];
  for (const r of destinatarios) {
    const secciones = seccionesDelDia(d, r.prefs);
    if (!secciones.length) continue;
    out.push({ correo: r.correo, nombre: r.nombre, prefs: r.prefs, secciones, mail: correoDeAvisos(d.config.nombre_app, hoyTexto, secciones), push: mensajePush(d.config.nombre_app, secciones) });
  }
  return out;
}

/** Quienes reciben correo pero no tienen cuenta (la lista vieja de Configuración) siguen con el aviso diario y el resumen semanal. */
export function prefsDeCorreoExterno(cfg: Pick<Config, "alerta_diaria" | "resumen_semanal">): PrefsAvisos {
  const p = normalizarPrefs({});
  return { ...p, canales: { correo: true, push: false }, diario_rojas: { activo: cfg.alerta_diaria !== false }, sin_renovar: { activo: cfg.alerta_diaria !== false, cada: 1 }, escalonadas: { ...p.escalonadas, activo: false }, viajes_sin_enviar: { ...p.viajes_sin_enviar, activo: false }, gasolina: { ...p.gasolina, activo: false }, resumen_semanal: { activo: cfg.resumen_semanal !== false } };
}
export { PREFS_POR_DEFECTO };
