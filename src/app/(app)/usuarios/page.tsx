import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alerta, EncabezadoPagina, Tarjeta } from "@/components/ui";
import { listarPerfiles, perfilActual } from "@/lib/db/repo";
import { FormularioUsuarios } from "./formulario-usuarios";

export const metadata: Metadata = { title: "Usuarios" };

export default async function PaginaUsuarios({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const [perfil, { ok }] = await Promise.all([perfilActual(), searchParams]);
  if (perfil?.rol !== "admin") notFound();
  const perfiles = await listarPerfiles();
  return (
    <>
      <EncabezadoPagina titulo="Usuarios" subtitulo="Quién puede entrar a la aplicación y con qué rol." />
      {ok === "creado" && <Alerta variante="success" mensaje="Perfil creado. Ahora la persona ya puede entrar con su cuenta." />}
      {ok === "actualizado" && <Alerta variante="success" mensaje="Perfil actualizado." />}
      <Tarjeta titulo="Perfiles" subtitulo="Administrador: ve y cambia todo, incluida esta pantalla. Operadora: usa la bitácora, rutas, gasolina, camiones, seguros y choferes." className="max-w-5xl">
        <FormularioUsuarios perfiles={perfiles} yo={perfil.correo} />
      </Tarjeta>
    </>
  );
}
