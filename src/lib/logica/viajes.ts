import { CATEGORIAS, ESTADO_ENVIADO, type RutaCfg, type Viaje } from "@/lib/db/tipos";
import { aIso, diaDeSemana, hoyIso, lunesDe, semanaIso, sumarDias, sumarMeses } from "./fechas";
import { aNumero, formatoMoneda, normalizar } from "./formato";

export const esEnviado = (v: Pick<Viaje, "enviada" | "estado">) => v.enviada === true || v.estado === ESTADO_ENVIADO;

// ------------------------------------------------------------------ rutas del viaje

export interface DatosRuta { codigo: string; precio: number | string | null; moneda: string }

export function mapaRutas(rutas: RutaCfg[]): Map<string, DatosRuta> {
  const m = new Map<string, DatosRuta>();
  for (const r of rutas ?? []) if (r.salida && r.llegada && r.codigo) m.set(`${r.salida}|${r.llegada}`, { codigo: String(r.codigo), precio: r.precio ?? "", moneda: String(r.moneda || "CRC") });
  return m;
}

export const empresaTrabajoValida = (n: string) => !!n && n.length <= 100 && !/[\r\n]/.test(n);

export interface DatosViaje {
  fecha: string; id_salida: string; id_llegada: string; id_camion: string; id_chofer: string; empresatrabajo: string;
  categoria: string; contenedor: string; chasis: string; guiatirmanifiesto: string;
}
export interface ViajeCompleto extends DatosViaje {
  desde: string | null; hasta: string | null; semana: number | null; codigoruta: string; precio: number | null; moneda: string;
}

/**
 * Completa fecha, semana, código y precio del viaje a partir de la ruta configurada y devuelve los errores de reglas.
 * No escribe nada. Un viaje ya enviado conserva su código y precio (congelados).
 */
export function prepararViaje(datos: DatosViaje, rutas: RutaCfg[], original?: Viaje | null): { viaje: ViajeCompleto; errores: string[] } {
  const errores: string[] = [];
  const fecha = aIso(datos.fecha);
  const viaje: ViajeCompleto = { ...datos, fecha: fecha ?? datos.fecha, desde: fecha, hasta: fecha, semana: fecha ? semanaIso(fecha).semana : null, codigoruta: "", precio: null, moneda: "CRC" };

  const enviadaOriginal = !!original && esEnviado(original);
  if (enviadaOriginal && original && (original.id_salida !== datos.id_salida || original.id_llegada !== datos.id_llegada)) {
    errores.push("Para cambiar la ruta de un viaje enviado, primero desmarque la casilla Enviada en la bitácora.");
  }
  const mismaHistorica = !!original && enviadaOriginal && original.id_salida === datos.id_salida && original.id_llegada === datos.id_llegada && !!original.codigoruta && original.precio !== null;
  const usada: DatosRuta = mismaHistorica && original
    ? { codigo: original.codigoruta, precio: original.precio, moneda: original.moneda || "CRC" }
    : mapaRutas(rutas).get(`${datos.id_salida}|${datos.id_llegada}`) ?? { codigo: "", precio: "", moneda: "CRC" };

  viaje.codigoruta = String(usada.codigo || "");
  const precio = aNumero(usada.precio, -1);
  const monedaOk = usada.moneda === "CRC" || usada.moneda === "USD";
  if (usada.precio !== "" && usada.precio !== null && precio > 0 && monedaOk) {
    viaje.precio = Math.round(precio * 100) / 100;
    viaje.moneda = usada.moneda;
  } else {
    viaje.precio = null;
    viaje.moneda = monedaOk ? usada.moneda : "CRC";
  }
  if (datos.id_salida && datos.id_llegada && !viaje.codigoruta) errores.push("La ruta seleccionada no tiene un código configurado. Agréguelo en el menú Rutas.");
  else if (viaje.codigoruta && !viaje.precio) errores.push("La ruta seleccionada no tiene un precio vigente configurado. Agréguelo en el menú Rutas.");

  viaje.empresatrabajo = (datos.empresatrabajo ?? "").trim();
  if (!viaje.empresatrabajo) errores.push("Seleccione la empresa para la que se realiza el viaje.");
  else if (!empresaTrabajoValida(viaje.empresatrabajo)) errores.push("La empresa para la que se trabaja debe ocupar una sola línea de hasta 100 caracteres.");
  return { viaje, errores };
}

