import { createClient } from "@supabase/supabase-js";
import { supabaseServiceKey, supabaseUrl } from "@/lib/env";

/** Solo para tareas programadas (cron de correos): no hay una persona con sesión. Salta RLS: usar con cuidado. */
export function crearClienteDeServicio() {
  return createClient(supabaseUrl(), supabaseServiceKey(), { auth: { persistSession: false, autoRefreshToken: false } });
}
