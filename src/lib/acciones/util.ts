import { redirect } from "next/navigation";
import { perfilActual } from "@/lib/db/repo";
import type { Perfil } from "@/lib/db/tipos";

export interface Estado { errores: string[]; ok?: string }
export const SIN_ESTADO: Estado = { errores: [] };

export const texto = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Exige sesión con perfil activo; si no, vuelve al login. */
export async function exigirPerfil(): Promise<Perfil> {
  const p = await perfilActual();
  if (!p) redirect("/login");
  return p;
}

export async function exigirAdmin(): Promise<Perfil> {
  const p = await exigirPerfil();
  if (p.rol !== "admin") throw new Error("Solo un administrador puede hacer esto.");
  return p;
}
