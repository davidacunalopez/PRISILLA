"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { guardarConfig, leerConfig } from "@/lib/db/repo";
import { CONFIG_POR_DEFECTO } from "@/lib/db/tipos";
import { correoDePrueba, destinatarios, enviarCorreo, erroresDeCorreos, listaDeCorreos } from "@/lib/servicios/notificaciones";
import { exigirAdmin, exigirPerfil, texto, type Estado } from "./util";

const lineas = (t: string, maximo: number) => { const vistas = new Set<string>(); const out: string[] = []; for (const l of t.split(/\r?\n/)) { const v = l.trim(); if (v && !vistas.has(v.toLowerCase())) { vistas.add(v.toLowerCase()); out.push(v); } } return { out, largo: out.some((x) => x.length > maximo) }; };

export async function guardarConfiguracion(_p: Estado, f: FormData): Promise<Estado> {
  await exigirPerfil();
  const marcas = lineas(String(f.get("marcas_camiones") ?? ""), 50);
  const empresas = lineas(String(f.get("empresas_trabajo") ?? ""), 100);
  const correos = listaDeCorreos(String(f.get("correos_alerta") ?? ""));
  const rojo = Number(texto(f, "umbral_rojo_dias") || 7), amarillo = Number(texto(f, "umbral_amarillo_dias") || 28);
  const nombreApp = texto(f, "nombre_app"), nombreEmpresa = texto(f, "nombre_empresa");
  const errores: string[] = [];
  if (!Number.isInteger(rojo) || !Number.isInteger(amarillo)) errores.push("Los umbrales deben ser números enteros.");
  if (!nombreApp) errores.push("El nombre de la aplicación es obligatorio.");
  if (/[\r\n]/.test(nombreApp) || nombreApp.length > 60) errores.push("El nombre de la aplicación debe ocupar una sola línea de hasta 60 caracteres.");
  if (/[\r\n]/.test(nombreEmpresa) || nombreEmpresa.length > 100) errores.push("El nombre de la empresa debe ocupar una sola línea de hasta 100 caracteres.");
  if (rojo < 0) errores.push("El umbral rojo no puede ser negativo.");
  if (amarillo <= rojo) errores.push("El umbral amarillo debe ser mayor que el rojo.");
  if (!marcas.out.length) errores.push("Registre al menos una marca de camión.");
  if (marcas.out.length > 100 || marcas.largo) errores.push("Puede registrar hasta 100 marcas de 50 caracteres cada una.");
  if (empresas.out.length > 100 || empresas.largo) errores.push("Puede registrar hasta 100 empresas de trabajo de 100 caracteres cada una.");
  errores.push(...erroresDeCorreos(correos));
  if (errores.length) return { errores };
  const r = await guardarConfig({
    nombre_app: nombreApp, nombre_empresa: nombreEmpresa, moneda: (texto(f, "moneda") || "CRC").toUpperCase(), umbral_rojo_dias: rojo, umbral_amarillo_dias: amarillo,
    marcas_camiones: marcas.out, empresas_trabajo: empresas.out, correos_alerta: correos, alerta_diaria: f.get("alerta_diaria") === "on", resumen_semanal: f.get("resumen_semanal") === "on",
  });
  if (r.error) return { errores: [r.error.mensaje] };
  revalidatePath("/", "layout");
  redirect("/configuracion?guardado=1");
}

export async function enviarCorreoDePrueba(): Promise<Estado> {
  await exigirAdmin();
  const cfg = await leerConfig();
  const r = await enviarCorreo(correoDePrueba(cfg.nombre_app ?? CONFIG_POR_DEFECTO.nombre_app), destinatarios(cfg));
  return r.ok ? { errores: [], ok: "Correo de prueba enviado. Revise la bandeja de entrada (y el spam la primera vez)." } : { errores: [r.mensaje] };
}
