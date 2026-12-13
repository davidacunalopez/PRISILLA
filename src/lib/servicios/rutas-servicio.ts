import { actualizarVarios, estaciones, guardarConfig, leerConfig, viajes } from "@/lib/db/repo";
import { aNumero } from "@/lib/logica/formato";
import { analizarRutas, aplicarRuta, validarRuta, type OpcionRuta } from "@/lib/logica/rutas";
import { esEnviado } from "@/lib/logica/viajes";

export interface ResultadoRuta { errores: string[]; creada?: boolean; actualizados?: number; codigoCompartido?: boolean; comparteCon?: string[]; ruta?: OpcionRuta }

/** Valida, guarda la ruta en la configuración y reprecia los viajes PENDIENTES de ese par. Los enviados conservan su precio. */
export async function guardarRutaCore(salida: string, llegada: string, codigo: string, precioRaw: string, moneda: string, soloNueva = false): Promise<ResultadoRuta> {
  const [ests, cfg] = await Promise.all([estaciones(), leerConfig()]);
  const errores = validarRuta(salida, llegada, codigo, precioRaw, moneda, ests);
  if (!errores.length && soloNueva && cfg.rutas_configuradas.some((r) => r.salida === salida && r.llegada === llegada)) errores.push("Esa ruta ya existe: elíjala en la lista. Para cambiar su precio use el menú Rutas.");
  if (errores.length) return { errores };
  const precio = aNumero(precioRaw);
  const r = aplicarRuta(cfg.rutas_configuradas, salida, llegada, codigo, precio, moneda);
  const g = await guardarConfig({ rutas_configuradas: r.rutas });
  if (g.error) return { errores: [g.error.mensaje] };
  const pendientes = (await viajes()).filter((v) => v.id_salida === salida && v.id_llegada === llegada && !esEnviado(v)).map((v) => v.id_viaje);
  const act = await actualizarVarios("viajes", pendientes, { codigoruta: codigo, precio: Math.round(precio * 100) / 100, moneda });
  if (act.error) return { errores: [act.error.mensaje] };
  const a = analizarRutas({ rutas_configuradas: r.rutas }, ests).find((x) => x.salida_id === salida && x.llegada_id === llegada)!;
  return { errores: [], creada: r.creada, actualizados: act.n, codigoCompartido: r.codigoCompartido, comparteCon: a.comparte_con,
    ruta: { salida_id: salida, llegada_id: llegada, salida: a.salida, llegada: a.llegada, codigo, precio: Math.round(precio * 100) / 100, moneda, precio_txt: a.precio_txt, historica: false } };
}
