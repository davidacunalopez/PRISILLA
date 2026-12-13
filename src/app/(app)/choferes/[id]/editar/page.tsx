import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormularioChofer } from "@/components/formularios-catalogo";
import { EncabezadoPagina } from "@/components/ui";
import { choferes } from "@/lib/db/repo";

export const metadata: Metadata = { title: "Editar chofer" };
export default async function PaginaEditarChofer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const chofer = (await choferes()).find((c) => c.id_chofer === id);
  if (!chofer) notFound();
  return (<><EncabezadoPagina seccion="Choferes" titulo="Editar chofer" /><FormularioChofer chofer={chofer} /></>);
}
