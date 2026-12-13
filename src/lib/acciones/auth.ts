"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { crearCliente } from "@/lib/supabase/servidor";
import { authRest, mensajeDeCambio } from "@/lib/supabase/auth-rest";
import { faltaSegundoPaso, usuarioActual } from "@/lib/db/repo";
import { destinoSeguro, erroresDeClaveNueva } from "@/lib/logica/clave";
import { texto, type Estado } from "./util";

const SIN_PERFIL = "Su cuenta existe, pero todavía no tiene un perfil activo en la aplicación. Pídale a un administrador que lo active.";
const NO_CONFIGURADA = "La aplicación no está configurada: faltan SUPABASE_URL y SUPABASE_ANON_KEY en las variables de entorno de Vercel. Después hay que volver a desplegar.";

export async function iniciarSesion(_previo: Estado, f: FormData): Promise<Estado> {
  const correo = texto(f, "correo");
  const clave = String(f.get("clave") ?? "");
  if (!correo || !clave) return { errores: ["Escriba su correo y su contraseña."] };
  let sb;
  try { sb = await crearCliente(); } catch { return { errores: [NO_CONFIGURADA] }; }
  const { error } = await sb.auth.signInWithPassword({ email: correo, password: clave });
  if (error) return { errores: [error.status && error.status >= 500 ? "No se pudo conectar con el servicio de acceso. Intente de nuevo." : "Correo o contraseña incorrectos."] };
  // Tener cuenta no basta: hace falta un perfil activo (la base de datos también lo exige con RLS).
  const { data: perfil } = await sb.from("perfiles").select("activo").eq("correo", correo.toLowerCase()).maybeSingle();
  if (!perfil?.activo) { await sb.auth.signOut(); return { errores: [SIN_PERFIL] }; }
  // Si activó la verificación en dos pasos, la sesión todavía vale poco hasta que escriba el código.
  if (await faltaSegundoPaso(sb)) redirect(`/login/verificar?siguiente=${encodeURIComponent(destinoSeguro(f.get("siguiente")))}`);
  redirect(destinoSeguro(f.get("siguiente")));
}

export async function salir() {
  const sb = await crearCliente();
  await sb.auth.signOut();
  redirect("/login");
}

async function urlPublica(): Promise<string> {
  if (process.env.APP_URL?.trim()) return process.env.APP_URL.trim().replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Siempre la misma respuesta, exista o no la cuenta. Usa el flujo con el permiso en el fragmento de la URL: funciona desde otro dispositivo. */
export async function pedirRecuperacion(_previo: Estado, f: FormData): Promise<Estado> {
  const correo = texto(f, "correo");
  if (correo.includes("@")) {
    try { await authRest("recover", { cuerpo: { email: correo }, parametros: { redirect_to: `${await urlPublica()}/restablecer` } }); } catch { /* no revelar nada */ }
  }
  return { errores: [], ok: "Si ese correo tiene una cuenta, le enviamos un enlace para elegir una contraseña nueva. Revise también la carpeta de spam; el enlace vence en una hora." };
}

/** Fija la contraseña nueva con el permiso temporal que Supabase puso en el enlace del correo. */
export async function restablecerClave(_previo: Estado, f: FormData): Promise<Estado> {
  const token = texto(f, "token");
  const errores = erroresDeClaveNueva(String(f.get("nueva") ?? ""), String(f.get("confirmacion") ?? ""));
  if (errores.length) return { errores };
  if (!token) return { errores: ["El enlace no es válido. Pida uno nuevo."] };
  const r = await authRest("user", { metodo: "PUT", cuerpo: { password: String(f.get("nueva")) }, token });
  if (!r.ok) return { errores: [await mensajeDeCambio(r)] };
  redirect("/login?ok=clave");
}

/** Cambio desde «Mi cuenta»: pide la contraseña actual y la verifica antes de cambiarla. */
export async function cambiarClave(_previo: Estado, f: FormData): Promise<Estado> {
  const usuario = await usuarioActual();
  if (!usuario) redirect("/login");
  const actual = String(f.get("actual") ?? "");
  const nueva = String(f.get("nueva") ?? "");
  const errores = erroresDeClaveNueva(nueva, String(f.get("confirmacion") ?? ""), usuario.correo, actual);
  if (errores.length) return { errores };
  const verificacion = await authRest("token", { cuerpo: { email: usuario.correo, password: actual }, parametros: { grant_type: "password" } });
  if (!verificacion.ok) return { errores: ["La contraseña actual no es correcta."] };
  const { access_token } = (await verificacion.json()) as { access_token: string };
  const r = await authRest("user", { metodo: "PUT", cuerpo: { password: nueva }, token: access_token });
  if (!r.ok) return { errores: [await mensajeDeCambio(r)] };
  redirect("/cuenta?ok=clave");
}
