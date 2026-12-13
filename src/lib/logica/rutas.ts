import type { Config, Estacion, RutaCfg, Viaje } from "@/lib/db/tipos";
import { aNumero, normalizar, textoPrecio } from "./formato";
import { esEnviado } from "./viajes";

export const SIN_ESTACION = "Estación no disponible";
export const PRECIO_MAXIMO = 1_000_000_000;

export type EstadoRuta = "ok" | "sin_codigo" | "sin_precio" | "moneda" | "archivada" | "falta";

export interface RutaAnalizada {
  salida_id: string; llegada_id: string; salida: string; llegada: string; etiqueta: string;
  codigo: string; precio: number | string | null; moneda: string; precio_txt: string;
  problemas: string[]; comparte_con: string[]; estado: EstadoRuta; estado_texto: string;
  viajes_total: number; viajes_pendientes: number;
}

export type Conteos = Map<string, { total: number; pendientes: number }>;
const clave = (s: string, l: string) => `${s}|${l}`;

/** Viajes totales y pendientes de cada par salida → llegada. */
export function conteoViajesPorRuta(viajes: Viaje[]): Conteos {
  const conteo: Conteos = new Map();
  for (const v of viajes) {
    if (!v.id_salida || !v.id_llegada) continue;
    const c = conteo.get(clave(v.id_salida, v.id_llegada)) ?? { total: 0, pendientes: 0 };
    c.total++;
    if (!esEnviado(v)) c.pendientes++;
    conteo.set(clave(v.id_salida, v.id_llegada), c);
  }
  return conteo;
}

function estadoDe(codigo: string, precio: unknown, moneda: string, salida?: Estacion, llegada?: Estacion): [EstadoRuta, string] {
  if (!salida || !llegada) return ["falta", "Estación eliminada"];
  if (salida.estado !== "Activo" || llegada.estado !== "Activo") return ["archivada", "Estación archivada"];
  if (!codigo) return ["sin_codigo", "Sin código"];
  if (precio === null || precio === "" || precio === undefined || aNumero(precio, -1) <= 0) return ["sin_precio", "Sin precio"];
  if (moneda !== "CRC" && moneda !== "USD") return ["moneda", "Moneda inválida"];
  return ["ok", "Lista para usar"];
}

/** Rutas configuradas con nombres legibles, códigos compartidos y problemas detectados. */
export function analizarRutas(cfg: Pick<Config, "rutas_configuradas">, estaciones: Estacion[], conteos: Conteos = new Map()): RutaAnalizada[] {
  const porId = new Map(estaciones.map((e) => [e.id_empresa, e]));
  const rutas: RutaAnalizada[] = (cfg.rutas_configuradas ?? []).map((cruda) => {
    const salidaId = String(cruda.salida ?? "");
    const llegadaId = String(cruda.llegada ?? "");
    const salida = porId.get(salidaId);
    const llegada = porId.get(llegadaId);
    const codigo = String(cruda.codigo ?? "").trim();
    const moneda = String(cruda.moneda || "CRC");
    const precio = cruda.precio ?? "";
    const problemas: string[] = [];
    if (!codigo) problemas.push("No tiene código: no se puede usar al registrar viajes.");
    if (precio === "" || aNumero(precio, -1) <= 0) problemas.push("No tiene un precio vigente válido: los viajes de esta ruta no se guardan hasta configurarlo.");
    if (moneda !== "CRC" && moneda !== "USD") problemas.push(`La moneda «${moneda}» no es válida (use CRC o USD).`);
    for (const [rol, e] of [["salida", salida], ["llegada", llegada]] as const) {
      if (!e) problemas.push(`La estación de ${rol} ya no existe.`);
      else if (e.estado !== "Activo") problemas.push(`La estación de ${rol} «${e.nombreempresa}» está archivada: no aparece al registrar viajes.`);
    }
    const [estado, estado_texto] = estadoDe(codigo, precio, moneda, salida, llegada);
    const n = conteos.get(clave(salidaId, llegadaId)) ?? { total: 0, pendientes: 0 };
    const nombreS = salida?.nombreempresa ?? SIN_ESTACION;
    const nombreL = llegada?.nombreempresa ?? SIN_ESTACION;
    return {
      salida_id: salidaId, llegada_id: llegadaId, salida: nombreS, llegada: nombreL, etiqueta: `${nombreS} → ${nombreL}`,
      codigo, precio, moneda, precio_txt: textoPrecio(precio, moneda), problemas, comparte_con: [], estado, estado_texto,
      viajes_total: n.total, viajes_pendientes: n.pendientes,
    };
  });
  rutas.sort((a, b) => a.salida.localeCompare(b.salida, "es") || a.llegada.localeCompare(b.llegada, "es"));
  const porCodigo = new Map<string, RutaAnalizada[]>();
  for (const r of rutas) if (r.codigo) porCodigo.set(r.codigo.toLowerCase(), [...(porCodigo.get(r.codigo.toLowerCase()) ?? []), r]);
  for (const r of rutas) r.comparte_con = (porCodigo.get(r.codigo.toLowerCase()) ?? []).filter((o) => o !== r).map((o) => o.etiqueta);
  return rutas;
}

