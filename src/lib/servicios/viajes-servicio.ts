import { actualizar, camiones, choferes, estaciones, guardarConfig, insertar, leerConfig, leerPorId } from "@/lib/db/repo";
import type { Viaje } from "@/lib/db/tipos";
import { hoyIso } from "@/lib/logica/fechas";
import { prepararViaje, validarViaje, type DatosViaje } from "@/lib/logica/viajes";

/** Crea o actualiza un viaje con todas las reglas (ruta, tarifa congelada, existencia de lo elegido). Lo comparten el formulario y la IA. */
export async function guardarViajeCore(datos: DatosViaje, id: string): Promise<{ errores: string[]; fila?: Viaje }> {
  const [cfg, ests, cams, chofs, original] = await Promise.all([leerConfig(), estaciones(), camiones(), choferes(), id ? leerPorId<Viaje>("viajes", id) : Promise.resolve(null)]);
  if (id && !original) return { errores: ["Ese viaje ya no existe."] };
  const { viaje, errores: reglas } = prepararViaje(datos, cfg.rutas_configuradas, original);
  const errores = [...validarViaje(viaje, { estaciones: new Set(ests.map((e) => e.id_empresa)), camiones: new Set(cams.map((c) => c.id_camion)), choferes: new Set(chofs.map((c) => c.id_chofer)) }), ...reglas];
  if (errores.length) return { errores };
  if (!cfg.empresas_trabajo.some((e) => e.toLowerCase() === viaje.empresatrabajo.toLowerCase())) await guardarConfig({ empresas_trabajo: [...cfg.empresas_trabajo, viaje.empresatrabajo] });
  const campos = {
    fecha: viaje.fecha, desde: viaje.desde, hasta: viaje.hasta, semana: viaje.semana, id_salida: viaje.id_salida, id_llegada: viaje.id_llegada, id_camion: viaje.id_camion, id_chofer: viaje.id_chofer,
    contenedor: viaje.contenedor, chasis: viaje.chasis, guiatirmanifiesto: viaje.guiatirmanifiesto, codigoruta: viaje.codigoruta, precio: viaje.precio, moneda: viaje.moneda, empresatrabajo: viaje.empresatrabajo, categoria: viaje.categoria,
  };
  if (original) { const r = await actualizar("viajes", original.id_viaje, campos); return r.error ? { errores: [r.error.mensaje] } : { errores: [], fila: { ...original, ...campos } as Viaje }; }
  const r = await insertar<Viaje>("viajes", { ...campos, estado: "Pendiente", fecharegistro: hoyIso(), enviada: false });
  return r.error || !r.fila ? { errores: [r.error?.mensaje ?? "No se pudo guardar el viaje."] } : { errores: [], fila: r.fila };
}
