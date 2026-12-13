import type { Metadata } from "next";
import { Alerta, EncabezadoPagina, Tarjeta } from "@/components/ui";
import { perfilActual } from "@/lib/db/repo";
import { contarDispositivos, leerPrefsDeAvisos } from "@/lib/db/avisos";
import { leerConfig } from "@/lib/db/repo";
import { estadoCorreo } from "@/lib/servicios/notificaciones";
import { pushListo } from "@/lib/servicios/push";
import { estadoMfa } from "@/lib/acciones/mfa";
import { FormularioClave } from "./formulario-clave";
import { SegundoPaso } from "./segundo-paso";
import { PreferenciasAvisos } from "./preferencias-avisos";

export const metadata: Metadata = { title: "Mi cuenta" };

export default async function PaginaCuenta({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const [perfil, { ok }] = await Promise.all([perfilActual(), searchParams]);
  const mfa = perfil ? await estadoMfa() : { activo: false, factorId: "" };
  const [prefs, dispositivos, cfg] = perfil ? await Promise.all([leerPrefsDeAvisos(perfil.correo), contarDispositivos(perfil.correo), leerConfig()]) : [null, 0, null];
  return (
    <>
      <EncabezadoPagina titulo="Mi cuenta" subtitulo="Sus datos de acceso, sus avisos y el cambio de contraseña." />
      {ok === "clave" && <Alerta variante="success" mensaje="Contraseña cambiada correctamente." />}
      <Tarjeta titulo="Datos" className="max-w-xl">
        <dl className="grid gap-3 text-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-soft">Nombre</dt><dd className="font-medium">{perfil?.nombre}</dd>
          <dt className="text-soft">Correo</dt><dd className="break-all font-medium">{perfil?.correo}</dd>
          <dt className="text-soft">Rol</dt><dd className="font-medium">{perfil?.rol === "admin" ? "Administrador" : "Operadora"}</dd>
        </dl>
      </Tarjeta>
      <div className="mt-6" />
      {perfil && prefs && cfg && (
        <Tarjeta titulo="Notificaciones" subtitulo="Usted decide qué avisos recibe y por dónde. Lo que elija aquí es solo para su cuenta." className="max-w-3xl">
          <PreferenciasAvisos prefs={prefs} correo={perfil.correo} smtpListo={estadoCorreo(cfg).smtpListo} pushListo={pushListo()} dispositivos={dispositivos} />
        </Tarjeta>
      )}
      <div className="mt-6" />
      <Tarjeta titulo="Verificación en dos pasos" subtitulo="Opcional. Protege su cuenta aunque alguien conozca su contraseña." className="max-w-3xl"><SegundoPaso activo={mfa.activo} factorId={mfa.factorId} /></Tarjeta>
      <div className="mt-6" />
      <Tarjeta titulo="Cambiar contraseña" subtitulo="Por seguridad, escriba primero la contraseña actual." className="max-w-xl"><FormularioClave /></Tarjeta>
    </>
  );
}
