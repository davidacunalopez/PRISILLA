import { cache } from "react";
import { crearCliente } from "@/lib/supabase/servidor";
import {
  CONFIG_POR_DEFECTO, type Camion, type Chofer, type Config, type Estacion, type Gasto, type Perfil, type Seguro, type Viaje,
} from "./tipos";

export type Tabla = "camiones" | "seguros" | "estaciones" | "choferes" | "viajes" | "gasolina";

export const PK: Record<Tabla, string> = {
  camiones: "id_camion", seguros: "id_seguro", estaciones: "id_empresa", choferes: "id_chofer", viajes: "id_viaje", gasolina: "id_registro",
};
const PREFIJO: Record<Tabla, string> = { camiones: "CAM", seguros: "SEG", estaciones: "EMP", choferes: "CHF", viajes: "VIA", gasolina: "GAS" };
const PAGINA = 1000; // PostgREST devuelve como máximo 1000 filas por llamada

type Fila = Record<string, unknown>;
export interface ErrorDb { mensaje: string; codigo?: string }

/** Traduce un error de PostgREST a algo que se pueda mostrar. */
export function mensajeDeError(e: { code?: string; message?: string } | null | undefined): string {
  if (!e) return "Error desconocido.";
  if (e.code === "42501" || /row-level security/i.test(e.message ?? "")) return "No tiene permiso para esta acción.";
  if (e.code === "23505") return "Ya existe un registro con esos datos.";
  if (e.code === "23503") return e.message || "Ese registro está en uso por otros y no se puede cambiar así.";
  if (e.code === "23514") return "Algún dato no cumple las reglas (estado, moneda, fechas o montos). Revise el formulario.";
  return e.message || "No se pudo completar la operación.";
}

/**
 * Lee TODA una tabla una sola vez por petición (React la memoriza mientras dura el render). La primera página trae además el
 * total; si hay más de 1.000 filas el resto se pide EN PARALELO, así el tiempo casi no crece con el tamaño de la tabla.
 */
const leerTabla = cache(async (tabla: Tabla): Promise<Fila[]> => {
  const sb = await crearCliente();
  const pagina = (desde: number, contar: boolean) => sb.from(tabla).select("*", contar ? { count: "exact" } : undefined).order("creado_en", { ascending: true }).order(PK[tabla], { ascending: true }).range(desde, desde + PAGINA - 1);
  const primera = await pagina(0, true);
  if (primera.error) throw new Error(mensajeDeError(primera.error));
  const filas: Fila[] = [...(primera.data ?? [])];
  if (filas.length < PAGINA) return filas;
  if (typeof primera.count === "number") {
    const resto = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(primera.count / PAGINA) - 1) }, (_, i) => pagina((i + 1) * PAGINA, false)));
    for (const r of resto) { if (r.error) throw new Error(mensajeDeError(r.error)); filas.push(...(r.data ?? [])); }
    return filas;
  }
  for (let desde = PAGINA; ; desde += PAGINA) { // sin total disponible: de una en una
    const r = await pagina(desde, false);
    if (r.error) throw new Error(mensajeDeError(r.error));
    filas.push(...(r.data ?? []));
    if ((r.data?.length ?? 0) < PAGINA) return filas;
  }
});

export const camiones = () => leerTabla("camiones") as unknown as Promise<Camion[]>;
export const seguros = () => leerTabla("seguros") as unknown as Promise<Seguro[]>;
export const estaciones = () => leerTabla("estaciones") as unknown as Promise<Estacion[]>;
export const choferes = () => leerTabla("choferes") as unknown as Promise<Chofer[]>;
export const viajes = () => leerTabla("viajes") as unknown as Promise<Viaje[]>;
export const gastos = () => leerTabla("gasolina") as unknown as Promise<Gasto[]>;

export async function leerPorId<T = Fila>(tabla: Tabla, id: string): Promise<T | null> {
  const sb = await crearCliente();
  const { data, error } = await sb.from(tabla).select("*").eq(PK[tabla], id).maybeSingle();
  if (error) throw new Error(mensajeDeError(error));
  return (data as T) ?? null;
}

/**
 * ID nuevo («VIA-041»). Sale de un contador de la base de datos que solo avanza: un número borrado nunca se vuelve a usar
 * (importa porque los IDs aparecen en notas de renovación, enlaces y el historial de la IA). Si la función aún no existe,
 * se calcula el máximo + 1 como antes.
 */
async function siguienteId(tabla: Tabla): Promise<string> {
  const sb = await crearCliente();
  const { data, error } = await sb.rpc("siguiente_id", { p_tabla: tabla });
  if (!error && typeof data === "string" && data) return data;
  return siguienteIdPorMaximo(tabla);
}

async function siguienteIdPorMaximo(tabla: Tabla): Promise<string> {
  const sb = await crearCliente();
  const pk = PK[tabla];
  let maximo = 0;
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await sb.from(tabla).select(pk).like(pk, `${PREFIJO[tabla]}-%`).range(desde, desde + PAGINA - 1);
    if (error) throw new Error(mensajeDeError(error));
    for (const f of (data ?? []) as unknown as Fila[]) {
      const n = Number(String(f[pk]).split("-")[1]);
      if (Number.isFinite(n)) maximo = Math.max(maximo, n);
    }
    if ((data?.length ?? 0) < PAGINA) break;
  }
  return `${PREFIJO[tabla]}-${String(maximo + 1).padStart(3, "0")}`;
}

