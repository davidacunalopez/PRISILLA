"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { crearCliente } from "@/lib/supabase/servidor";
import { listarPerfiles, mensajeDeError } from "@/lib/db/repo";
import { exigirAdmin, texto, type Estado } from "./util";

const CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ROLES = ["admin", "operadora"];

function validar(correo: string, nombre: string, rol: string): string[] {
  const e: string[] = [];
  if (!CORREO.test(correo) || correo.length > 200) e.push("Escriba un correo válido.");
  if (!nombre || nombre.length > 80) e.push("El nombre es obligatorio (hasta 80 caracteres).");
  if (!ROLES.includes(rol)) e.push("El rol debe ser Administrador u Operadora.");
  return e;
}

export async function crearPerfil(_p: Estado, f: FormData): Promise<Estado> {
  await exigirAdmin();
  const correo = texto(f, "correo").toLowerCase(), nombre = texto(f, "nombre"), rol = texto(f, "rol");
  const errores = validar(correo, nombre, rol);
  if (errores.length) return { errores };
  const sb = await crearCliente();
  const { error } = await sb.from("perfiles").insert({ correo, nombre, rol, activo: true });
  if (error) return { errores: [error.code === "23505" ? "Ya existe un perfil con ese correo." : mensajeDeError(error)] };
  revalidatePath("/usuarios");
  redirect("/usuarios?ok=creado");
}

/** Cambia nombre, rol o estado. Nadie puede quitarse su propio acceso ni dejar la app sin administradores. */
export async function actualizarPerfil(_p: Estado, f: FormData): Promise<Estado> {
  const yo = await exigirAdmin();
  const correo = texto(f, "correo").toLowerCase(), nombre = texto(f, "nombre"), rol = texto(f, "rol"), activo = f.get("activo") === "on";
  const perfiles = await listarPerfiles();
  const actual = perfiles.find((p) => p.correo === correo);
  if (!actual) return { errores: ["Ese perfil no existe."] };
  const errores = validar(correo, nombre, rol);
  if (errores.length) return { errores };
  if (correo === yo.correo && (rol !== "admin" || !activo)) return { errores: ["No puede quitarse a sí mismo el rol de administrador ni desactivar su propio perfil."] };
  const quedan = perfiles.filter((p) => p.rol === "admin" && p.activo && p.correo !== correo);
  if (actual.rol === "admin" && actual.activo && (rol !== "admin" || !activo) && !quedan.length) return { errores: ["Debe quedar al menos un administrador activo."] };
  const sb = await crearCliente();
  const { error } = await sb.from("perfiles").update({ nombre, rol, activo }).eq("correo", correo);
  if (error) return { errores: [mensajeDeError(error)] };
  revalidatePath("/usuarios");
  redirect("/usuarios?ok=actualizado");
}
