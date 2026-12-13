import type { Camion, Chofer, Gasto } from "@/lib/db/tipos";
import { aIso } from "./fechas";
import { aNumero, formatoCRC } from "./formato";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
interface Acum { monto: number; litros: number; n: number }
export interface Barra { etiqueta: string; monto_txt: string; litros: string; n: number; pct: number; participacion: number; precio_litro_txt: string }

const etiquetaMes = (clave: string) => { const [a, m] = clave.split("-"); const n = MESES[Number(m) - 1]; return `${n[0].toUpperCase()}${n.slice(1)} ${a}`; };
const redondear = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

export function analiticaGasolina(filas: Gasto[], camiones: Camion[], choferes: Chofer[]) {
  const placas = new Map(camiones.map((c) => [c.id_camion, c.placa]));
  const nombres = new Map(choferes.map((c) => [c.id_chofer, c.nombre]));
  const nuevo = (): Acum => ({ monto: 0, litros: 0, n: 0 });
  const meses = new Map<string, Acum>(), porChofer = new Map<string, Acum>(), porCamion = new Map<string, Acum>(), porTipo = new Map<string, Acum>();
  let total = 0, litrosTotal = 0;
  const sumar = (m: Map<string, Acum>, k: string, monto: number, litros: number) => { const a = m.get(k) ?? nuevo(); a.monto += monto; a.litros += litros; a.n++; m.set(k, a); };

  for (const f of filas) {
    const monto = aNumero(f.montototal), litros = aNumero(f.cantidadcomprada);
    total += monto; litrosTotal += litros;
    const fecha = aIso(f.fecha);
    if (fecha) sumar(meses, fecha.slice(0, 7), monto, litros);
    sumar(porChofer, f.id_chofer || "", monto, litros);
    sumar(porCamion, f.id_camion || "", monto, litros);
    sumar(porTipo, f.tipocombustible || "Diesel", monto, litros);
  }

  const convertir = (mapa: Map<string, Acum>, etiqueta: (k: string) => string, ordenarMeses = false, limite = 8): Barra[] => {
    let claves = [...mapa.keys()];
    claves = ordenarMeses ? claves.sort().slice(-12) : claves.sort((a, b) => mapa.get(b)!.monto - mapa.get(a)!.monto).slice(0, limite);
    const maximo = Math.max(0, ...claves.map((k) => mapa.get(k)!.monto));
    return claves.map((k) => { const a = mapa.get(k)!; return {
      etiqueta: etiqueta(k), monto_txt: formatoCRC(a.monto), litros: a.litros.toFixed(2), n: a.n,
      pct: maximo ? redondear((a.monto / maximo) * 100, 2) : 0, participacion: total ? redondear((a.monto / total) * 100, 1) : 0,
      precio_litro_txt: a.litros ? formatoCRC(a.monto / a.litros) : "—",
    }; });
  };

  const claves = [...meses.keys()].sort();
  const previo = claves.length >= 2 ? meses.get(claves[claves.length - 2])! : null;
  const variacion = previo && previo.monto ? redondear(((meses.get(claves[claves.length - 1])!.monto - previo.monto) / previo.monto) * 100, 1) : null;
  return {
    resumen: {
      total_txt: formatoCRC(total), litros: litrosTotal.toFixed(2), precio_promedio_txt: litrosTotal ? formatoCRC(total / litrosTotal) : "—", facturas: filas.length,
      promedio_factura_txt: filas.length ? formatoCRC(total / filas.length) : "—", variacion_mes: variacion,
      variacion_mes_txt: variacion === null ? "Sin comparación" : variacion === 0 ? "Sin cambio" : `${Math.abs(variacion).toFixed(1)}% ${variacion > 0 ? "más" : "menos"}`,
      ultimo_mes: claves.length ? etiquetaMes(claves[claves.length - 1]) : "Sin datos",
    },
    meses: convertir(meses, etiquetaMes, true),
    choferes: convertir(porChofer, (k) => nombres.get(k) ?? "Sin chofer"),
    camiones: convertir(porCamion, (k) => placas.get(k) ?? "Sin vehículo"),
    tipos: convertir(porTipo, (k) => k || "Sin tipo", false, 3),
  };
}

/** Completa litros, total y precio por litro de una factura de combustible. */
export function completarGasto(litrosRaw: unknown, totalRaw: unknown) {
  const litros = aNumero(litrosRaw), total = aNumero(totalRaw);
  return { cantidadcomprada: litros ? Math.round(litros * 1000) / 1000 : null, montototal: total ? Math.round(total * 100) / 100 : null, precioporlitro: total > 0 && litros > 0 ? Math.round((total / litros) * 10000) / 10000 : null };
}