/** Inserta con un ID nuevo («VIA-001»…). Si otra petición tomó el mismo ID (clave duplicada) reintenta con el siguiente. */
export async function insertar<T = Fila>(tabla: Tabla, datos: Fila): Promise<{ fila?: T; error?: ErrorDb }> {
  const sb = await crearCliente();
  let ultimo: ErrorDb | undefined;
  for (let intento = 0; intento < 6; intento++) {
    const fila = { ...datos, [PK[tabla]]: datos[PK[tabla]] || (await siguienteId(tabla)) };
    const { data, error } = await sb.from(tabla).insert(fila).select().single();
    if (!error) return { fila: data as T };
    ultimo = { mensaje: mensajeDeError(error), codigo: error.code };
    if (error.code !== "23505" || datos[PK[tabla]]) break;
  }
  return { error: ultimo };
}

export async function actualizar(tabla: Tabla, id: string, cambios: Fila): Promise<{ error?: ErrorDb }> {
  const sb = await crearCliente();
  const { id: _ignorado, ...resto } = cambios as Fila & { id?: unknown };
  delete (resto as Fila)[PK[tabla]];
  const { data, error } = await sb.from(tabla).update(resto).eq(PK[tabla], id).select(PK[tabla]);
  if (error) return { error: { mensaje: mensajeDeError(error), codigo: error.code } };
  if (!data?.length) return { error: { mensaje: "No se encontró el registro (o no tiene permiso para cambiarlo)." } };
  return {};
}

/** Un mismo cambio para varios registros en UNA llamada (por ejemplo, repreciar los viajes de una ruta). */
export async function actualizarVarios(tabla: Tabla, ids: string[], cambios: Fila): Promise<{ n: number; error?: ErrorDb }> {
  if (!ids.length) return { n: 0 };
  const sb = await crearCliente();
  let n = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await sb.from(tabla).update(cambios).in(PK[tabla], ids.slice(i, i + 100)).select(PK[tabla]);
    if (error) return { n, error: { mensaje: mensajeDeError(error), codigo: error.code } };
    n += data?.length ?? 0;
  }
  return { n };
}

export async function eliminar(tabla: Tabla, id: string): Promise<{ error?: ErrorDb }> {
  const sb = await crearCliente();
  const { data, error } = await sb.from(tabla).delete().eq(PK[tabla], id).select(PK[tabla]);
  if (error) return { error: { mensaje: mensajeDeError(error), codigo: error.code } };
  if (!data?.length) return { error: { mensaje: "No se encontró el registro (o no tiene permiso para borrarlo)." } };
  return {};
}

// ------------------------------------------------------------------ configuración general

export const leerConfig = cache(async (): Promise<Config> => {
  const sb = await crearCliente();
  const { data } = await sb.from("configuracion").select("valor").eq("clave", "general").maybeSingle();
  return { ...CONFIG_POR_DEFECTO, ...((data?.valor as Partial<Config> | undefined) ?? {}) };
});

/** Fusiona los cambios con lo guardado (los campos que no se mencionan se conservan). */
export async function guardarConfig(parcial: Partial<Config>): Promise<{ error?: ErrorDb }> {
  const sb = await crearCliente();
  const { data } = await sb.from("configuracion").select("valor").eq("clave", "general").maybeSingle();
  const nuevo = { ...CONFIG_POR_DEFECTO, ...((data?.valor as Partial<Config> | undefined) ?? {}), ...parcial };
  const { error } = await sb.from("configuracion").upsert({ clave: "general", valor: nuevo }, { onConflict: "clave" });
  return error ? { error: { mensaje: mensajeDeError(error), codigo: error.code } } : {};
}

// ------------------------------------------------------------------ sesión y perfil

export const usuarioActual = cache(async (): Promise<{ correo: string } | null> => {
  const sb = await crearCliente();
  const { data } = await sb.auth.getClaims();
  const correo = data?.claims?.email;
  if (!(typeof correo === "string" && correo)) return null;
  // Con verificación en dos pasos activada, una sesión que aún no escribió el código no cuenta como iniciada.
  if (data?.claims?.aal !== "aal2" && (await faltaSegundoPaso(sb))) return null;
  return { correo: correo.toLowerCase() };
});

/** ¿La sesión existe pero falta el código de la verificación en dos pasos? */
export const pendienteDeSegundoPaso = cache(async (): Promise<boolean> => {
  const sb = await crearCliente();
  const { data } = await sb.auth.getClaims();
  if (!data?.claims?.email || data.claims.aal === "aal2") return false;
  return faltaSegundoPaso(sb);
});

/**
 * ¿La persona activó la verificación en dos pasos y esta sesión aún no la cumplió? Es una comodidad de la interfaz: quien
 * decide de verdad es la base de datos (RLS exige aal2). Por eso, si esta consulta falla, nunca debe tumbar el inicio de sesión.
 */
export async function faltaSegundoPaso(sb: Awaited<ReturnType<typeof crearCliente>>): Promise<boolean> {
  try {
    const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    return data?.nextLevel === "aal2" && data.currentLevel !== "aal2";
  } catch (e) {
    console.error("[mfa] No se pudo comprobar el segundo paso:", (e as Error).message);
    return false;
  }
}

/** Perfil activo de quien tiene la sesión, o null si no tiene (la base de datos también lo exige con RLS). */
export const perfilActual = cache(async (): Promise<Perfil | null> => {
  const usuario = await usuarioActual();
  if (!usuario) return null;
  const sb = await crearCliente();
  const { data } = await sb.from("perfiles").select("correo,nombre,rol,activo").eq("correo", usuario.correo).maybeSingle();
  return data && data.activo ? (data as Perfil) : null;
});

export async function listarPerfiles(): Promise<Perfil[]> {
  const sb = await crearCliente();
  const { data, error } = await sb.from("perfiles").select("correo,nombre,rol,activo").order("rol").order("correo");
  if (error) throw new Error(mensajeDeError(error));
  return (data ?? []) as Perfil[];
}
