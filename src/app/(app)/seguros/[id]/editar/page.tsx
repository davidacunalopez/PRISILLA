import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormularioSeguro } from "@/components/formulario-seguro";
import { EncabezadoPagina } from "@/components/ui";
import { camiones, seguros } from "@/lib/db/repo";

export const metadata: Metadata = { title: "Editar póliza" };
export default async function PaginaEditarSeguro({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [segs, cams] = await Promise.all([seguros(), camiones()]);
  const seguro = segs.find((s) => s.id_seguro === id);
  if (!seguro) notFound();
  return (<><EncabezadoPagina seccion="Seguros" titulo="Editar póliza" /><FormularioSeguro seguro={seguro} camiones={cams.filter((c) => c.estado === "Activo" || c.id_camion === seguro.id_camion).map((c) => ({ id: c.id_camion, placa: c.placa }))} /></>);
}
