import { normalizar } from "./formato";

/** Lógica compartida por la tabla estándar: orden, búsqueda y paginación (en el navegador y en el servidor). */
export type Valor = string | number | null;

export const PARAMS_TABLA = { q: "t_q", orden: "t_orden", dir: "t_dir", pagina: "t_pag", n: "t_n" } as const;
export const POR_PAGINA = 20;
export const MAX_POR_PAGINA = 5000;

/** Vacíos al final; números como números; texto con acentos y números naturales («A2» antes de «A10»). */
export function comparar(a: Valor, b: Valor): number {
  if (a === null || a === "") return b === null || b === "" ? 0 : 1;
  if (b === null || b === "") return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "es", { numeric: true, sensitivity: "base" });
}

export interface ParamsTabla { q: string; orden: string; desc: boolean; pagina: number; n: number }

const entero = (v: unknown, min: number, max: number, defecto: number) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defecto; };

/** Lee los parámetros de la URL (todos opcionales y a prueba de valores raros). `nPorDefecto` viene de la cookie de la persona. */
export function leerParamsTabla(sp: Record<string, string | string[] | undefined>, nPorDefecto: number = POR_PAGINA): ParamsTabla {
  const uno = (k: string) => { const v = sp[k]; return (Array.isArray(v) ? v[0] : v) ?? ""; };
  return {
    q: uno(PARAMS_TABLA.q).slice(0, 100), orden: uno(PARAMS_TABLA.orden).slice(0, 40), desc: uno(PARAMS_TABLA.dir) === "desc",
    pagina: entero(uno(PARAMS_TABLA.pagina), 1, 1_000_000, 1), n: entero(uno(PARAMS_TABLA.n) || nPorDefecto, 1, MAX_POR_PAGINA, POR_PAGINA),
  };
}

export interface ResultadoTabla<T> { items: T[]; total: number; sinBuscar: number; pagina: number; paginas: number; orden: string; desc: boolean }

/** Busca, ordena y devuelve SOLO la página pedida: así al navegador nunca le llegan todas las filas. */
export function procesarTabla<T>(items: T[], p: ParamsTabla, d: { valores: (t: T) => Record<string, Valor>; buscar?: (t: T) => string; ordenPorDefecto?: { clave: string; desc?: boolean } }): ResultadoTabla<T> {
  const termino = normalizar(p.q).trim();
  let filas = items;
  if (termino) filas = filas.filter((t) => normalizar(`${d.buscar?.(t) ?? ""} ${Object.values(d.valores(t)).join(" ")}`).includes(termino));
  const clave = p.orden || d.ordenPorDefecto?.clave || "";
  const desc = p.orden ? p.desc : !!d.ordenPorDefecto?.desc;
  if (clave) {
    const con = filas.map((t) => ({ t, v: d.valores(t)[clave] ?? null }));
    if (con.some((x) => x.v !== null)) { con.sort((a, b) => (desc ? -1 : 1) * comparar(a.v, b.v)); filas = con.map((x) => x.t); }
  }
  const total = filas.length;
  const paginas = Math.max(1, Math.ceil(total / p.n));
  const pagina = Math.min(p.pagina, paginas);
  return { items: filas.slice((pagina - 1) * p.n, pagina * p.n), total, sinBuscar: items.length, pagina, paginas, orden: clave, desc };
}
