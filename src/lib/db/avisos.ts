import { crearCliente } from "@/lib/supabase/servidor";
import { normalizarPrefs, type PrefsAvisos } from "@/lib/logica/avisos";

/** Preferencias de avisos de una persona (RLS: solo puede leer las suyas). */
export async function leerPrefsDeAvisos(correo: string): Promise<PrefsAvisos> {
  const sb = await crearCliente();
  const { data } = await sb.from("preferencias_avisos").select("valor").eq("correo", correo).maybeSingle();
  return normalizarPrefs(data?.valor);
}

export async function contarDispositivos(correo: string): Promise<number> {
  const sb = await crearCliente();
  const { count } = await sb.from("suscripciones_push").select("endpoint", { count: "exact", head: true }).eq("correo", correo);
  return count ?? 0;
}
