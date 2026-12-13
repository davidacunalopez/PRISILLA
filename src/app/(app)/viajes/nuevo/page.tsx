import type { Metadata } from "next";
import Link from "next/link";
import { FormularioViaje } from "@/components/formulario-viaje";
import { Alerta, BOTON_SECUNDARIO, EncabezadoPagina } from "@/components/ui";
import { leerPorId } from "@/lib/db/repo";
import type { Viaje } from "@/lib/db/tipos";
import { datosFormulario } from "../preparar-formulario";

export const metadata: Metadata = { title: "Registrar viaje" };

export default async function PaginaNuevoViaje({ searchParams }: { searchParams: Promise<{ repetir?: string; ok?: string }> }) {
  const { repetir, ok } = await searchParams;
  const anterior = repetir ? await leerPorId<Viaje>("viajes", repetir) : null;
  const d = await datosFormulario(null, anterior);
  return (
    <>
      <EncabezadoPagina seccion="Viajes" titulo="Registrar viaje" acciones={<Link href="/viajes" className={BOTON_SECUNDARIO}>Volver</Link>} />
      {ok === "creado_otro" && <Alerta variante="success" mensaje="Viaje guardado. Se conservaron fecha, ruta, camión y chofer: complete el contenedor y la guía del siguiente." />}
      <div className="max-w-5xl"><FormularioViaje {...d} repitiendo={!!anterior} /></div>
    </>
  );
}