export interface Existentes { estaciones: Set<string>; camiones: Set<string>; choferes: Set<string> }

/** Reglas de formulario del viaje: obligatorios, valores permitidos y que lo elegido exista. */
export function validarViaje(v: ViajeCompleto, existentes: Existentes): string[] {
  const e: string[] = [];
  if (!v.fecha) e.push("El campo Fecha es obligatorio.");
  else if (!aIso(v.fecha)) e.push("Fecha no contiene una fecha válida.");
  if (!v.id_salida || !v.id_llegada) e.push("Elija una ruta de la lista.");
  if (!v.id_camion) e.push("El campo Camión es obligatorio.");
  if (!v.id_chofer) e.push("El campo Chofer es obligatorio.");
  if (!(CATEGORIAS as readonly string[]).includes(v.categoria)) e.push("Categoria no es un valor válido.");
  if (v.id_salida && !existentes.estaciones.has(v.id_salida)) e.push("ID_Salida no corresponde a un registro existente.");
  if (v.id_llegada && !existentes.estaciones.has(v.id_llegada)) e.push("ID_Llegada no corresponde a un registro existente.");
  if (v.id_camion && !existentes.camiones.has(v.id_camion)) e.push("ID_Camion no corresponde a un registro existente.");
  if (v.id_chofer && !existentes.choferes.has(v.id_chofer)) e.push("ID_Chofer no corresponde a un registro existente.");
  return e;
}

// ------------------------------------------------------------------ filtros de la bitácora

export interface Filtros {
  desde?: string; hasta?: string; semana?: string; anio?: string; salida?: string; llegada?: string; contenedor?: string;
  chasis?: string; guia?: string; buscar?: string; moneda?: string; empresa_trabajo?: string; codigo?: string;
  precio?: string; categoria?: string; enviada?: string;
}
export const CLAVES_FILTRO: (keyof Filtros)[] = ["desde", "hasta", "semana", "anio", "salida", "llegada", "contenedor", "chasis", "guia", "buscar", "moneda", "empresa_trabajo", "codigo", "precio", "categoria", "enviada"];

export const fechaDe = (v: Pick<Viaje, "fecha" | "desde">) => aIso(v.fecha ?? v.desde);
export const anioIso = (v: Pick<Viaje, "fecha" | "desde">) => { const f = fechaDe(v); return f ? semanaIso(f).anio : null; };

/** Quita filtros vacíos o inválidos y explica por qué, en vez de devolver una lista vacía sin motivo. */
export function limpiarFiltros(crudo: Record<string, string | undefined>): { filtros: Filtros; avisos: string[] } {
  const f: Record<string, string> = {};
  for (const k of CLAVES_FILTRO) { const v = (crudo[k] ?? "").toString().trim(); if (v) f[k] = v; }
  const avisos: string[] = [];
  for (const [k, nombre] of [["desde", "Desde"], ["hasta", "Hasta"]] as const) {
    if (k in f && !aIso(f[k])) { avisos.push(`La fecha «${nombre}» no es válida: se ignoró ese filtro.`); delete f[k]; }
  }
  const d = aIso(f.desde), h = aIso(f.hasta);
  if (d && h && d > h) avisos.push("La fecha «Desde» es posterior a «Hasta»: no puede haber resultados. Revise el rango.");
  if ("precio" in f && aNumero(f.precio, -1) < 0) { avisos.push(`El precio «${f.precio}» no es un número válido: se ignoró ese filtro.`); delete f.precio; }
  for (const k of ["semana", "anio"]) if (k in f && !/^\d+$/.test(f[k])) { avisos.push(`El valor de ${k} no es válido: se ignoró ese filtro.`); delete f[k]; }
  return { filtros: f as Filtros, avisos };
}

