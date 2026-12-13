/**
 * Fechas como texto ISO «AAAA-MM-DD» (sin horas): evita los líos de zona horaria entre el servidor (UTC),
 * Supabase (date) y Costa Rica (UTC−6, sin horario de verano).
 */

const ISO = /^(\d{4})-(\d{2})-(\d{2})/;
const DMA = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/;

function valida(y: number, m: number, d: number): boolean {
  const f = new Date(Date.UTC(y, m - 1, d));
  return f.getUTCFullYear() === y && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

/** Acepta «2026-08-15», «15/08/2026», «15-08-2026» (y un ISO con hora). Devuelve null si no es una fecha real. */
export function aIso(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === "") return null;
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor.toISOString().slice(0, 10);
  const texto = String(valor).trim();
  let m = ISO.exec(texto);
  if (m && valida(+m[1], +m[2], +m[3])) return `${m[1]}-${m[2]}-${m[3]}`;
  m = DMA.exec(texto);
  if (m && valida(+m[3], +m[2], +m[1])) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

export function mostrarFecha(valor: unknown): string {
  const iso = aIso(valor);
  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "";
}

/** Hoy en Costa Rica (el servidor de Vercel corre en UTC). */
export function hoyIso(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(ahora);
}

const utc = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const aTexto = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const sumarDias = (iso: string, n: number) => aTexto(utc(iso) + n * 86_400_000);
export const diferenciaDias = (a: string, b: string) => Math.round((utc(a) - utc(b)) / 86_400_000);

/** Lunes (0) a domingo (6). */
export const diaDeSemana = (iso: string) => (new Date(utc(iso)).getUTCDay() + 6) % 7;
export const lunesDe = (iso: string) => sumarDias(iso, -diaDeSemana(iso));

export function sumarMeses(iso: string, meses: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const total = m - 1 + meses;
  const anio = y + Math.floor(total / 12);
  const mes = ((total % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return `${anio}-${String(mes + 1).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
}

/** Semana ISO 8601 y su año (el 29/12/2025 es la semana 1 de 2026). */
export function semanaIso(iso: string): { anio: number; semana: number } {
  const jueves = sumarDias(iso, 3 - diaDeSemana(iso));
  const anio = Number(jueves.slice(0, 4));
  const primero = `${anio}-01-04`;
  const semana = 1 + Math.floor(diferenciaDias(lunesDe(jueves), lunesDe(primero)) / 7);
  return { anio, semana };
}

export type Semaforo = "rojo" | "amarillo" | "verde" | "gris";
export interface Umbrales {
  umbral_rojo_dias: number;
  umbral_amarillo_dias: number;
}

export function diasRestantes(fechaFin: unknown, hoy: string = hoyIso()): number | null {
  const iso = aIso(fechaFin);
  return iso ? diferenciaDias(iso, hoy) : null;
}

export function semaforo(fechaFin: unknown, umbrales: Umbrales, hoy: string = hoyIso()): Semaforo {
  const dias = diasRestantes(fechaFin, hoy);
  if (dias === null) return "gris";
  if (dias <= umbrales.umbral_rojo_dias) return "rojo";
  if (dias <= umbrales.umbral_amarillo_dias) return "amarillo";
  return "verde";
}

export function etiquetaUrgencia(dias: number | null): string {
  if (dias === null) return "Sin fecha";
  if (dias < 0) return Math.abs(dias) === 1 ? "Venció hace 1 día" : `Venció hace ${Math.abs(dias)} días`;
  if (dias === 0) return "Vence hoy";
  if (dias === 1) return "Vence mañana";
  return `Vence en ${dias} días`;
}
