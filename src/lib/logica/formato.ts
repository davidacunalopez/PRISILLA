/** Números y dinero con el formato de Costa Rica. */

/**
 * Convierte texto o número a número. Devuelve `defecto` si no es un número finito (texto, inf, nan).
 * Con dos separadores, el último es el decimal: «1.500,50» y «1,500.50» valen 1500.5.
 */
export function aNumero(valor: unknown, defecto = 0): number {
  if (valor === null || valor === undefined || valor === "") return defecto;
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : defecto;
  if (typeof valor === "boolean") return defecto;
  let texto = String(valor).trim().replace(/[₡$\s]/g, "");
  if (texto.includes(",") && texto.includes(".")) {
    texto = texto.lastIndexOf(",") > texto.lastIndexOf(".") ? texto.replace(/\./g, "").replace(",", ".") : texto.replace(/,/g, "");
  } else if (texto.includes(",")) {
    texto = texto.replace(",", ".");
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(texto)) return defecto;
  const n = Number(texto);
  return Number.isFinite(n) ? n : defecto;
}

const agrupar = (entero: string) => entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/** ₡1.234.567,89 */
export function formatoCRC(valor: unknown): string {
  if (valor === null || valor === undefined || valor === "") return "—";
  const n = aNumero(valor, NaN);
  if (Number.isNaN(n)) return String(valor);
  const [entero, dec] = Math.abs(n).toFixed(2).split(".");
  return `${n < 0 ? "-" : ""}₡${agrupar(entero)},${dec}`;
}

/** $1,234.56 */
export function formatoUSD(valor: unknown): string {
  const n = aNumero(valor);
  const [entero, dec] = Math.abs(n).toFixed(2).split(".");
  return `${n < 0 ? "-" : ""}$${entero.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${dec}`;
}

export type Moneda = "CRC" | "USD";
export const MONEDAS: Moneda[] = ["CRC", "USD"];

export function formatoMoneda(valor: unknown, moneda: string): string {
  return moneda === "USD" ? formatoUSD(valor) : formatoCRC(valor);
}

/** «Sin configurar» cuando una ruta todavía no tiene precio. */
export function textoPrecio(precio: unknown, moneda: string): string {
  return precio === null || precio === undefined || precio === "" ? "Sin configurar" : formatoMoneda(precio, moneda);
}

/** Texto sin tildes ni mayúsculas, para comparar y buscar. */
export function normalizar(texto: unknown): string {
  return String(texto ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export const pluralizar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
