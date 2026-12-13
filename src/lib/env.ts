/** Variables de entorno del servidor. SUPABASE_URL y SUPABASE_ANON_KEY son las mismas que usaba la versión anterior. */
function requerida(...nombres: string[]): string {
  for (const n of nombres) {
    const v = process.env[n]?.trim();
    if (v) return v;
  }
  throw new Error(`Falta la variable de entorno ${nombres[0]}.`);
}

export const supabaseUrl = () => requerida("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL");
export const supabaseAnonKey = () => requerida("SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY");
export const supabaseServiceKey = () => requerida("SUPABASE_SERVICE_ROLE_KEY");
