"use server";

import { redirect } from "next/navigation";
import { exigirAdmin, exigirPerfil, texto, type Estado } from "./util";
import { crearCliente } from "@/lib/supabase/servidor";
import { crearClienteDeServicio } from "@/lib/supabase/admin";
import { destinoSeguro } from "@/lib/logica/clave";

/** Verificación en dos pasos (TOTP): opcional, cada persona la activa en «Mi cuenta». Funciona con Google Authenticator, Microsoft Authenticator, Authy, etc. */

const CODIGO = /^\d{6}$/;
const limpiar = (c: string) => c.replace(/\s+/g, "");

export interface EstadoMfa { activo: boolean; factorId: string }

export async function estadoMfa(): Promise<EstadoMfa> {
  await exigirPerfil();
  const sb = await crearCliente();
  const { data } = await sb.auth.mfa.listFactors();
  const f = data?.totp?.find((x) => x.status === "verified");
  return { activo: !!f, factorId: f?.id ?? "" };
}

/** Empieza la activación: devuelve el QR y la clave para teclearla a mano. Descarta intentos anteriores sin terminar. */
export async function iniciarMfa(): Promise<{ errores: string[]; factorId?: string; qr?: string; clave?: string }> {
  await exigirPerfil();
  const sb = await crearCliente();
  const { data: lista } = await sb.auth.mfa.listFactors();
  if (lista?.totp?.some((f) => f.status === "verified")) return { errores: ["La verificación en dos pasos ya está activada."] };
  for (const f of [...(lista?.all ?? [])].filter((x) => x.status === "unverified")) await sb.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `BITACORA ${Date.now()}` });
  if (error || !data) return { errores: ["No se pudo iniciar la activación. Intente de nuevo."] };
  return { errores: [], factorId: data.id, qr: data.totp.qr_code, clave: data.totp.secret };
}

export async function confirmarMfa(factorId: string, codigo: string): Promise<Estado> {
  await exigirPerfil();
  const c = limpiar(codigo);
  if (!CODIGO.test(c)) return { errores: ["Escriba los 6 números que muestra su aplicación."] };
  const sb = await crearCliente();
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: c });
  if (error) return { errores: ["Ese código no es correcto o ya venció. Espere al siguiente e intente de nuevo."] };
  return { errores: [], ok: "Verificación en dos pasos activada. Desde ahora le pediremos un código al iniciar sesión." };
}

/** Para apagarla hay que demostrar que se tiene el teléfono: se pide un código vigente. */
export async function desactivarMfa(factorId: string, codigo: string): Promise<Estado> {
  await exigirPerfil();
  const c = limpiar(codigo);
  if (!CODIGO.test(c)) return { errores: ["Escriba los 6 números que muestra su aplicación."] };
  const sb = await crearCliente();
  const v = await sb.auth.mfa.challengeAndVerify({ factorId, code: c });
  if (v.error) return { errores: ["Ese código no es correcto o ya venció."] };
  const { error } = await sb.auth.mfa.unenroll({ factorId });
  if (error) return { errores: ["No se pudo desactivar. Intente de nuevo."] };
  return { errores: [], ok: "Verificación en dos pasos desactivada." };
}

/** Pantalla posterior al login: la sesión existe pero aún no ha demostrado el segundo paso. */
export async function verificarSegundoPaso(_p: Estado, f: FormData): Promise<Estado> {
  const sb = await crearCliente();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) redirect("/login");
  const c = limpiar(texto(f, "codigo"));
  if (!CODIGO.test(c)) return { errores: ["Escriba los 6 números que muestra su aplicación."] };
  const { data } = await sb.auth.mfa.listFactors();
  const factor = data?.totp?.find((x) => x.status === "verified");
  if (!factor) redirect(destinoSeguro(f.get("siguiente")));
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code: c });
  if (error) return { errores: ["Ese código no es correcto o ya venció. Espere al siguiente e intente de nuevo."] };
  redirect(destinoSeguro(f.get("siguiente")));
}

export async function cancelarSegundoPaso() {
  const sb = await crearCliente();
  await sb.auth.signOut();
  redirect("/login");
}

/** Rescate: si alguien pierde el teléfono, el administrador le quita la verificación (la persona podrá volver a activarla). */
export async function quitarMfaDe(correo: string): Promise<Estado> {
  await exigirAdmin();
  const admin = crearClienteDeServicio();
  const objetivo = correo.trim().toLowerCase();
  let userId = "";
  for (let pagina = 1; pagina <= 10 && !userId; pagina++) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: 200 });
    if (error) return { errores: ["No se pudo consultar la cuenta."] };
    userId = data.users.find((u) => u.email?.toLowerCase() === objetivo)?.id ?? "";
    if (data.users.length < 200) break;
  }
  if (!userId) return { errores: [`No existe una cuenta para ${objetivo}.`] };
  const { data: factores, error } = await admin.auth.admin.mfa.listFactors({ userId });
  if (error) return { errores: ["No se pudieron leer los factores de esa cuenta."] };
  if (!factores.factors.length) return { errores: [], ok: `${objetivo} no tenía verificación en dos pasos.` };
  for (const f of factores.factors) await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId });
  return { errores: [], ok: `Se quitó la verificación en dos pasos de ${objetivo}.` };
}
