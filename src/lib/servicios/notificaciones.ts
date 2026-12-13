import nodemailer from "nodemailer";
import type { Camion, Config, Gasto, Seguro, Viaje } from "@/lib/db/tipos";
import { resumenAlertas, type SeguroAlerta } from "@/lib/logica/alertas";
import { aIso, diaDeSemana, hoyIso, mostrarFecha, sumarDias } from "@/lib/logica/fechas";
import { aNumero, formatoCRC, formatoUSD, pluralizar } from "@/lib/logica/formato";
import { esEnviado, fechaDe } from "@/lib/logica/viajes";

export interface Correo { asunto: string; texto: string; html: string }
export interface DatosAviso { seguros: Seguro[]; camiones: Camion[]; viajes: Viaje[]; gastos: Gasto[]; config: Config; hoy: string }

export const esc = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const enlaceApp = () => (process.env.APP_URL?.trim() || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")).replace(/\/$/, "");

export function marco(nombreApp: string, titulo: string, cuerpo: string): string {
  const url = enlaceApp();
  const boton = url ? `<p style='margin:24px 0 0'><a href='${esc(url)}' style='background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600'>Abrir la aplicación</a></p>` : "";
  return `<div style='font-family:Arial,Helvetica,sans-serif;color:#1c1917;max-width:680px'><h2 style='margin:0 0 4px'>${esc(nombreApp)}</h2><p style='margin:0 0 20px;color:#78716c'>${esc(titulo)}</p>${cuerpo}${boton}<p style='color:#a8a29e;font-size:12px;margin-top:28px'>Correo automático de ${esc(nombreApp)}. No responder.</p></div>`;
}

export function tablaPolizas(items: SeguroAlerta[]): string {
  const colores: Record<string, string> = { rojo: "#b42318", amarillo: "#b45309", verde: "#1b7a4e" };
  const celda = "padding:8px;border-bottom:1px solid #eee";
  const cab = "text-align:left;padding:8px;border-bottom:2px solid #1c1917";
  const filas = items.map((s) => `<tr><td style='${celda}'>${esc(s.placa)}</td><td style='${celda}'>${esc(s.tiposeguro)}</td><td style='${celda}'>${esc(s.aseguradora)}</td><td style='${celda}'>${esc(s.fecha_fin_txt)}</td><td style='${celda};color:${colores[s.semaforo] ?? "#444"};font-weight:600'>${esc(s.urgencia)}</td></tr>`).join("");
  return `<table style='border-collapse:collapse;width:100%'><thead><tr>${["Camión", "Tipo", "Aseguradora", "Vence", "Estado"].map((t) => `<th style='${cab}'>${t}</th>`).join("")}</tr></thead><tbody>${filas}</tbody></table>`;
}
const lineaPoliza = (s: SeguroAlerta) => `- ${s.placa} | ${s.tiposeguro} | ${s.aseguradora || "—"} | vence ${s.fecha_fin_txt} | ${s.urgencia}`;
const plural = (n: number, a: string, b: string) => (n === 1 ? a : b);

/** Aviso diario: pólizas rojas (en el umbral rojo o vencidas). Devuelve null si no hay ninguna. */
export function avisoDiario(d: DatosAviso): Correo | null {
  if (d.config.alerta_diaria === false) return null;
  const rojos = resumenAlertas(d.seguros, d.camiones, d.config, d.hoy).rojos;
  if (!rojos.length) return null;
  const vencidas = rojos.filter((s) => s.dias !== null && s.dias < 0).length;
  const intro = `Pólizas activas que vencen en ${d.config.umbral_rojo_dias} días o menos${vencidas ? ` (${vencidas} ya vencida${vencidas === 1 ? "" : "s"})` : ""}:`;
  return {
    asunto: `${d.config.nombre_app}: ${rojos.length} póliza${plural(rojos.length, "", "s")} por vencer o vencida${plural(rojos.length, "", "s")}`,
    texto: `${intro}\n${rojos.map(lineaPoliza).join("\n")}`,
    html: marco(d.config.nombre_app, "Aviso de seguros", `<p>${esc(intro)}</p>${tablaPolizas(rojos)}`),
  };
}

const dinero = (t: Record<string, number>) => [t.CRC ? formatoCRC(t.CRC) : "", t.USD ? formatoUSD(t.USD) : ""].filter(Boolean).join(" y ") || "sin montos";

/** Resumen del lunes: pólizas por vencer, viajes sin enviar a la contadora y cierre de la semana anterior. */
export function resumenSemanal(d: DatosAviso): Correo | null {
  if (d.config.resumen_semanal === false) return null;
  const { rojos, amarillos } = resumenAlertas(d.seguros, d.camiones, d.config, d.hoy);
  const porVencer = [...rojos, ...amarillos];
  const pendientes = d.viajes.filter((v) => !esEnviado(v));
  const totales: Record<string, number> = {};
  for (const v of pendientes) { const m = v.moneda || "CRC"; totales[m] = (totales[m] ?? 0) + aNumero(v.precio); }
  const fechas = pendientes.map((v) => fechaDe(v)).filter((f): f is string => !!f).sort();
  const inicio = sumarDias(d.hoy, -(diaDeSemana(d.hoy) + 7)), fin = sumarDias(inicio, 6);
  const enRango = (f: string | null) => !!f && f >= inicio && f <= fin;
  const viajesPasados = d.viajes.filter((v) => enRango(fechaDe(v))).length;
  const gasolina = d.gastos.filter((g) => enRango(aIso(g.fecha))).reduce((s, g) => s + aNumero(g.montototal), 0);

  const umbral = d.config.umbral_amarillo_dias;
  const polizas = porVencer.length ? `${pluralizar(porVencer.length, "póliza vence", "pólizas vencen")} en ${umbral} días o menos (o ya venció).` : `Ninguna póliza vence en los próximos ${umbral} días.`;
  const viajes = pendientes.length ? `${pluralizar(pendientes.length, "viaje", "viajes")} sin enviar a la contadora (${dinero(totales)})${fechas.length ? `, el más antiguo del ${mostrarFecha(fechas[0])}` : ""}. El corte es hoy a mediodía.` : "No hay viajes pendientes de enviar a la contadora.";
  const pasada = `Del ${mostrarFecha(inicio)} al ${mostrarFecha(fin)}: ${pluralizar(viajesPasados, "viaje registrado", "viajes registrados")}${gasolina ? ` y ${formatoCRC(gasolina)} en gasolina.` : " y sin gasto de gasolina registrado."}`;
  const texto = ["RESUMEN SEMANAL", "", "Seguros", polizas, ...porVencer.map(lineaPoliza), "", "Bitácora", viajes, "", "Semana anterior", pasada].join("\n");
  const h3 = "margin:18px 0 6px;font-size:15px";
  const cuerpo = `<h3 style='${h3}'>Seguros</h3><p style='margin:0 0 10px'>${esc(polizas)}</p>${porVencer.length ? tablaPolizas(porVencer) : ""}<h3 style='${h3}'>Bitácora</h3><p style='margin:0'>${esc(viajes)}</p><h3 style='${h3}'>Semana anterior</h3><p style='margin:0'>${esc(pasada)}</p>`;
  return { asunto: `${d.config.nombre_app}: resumen semanal`, texto, html: marco(d.config.nombre_app, `Resumen del lunes ${mostrarFecha(d.hoy)}`, cuerpo) };
}

export const correoDePrueba = (nombreApp: string): Correo => ({
  asunto: `${nombreApp}: correo de prueba`, texto: "Si usted lee esto, los avisos por correo están bien configurados.",
  html: marco(nombreApp, "Correo de prueba", "<p>Si usted lee esto, los avisos por correo están bien configurados. ✔</p>"),
});

// ------------------------------------------------------------------ envío (Gmail por SMTP)

export function ajustesSmtp() {
  return {
    host: (process.env.SMTP_HOST || "smtp.gmail.com").trim(), puerto: Number(process.env.SMTP_PORT) || 587,
    usuario: (process.env.SMTP_USER ?? "").trim(), clave: (process.env.SMTP_PASSWORD ?? "").trim(),
    desde: (process.env.ALERT_EMAIL_FROM || process.env.SMTP_USER || "").trim(), respaldo: (process.env.ALERT_EMAIL_TO ?? "").trim(),
  };
}

export const listaDeCorreos = (t: string) => [...new Set(t.split(/[\n,;]+/).map((c) => c.trim().toLowerCase()).filter(Boolean))];
const CORREO = /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/;
export const erroresDeCorreos = (c: string[]) => [...c.filter((x) => !CORREO.test(x)).map((x) => `«${x}» no es un correo válido.`), ...(c.length > 10 ? ["Puede registrar hasta 10 correos para los avisos."] : [])];
export const destinatarios = (cfg: Config) => (cfg.correos_alerta?.length ? cfg.correos_alerta : listaDeCorreos(ajustesSmtp().respaldo));

export function estadoCorreo(cfg: Config) {
  const a = ajustesSmtp();
  return { smtpListo: !!(a.usuario && a.clave), remitente: a.desde, destinatarios: destinatarios(cfg), cronListo: !!process.env.CRON_SECRET?.trim() && !!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() };
}

export async function enviarCorreo(c: Correo, para: string[]): Promise<{ ok: boolean; mensaje: string; enviados: number }> {
  const a = ajustesSmtp();
  if (!a.usuario || !a.clave) return { ok: false, enviados: 0, mensaje: "Faltan SMTP_USER y SMTP_PASSWORD (contraseña de aplicación de Google) en las variables de entorno." };
  if (!para.length) return { ok: false, enviados: 0, mensaje: "No hay correos de destino: agréguelos en Configuración → Notificaciones por correo." };
  try {
    const t = nodemailer.createTransport({ host: a.host, port: a.puerto, secure: a.puerto === 465, auth: { user: a.usuario, pass: a.clave }, connectionTimeout: 20_000, socketTimeout: 20_000 });
    await t.sendMail({ from: a.desde || a.usuario, to: para.join(", "), subject: c.asunto, text: c.texto, html: c.html });
    return { ok: true, enviados: para.length, mensaje: `Correo enviado a ${para.join(", ")}.` };
  } catch (e) {
    const err = e as { code?: string; responseCode?: number; message?: string };
    if (err.code === "EAUTH" || err.responseCode === 535) return { ok: false, enviados: 0, mensaje: "Google rechazó el usuario o la contraseña de aplicación (SMTP_USER / SMTP_PASSWORD)." };
    return { ok: false, enviados: 0, mensaje: `No se pudo enviar el correo: ${err.message ?? "error desconocido"}` };
  }
}

/** Una sola tarea diaria: reparte a cada persona lo que le toca hoy (diario, anticipado, viajes, gasolina y, los lunes, el resumen). */
export const TAREAS = ["diaria"] as const;
export type Tarea = (typeof TAREAS)[number];
export const hoyDeLaTarea = () => hoyIso();
