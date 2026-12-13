import { redirect } from "next/navigation";
import { Navegacion } from "@/components/navegacion";
import { leerConfig, perfilActual, usuarioActual } from "@/lib/db/repo";
import { salir } from "@/lib/acciones/auth";
import { BOTON_PRIMARIO } from "@/components/ui";

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const [usuario, perfil, config] = await Promise.all([usuarioActual(), perfilActual(), leerConfig()]);
  if (!usuario) redirect("/login");
  if (!perfil) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-5">
        <h1 className="font-display text-2xl font-bold">Sin perfil activo</h1>
        <p className="text-sm text-soft">Su cuenta existe, pero todavía no tiene un perfil activo en la aplicación. Pídale a un administrador que lo active.</p>
        <form action={salir}><button className={BOTON_PRIMARIO}>Cerrar sesión</button></form>
      </main>
    );
  }
  return <Navegacion nombreApp={config.nombre_app} nombreEmpresa={config.nombre_empresa} perfil={{ nombre: perfil.nombre, rol: perfil.rol }} hijos={children} />;
}