/** Errores del código, el precio y la moneda de una ruta. */
export function validarDatosRuta(codigo: string, precioRaw: unknown, moneda: string): string[] {
  const errores: string[] = [];
  if (!codigo || codigo.length > 50 || /[\r\n]/.test(codigo)) errores.push("El código de ruta es obligatorio y debe tener hasta 50 caracteres.");
  const crudo = String(precioRaw ?? "").trim();
  const precio = crudo ? aNumero(crudo, -1) : -1;
  if (Math.round(precio * 100) / 100 <= 0 || precio > PRECIO_MAXIMO) errores.push("El precio de la ruta debe ser un número mayor a cero (hasta 1.000.000.000).");
  if (moneda !== "CRC" && moneda !== "USD") errores.push("La moneda de la ruta debe ser CRC o USD.");
  return errores;
}

/** Errores de una ruta antes de guardarla (estaciones activas incluidas). */
export function validarRuta(salida: string, llegada: string, codigo: string, precioRaw: unknown, moneda: string, estaciones: Estacion[]): string[] {
  const errores: string[] = [];
  for (const [rol, id] of [["salida", salida], ["llegada", llegada]] as const) {
    const e = id ? estaciones.find((x) => x.id_empresa === id) : undefined;
    if (!e) errores.push(`Seleccione una estación de ${rol} válida.`);
    else if ((e.estado || "Activo") !== "Activo") errores.push(`La estación de ${rol} «${e.nombreempresa}» está archivada: reactívela en Estaciones antes de usarla en una ruta.`);
  }
  return [...errores, ...validarDatosRuta(codigo, precioRaw, moneda)];
}

export interface VistaPrevia {
  existe: boolean; comparte_con: string[]; pendientes: number; enviados: number; cambia_precio: boolean; cambia_codigo: boolean;
  antes: { codigo: string; precio: number | string | null; precio_txt: string; moneda: string } | null;
  precio_nuevo_txt: string; errores: string[];
}

/** Qué pasaría al guardar: si la ruta es nueva, qué cambia y a cuántos viajes pendientes afecta. No escribe. */
export function vistaPreviaRuta(rutas: RutaAnalizada[], salida: string, llegada: string, codigo: string, precioRaw: unknown, moneda: string): VistaPrevia {
  const existente = rutas.find((r) => r.salida_id === salida && r.llegada_id === llegada);
  codigo = (codigo ?? "").trim();
  const crudo = String(precioRaw ?? "").trim();
  const precio = crudo ? aNumero(crudo, -1) : -1;
  const comparte = rutas.filter((r) => codigo && r.codigo.toLowerCase() === codigo.toLowerCase() && r !== existente).map((r) => r.etiqueta);
  const vp: VistaPrevia = {
    existe: !!existente, comparte_con: comparte, pendientes: existente?.viajes_pendientes ?? 0,
    enviados: existente ? existente.viajes_total - existente.viajes_pendientes : 0, cambia_precio: false, cambia_codigo: false,
    antes: null, precio_nuevo_txt: "", errores: codigo || crudo ? validarDatosRuta(codigo, precioRaw, moneda) : [],
  };
  if (existente) {
    vp.antes = { codigo: existente.codigo, precio: existente.precio, precio_txt: existente.precio_txt, moneda: existente.moneda };
    vp.cambia_codigo = !!codigo && codigo !== existente.codigo;
    vp.cambia_precio = precio > 0 && (Math.abs(precio - aNumero(existente.precio, -1)) >= 0.005 || moneda !== existente.moneda);
    vp.precio_nuevo_txt = precio > 0 ? textoPrecio(precio, moneda) : "";
  }
  return vp;
}