export function filtrarViajes(viajes: Viaje[], filtros: Filtros): Viaje[] {
  const q = limpiarFiltros(filtros as Record<string, string>).filtros;
  const desde = aIso(q.desde), hasta = aIso(q.hasta);
  const txt = { contenedor: normalizar(q.contenedor), chasis: normalizar(q.chasis), guia: normalizar(q.guia), buscar: normalizar(q.buscar) };
  const codigo = (q.codigo ?? "").toLowerCase();
  const precioBuscado = q.precio !== undefined ? aNumero(q.precio) : null;
  return viajes.filter((f) => {
    const fecha = fechaDe(f);
    if (desde && fecha && fecha < desde) return false;
    if (hasta && fecha && fecha > hasta) return false;
    if (q.salida && f.id_salida !== q.salida) return false;
    if (q.llegada && f.id_llegada !== q.llegada) return false;
    if (txt.contenedor && !normalizar(f.contenedor).includes(txt.contenedor)) return false;
    if (txt.chasis && !normalizar(f.chasis).includes(txt.chasis)) return false;
    if (txt.guia && !normalizar(f.guiatirmanifiesto).includes(txt.guia)) return false;
    if (txt.buscar) {
      // Un solo buscador: contenedor, chasis o guía contienen el texto; el código de ruta debe coincidir exacto.
      const enDocs = [f.contenedor, f.chasis, f.guiatirmanifiesto].some((c) => normalizar(c).includes(txt.buscar));
      if (!enDocs && txt.buscar !== normalizar(f.codigoruta)) return false;
    }
    if (q.semana && String(f.semana ?? "") !== q.semana) return false;
    if (q.anio && String(anioIso(f) ?? "") !== q.anio) return false;
    if (q.categoria && (f.categoria || "Viaje completo") !== q.categoria) return false;
    if (q.moneda && (f.moneda || "CRC") !== q.moneda) return false;
    if (q.empresa_trabajo && (f.empresatrabajo || "") !== q.empresa_trabajo) return false;
    if (codigo && (f.codigoruta || "").toLowerCase() !== codigo) return false;
    if (precioBuscado !== null && Math.abs(aNumero(f.precio) - precioBuscado) >= 0.005) return false;
    if (q.enviada === "si" && !esEnviado(f)) return false;
    if (q.enviada === "no" && esEnviado(f)) return false;
    return true;
  });
}

/** Avisos que dependen de lo encontrado (por ejemplo, una semana que cruza dos años). */
export function avisosDeResultado(encontrados: Viaje[], q: Filtros): string[] {
  if (q.semana && !q.anio) {
    const anios = [...new Set(encontrados.map(anioIso).filter((a): a is number => !!a))].sort();
    if (anios.length > 1) return [`La semana ${q.semana} incluye viajes de ${anios.join(" y ")}. Elija un año en «Más filtros» para ver solo uno.`];
  }
  return [];
}

export interface ResumenViajes { total: number; pendientes: number; enviados: number; totales: { moneda: string; texto: string }[] }

export function resumirViajes(viajes: Viaje[]): ResumenViajes {
  const sumas: Record<string, number> = {};
  for (const v of viajes) { const m = v.moneda || "CRC"; sumas[m] = (sumas[m] ?? 0) + aNumero(v.precio); }
  const pendientes = viajes.filter((v) => !esEnviado(v)).length;
  return { total: viajes.length, pendientes, enviados: viajes.length - pendientes, totales: Object.keys(sumas).sort().map((m) => ({ moneda: m, texto: formatoMoneda(sumas[m], m) })) };
}

export interface Atajo { texto: string; params: Record<string, string>; activo: boolean }

/** Atajos de un clic para los rangos más usados; conservan los demás filtros. */
export function atajosDeFecha(q: Filtros, hoy: string = hoyIso()): Atajo[] {
  const base: Record<string, string> = {};
  for (const [k, v] of Object.entries(q)) if (!["desde", "hasta", "semana", "anio"].includes(k) && v) base[k] = v;
  const lunes = lunesDe(hoy);
  const primero = `${hoy.slice(0, 7)}-01`;
  const finMesPasado = sumarDias(primero, -1);
  const rangos: [string, string, string][] = [
    ["Esta semana", lunes, sumarDias(lunes, 6)],
    ["Este mes", primero, sumarDias(sumarMeses(primero, 1), -1)],
    ["Mes pasado", `${finMesPasado.slice(0, 7)}-01`, finMesPasado],
  ];
  const out: Atajo[] = rangos.map(([texto, d, h]) => ({ texto, params: { ...base, desde: d, hasta: h }, activo: q.desde === d && q.hasta === h }));
  const { enviada: _quitada, ...sinEnviada } = base;
  out.push({ texto: "Pendientes de enviar", params: { ...sinEnviada, enviada: "no" }, activo: q.enviada === "no" });
  return out;
}

export const _para_pruebas = { diaDeSemana };
