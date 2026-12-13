"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { estaciones, guardarConfig, leerConfig, viajes } from "@/lib/db/repo";
import { analizarRutas, conteoViajesPorRuta, quitarRuta, vistaPreviaRuta, type VistaPrevia } from "@/lib/logica/rutas";
import { guardarRutaCore } from "@/lib/servicios/rutas-servicio";
import type { ResultadoRuta } from "@/lib/servicios/rutas-servicio";
import { exigirPerfil, texto, type Estado } from "./util";

async function guardar(salida: string, llegada: string, codigo: string, precioRaw: string, moneda: string, soloNueva: boolean) {
  await exigirPerfil();
  const r = await guardarRutaCore(salida, llegada, codigo, precioRaw, moneda, soloNueva);
  if (!r.errores.length) revalidatePath("/rutas");
  return r;
}

export async function guardarRuta(_previo: Estado, f: FormData): Promise<Estado> {
  const codigo = texto(f, "codigo");
  const r = await guardar(texto(f, "salida"), texto(f, "llegada"), codigo, texto(f, "precio"), (texto(f, "moneda") || "CRC").toUpperCase(), false);
  if (r.errores.length) return { errores: r.errores };
  const q = new URLSearchParams({ guardada: "1", n: String(r.actualizados ?? 0) });
  if (r.codigoCompartido) q.set("codigo", codigo);
  redirect(`/rutas?${q}`);
}

/** Alta rápida desde el formulario de viaje: nunca pisa una ruta que ya existe. */
export async function crearRutaRapida(d: { salida: string; llegada: string; codigo: string; precio: string; moneda: string }): Promise<ResultadoRuta> {
  return guardar(d.salida, d.llegada, d.codigo.trim(), d.precio, (d.moneda || "CRC").toUpperCase(), true);
}

export async function eliminarRuta(f: FormData) {
  await exigirPerfil();
  const cfg = await leerConfig();
  await guardarConfig({ rutas_configuradas: quitarRuta(cfg.rutas_configuradas, texto(f, "salida"), texto(f, "llegada")) });
  revalidatePath("/rutas");
  redirect("/rutas?eliminada=1");
}

export async function vistaPrevia(d: { salida: string; llegada: string; codigo: string; precio: string; moneda: string }): Promise<VistaPrevia | null> {
  await exigirPerfil();
  const [ests, cfg, vs] = await Promise.all([estaciones(), leerConfig(), viajes()]);
  const rutas = analizarRutas(cfg, ests, conteoViajesPorRuta(vs));
  return vistaPreviaRuta(rutas, d.salida, d.llegada, d.codigo, d.precio, d.moneda || "CRC");
}
