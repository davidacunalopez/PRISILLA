"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actualizarVarios, estaciones, guardarConfig, leerConfig, viajes } from "@/lib/db/repo";
import { aNumero } from "@/lib/logica/formato";
import { analizarRutas, aplicarRuta, conteoViajesPorRuta, quitarRuta, validarRuta, vistaPreviaRuta, type OpcionRuta, type VistaPrevia } from "@/lib/logica/rutas";
import { esEnviado } from "@/lib/logica/viajes";
import { exigirPerfil, texto, type Estado } from "./util";

interface Guardado { errores: string[]; creada?: boolean; actualizados?: number; codigoCompartido?: boolean; comparteCon?: string[]; ruta?: OpcionRuta }

/** Valida, guarda la ruta en la configuración y reprecia los viajes PENDIENTES de ese par. Los enviados conservan su precio. */
async function guardar(salida: string, llegada: string, codigo: string, precioRaw: string, moneda: string, soloNueva: boolean): Promise<Guardado> {
  await exigirPerfil();
  const [ests, cfg] = await Promise.all([estaciones(), leerConfig()]);
  const errores = validarRuta(salida, llegada, codigo, precioRaw, moneda, ests);
  if (!errores.length && soloNueva && cfg.rutas_configuradas.some((r) => r.salida === salida && r.llegada === llegada)) {
    errores.push("Esa ruta ya existe: elíjala en la lista. Para cambiar su precio use el menú Rutas.");
  }
  if (errores.length) return { errores };
  const precio = aNumero(precioRaw);
  const r = aplicarRuta(cfg.rutas_configuradas, salida, llegada, codigo, precio, moneda);
  const g = await guardarConfig({ rutas_configuradas: r.rutas });
  if (g.error) return { errores: [g.error.mensaje] };
  const todos = await viajes();
  const pendientes = todos.filter((v) => v.id_salida === salida && v.id_llegada === llegada && !esEnviado(v)).map((v) => v.id_viaje);
  const act = await actualizarVarios("viajes", pendientes, { codigoruta: codigo, precio: Math.round(precio * 100) / 100, moneda });
  if (act.error) return { errores: [act.error.mensaje] };
  const analizada = analizarRutas({ rutas_configuradas: r.rutas }, ests).find((x) => x.salida_id === salida && x.llegada_id === llegada)!;
  revalidatePath("/rutas");
  return {
    errores: [], creada: r.creada, actualizados: act.n, codigoCompartido: r.codigoCompartido, comparteCon: analizada.comparte_con,
    ruta: { salida_id: salida, llegada_id: llegada, salida: analizada.salida, llegada: analizada.llegada, codigo, precio: Math.round(precio * 100) / 100, moneda, precio_txt: analizada.precio_txt, historica: false },
  };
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
export async function crearRutaRapida(d: { salida: string; llegada: string; codigo: string; precio: string; moneda: string }): Promise<Guardado> {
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