export interface OpcionRuta {
  salida_id: string; llegada_id: string; salida: string; llegada: string; codigo: string; precio: number | string | null;
  moneda: string; precio_txt: string; historica: boolean;
}

/** Rutas listas para elegir al registrar un viaje. `incluir` agrega la ruta histórica del viaje que se edita. */
export function opcionesDeRuta(rutas: RutaAnalizada[], incluir?: [string, string] | null): OpcionRuta[] {
  const out: OpcionRuta[] = [];
  for (const r of rutas) {
    const listo = r.problemas.length === 0;
    const historica = !!incluir && incluir[0] === r.salida_id && incluir[1] === r.llegada_id;
    if (!listo && !historica) continue;
    out.push({ salida_id: r.salida_id, llegada_id: r.llegada_id, salida: r.salida, llegada: r.llegada, codigo: r.codigo, precio: r.precio, moneda: r.moneda, precio_txt: r.precio_txt, historica: !listo });
  }
  return out;
}

export interface ResultadoGuardado { rutas: RutaCfg[]; creada: boolean; antes: RutaCfg | null; codigoCompartido: boolean }

/** Aplica la ruta (ya validada) a la lista configurada: crea o actualiza el par exacto salida → llegada. */
export function aplicarRuta(actuales: RutaCfg[], salida: string, llegada: string, codigo: string, precio: number, moneda: string): ResultadoGuardado {
  const rutas = actuales.map((r) => ({ ...r }));
  const codigoCompartido = rutas.some((r) => String(r.codigo ?? "").toLowerCase() === codigo.toLowerCase() && (r.salida !== salida || r.llegada !== llegada));
  const p = Math.round(precio * 100) / 100;
  const i = rutas.findIndex((r) => r.salida === salida && r.llegada === llegada);
  if (i >= 0) {
    const antes = { ...rutas[i] };
    rutas[i] = { ...rutas[i], codigo, precio: p, moneda };
    return { rutas, creada: false, antes, codigoCompartido };
  }
  rutas.push({ salida, llegada, codigo, precio: p, moneda });
  return { rutas, creada: true, antes: null, codigoCompartido };
}

export const quitarRuta = (rutas: RutaCfg[], salida: string, llegada: string) => rutas.filter((r) => !(r.salida === salida && r.llegada === llegada));

/** Busca estaciones por nombre en un texto libre (para el asistente). */
export function estacionesMencionadas(texto: string, estaciones: Estacion[]): Estacion[] {
  const normal = normalizar(texto);
  const candidatos: { ini: number; fin: number; e: Estacion }[] = [];
  for (const e of estaciones) {
    const nombre = normalizar(e.nombreempresa).trim();
    if (nombre.length < 3) continue;
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])${nombre.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "gu");
    for (const m of normal.matchAll(re)) candidatos.push({ ini: m.index!, fin: m.index! + m[0].length, e });
  }
  candidatos.sort((a, b) => a.ini - b.ini || b.fin - b.ini - (a.fin - a.ini));
  const out: Estacion[] = [];
  const vistas = new Set<string>();
  let ocupado = -1;
  for (const c of candidatos) {
    if (c.ini < ocupado) continue;
    ocupado = c.fin;
    if (!vistas.has(c.e.id_empresa)) { vistas.add(c.e.id_empresa); out.push(c.e); }
  }
  return out;
}
