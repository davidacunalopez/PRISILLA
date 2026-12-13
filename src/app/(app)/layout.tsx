import { redirect } from "next/navigation";
import { Navegacion } from "@/components/navegacion";
import { leerConfig, pendienteDeSegundoPaso, perfilActual, usuarioActual } from "@/lib/db/repo";
import { salir } from "@/lib/acciones/auth";
import { Alerta, BOTON_PRIMARIO } from "@/components/ui";
import { ultimaTarea } from "@/lib/db/tareas";
import { mostrarFecha } from "@/lib/logica/fechas";

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const [usuario, perfil, config] = await Promise.all([usuarioActual(), perfilActual(), leerConfig()]);
  if (!usuario) redirect((await pendienteDeSegundoPaso()) ? "/login/verificar" : "/login");
  if (!perfil) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-5">
        <h1 className="font-display text-2xl font-bold">Sin perfil activo</h1>
        <p className="text-sm text-soft">Su cuenta existe, pero todavía no tiene un perfil activo en la aplicación. Pídale a un administrador que lo active.</p>
        <form action={salir}><button className={BOTON_PRIMARIO}>Cerrar sesión</button></form>
      </main>
    );
  }
  // Solo el administrador ve el estado de los envíos automáticos: si falló o hace días que no corre, se lo decimos aquí.
  const tarea = perfil.rol === "admin" ? await ultimaTarea() : null;
  const horas = tarea ? (Date.now() - Date.parse(tarea.ejecutado_en)) / 36e5 : 0;
  const aviso = tarea && !tarea.ok
    ? <Alerta variante="danger" titulo={`El último envío de avisos falló (${mostrarFecha(tarea.ejecutado_en.slice(0, 10))})`} mensaje={`${tarea.detalle.errores?.[0] ?? tarea.detalle.mensaje ?? "Error desconocido."} Revise la cuenta de correo y las claves en Vercel; mientras tanto nadie recibe avisos.`} />
    : tarea && horas > 40 ? <Alerta variante="warning" titulo="Los avisos automáticos no se han enviado en más de un día" mensaje={`El último registro es del ${mostrarFecha(tarea.ejecutado_en.slice(0, 10))}. Revise la tarea programada en Vercel (Settings → Cron Jobs).`} /> : null;
  return <Navegacion nombreApp={config.nombre_app} nombreEmpresa={config.nombre_empresa} perfil={{ nombre: perfil.nombre, rol: perfil.rol }} hijos={<>{aviso}{children}</>} />;
}
