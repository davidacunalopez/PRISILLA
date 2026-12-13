import { supabaseAnonKey, supabaseUrl } from "@/lib/env";

/** Llamada directa a Supabase Auth (GoTrue) sin tocar cookies ni sesiones del navegador. */
export async function authRest(ruta: string, init: { metodo?: string; cuerpo?: unknown; token?: string; parametros?: Record<string, string> } = {}): Promise<Response> {
  const url = new URL(`${supabaseUrl()}/auth/v1/${ruta}`);
  for (const [k, v] of Object.entries(init.parametros ?? {})) url.searchParams.set(k, v);
  return fetch(url, {
    method: init.metodo ?? "POST",
    headers: { apikey: supabaseAnonKey(), "Content-Type": "application/json", ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
    body: init.cuerpo === undefined ? undefined : JSON.stringify(init.cuerpo),
    cache: "no-store",
  });
}

/** Traduce el rechazo de Supabase al cambiar la contraseña. */
export async function mensajeDeCambio(r: Response): Promise<string> {
  let codigo = "";
  try { codigo = String((await r.json())?.error_code ?? ""); } catch { /* sin cuerpo */ }
  if (codigo === "same_password") return "La contraseña nueva debe ser distinta de la actual.";
  if (codigo === "weak_password") return "Supabase considera débil esa contraseña (puede estar en listas de contraseñas filtradas). Elija otra.";
  if (r.status === 401 || r.status === 403) return "El enlace o la sesión ya no son válidos. Pida un enlace nuevo.";
  return "No se pudo cambiar la contraseña. Intente de nuevo.";
}
