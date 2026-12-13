import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormularioEstacion } from "@/components/formularios-catalogo";
import { EncabezadoPagina } from "@/components/ui";
import { estaciones } from "@/lib/db/repo";

export const metadata: Metadata = { title: "Editar estación" };
export default async function PaginaEditarEstacion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const estacion = (await estaciones()).find((e) => e.id_empresa === id);
  if (!estacion) notFound();
  return (<><EncabezadoPagina seccion="Estaciones" titulo="Editar estación" /><FormularioEstacion estacion={estacion} /></>);
}
