import type { Metadata } from "next";
import { Alerta, EncabezadoPagina, Tarjeta } from "@/components/ui";
import { perfilActual } from "@/lib/db/repo";
import { FormularioClave } from "./formulario-clave";

export const metadata: Metadata = { title: "Mi cuenta" };

export default async function PaginaCuenta({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const [perfil, { ok }] = await Promise.all([perfilActual(), searchParams]);
  return (
    <>
      <EncabezadoPagina titulo="Mi cuenta" subtitulo="Sus datos de acceso y el cambio de contraseña." />
      {ok === "clave" && <Alerta variante="success" mensaje="Contraseña cambiada correctamente." />}
      <Tarjeta titulo="Datos" className="max-w-xl">
        <dl className="grid gap-3 text-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-soft">Nombre</dt><dd className="font-medium">{perfil?.nombre}</dd>
          <dt className="text-soft">Correo</dt><dd className="break-all font-medium">{perfil?.correo}</dd>
          <dt className="text-soft">Rol</dt><dd className="font-medium">{perfil?.rol === "admin" ? "Administrador" : "Operadora"}</dd>
        </dl>
      </Tarjeta>
      <div className="mt-6" />
      <Tarjeta titulo="Cambiar contraseña" subtitulo="Por seguridad, escriba primero la contraseña actual." className="max-w-xl"><FormularioClave /></Tarjeta>
    </>
  );
}
