import { crearCliente } from "@/lib/supabase/servidor";

export interface RegistroTarea { tarea: string; ejecutado_en: string; ok: boolean; detalle: { mensaje?: string; errores?: string[] } }

/** Última ejecución de la tarea programada (solo la puede leer un administrador por RLS). */
export async function ultimaTarea(): Promise<RegistroTarea | null> {
  try {
    const sb = await crearCliente();
    const { data } = await sb.from("registro_tareas").select("tarea,ejecutado_en,ok,detalle").order("ejecutado_en", { ascending: false }).limit(1).maybeSingle();
    return (data as RegistroTarea | null) ?? null;
  } catch { return null; }
}
