import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormularioViaje } from "@/components/formulario-viaje";
import { BOTON_SECUNDARIO, EncabezadoPagina } from "@/components/ui";
import { eliminarViaje } from "@/lib/acciones/viajes";
import { leerPorId } from "@/lib/db/repo";
import type { Viaje } from "@/lib/db/tipos";
import { datosFormulario } from "../../preparar-formulario";
import { BotonConfirmar } from "@/components/boton-confirmar";
import { Icono } from "@/components/icono";

export const metadata: Metadata = { title: "Editar viaje" };

export default async function PaginaEditarViaje({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viaje = await leerPorId<Viaje>("viajes", id);
  if (!viaje) notFound();
  const d = await datosFormulario(viaje, null);
  return (
    <>
      <EncabezadoPagina seccion="Viajes" titulo="Editar viaje" acciones={<Link href="/viajes" className={BOTON_SECUNDARIO}>Volver</Link>} />
      <div className="max-w-5xl">
        <FormularioViaje {...d} repitiendo={false} />
        <form action={eliminarViaje} className="mt-4"><input type="hidden" name="id" value={id} /><BotonConfirmar mensaje="¿Eliminar este viaje?" className="inline-flex items-center gap-1.5 text-sm text-red-600 dark:text-red-400 hover:underline"><Icono nombre="trash" className="h-3.5 w-3.5" /> Eliminar</BotonConfirmar></form>
      </div>
    </>
  );
}
