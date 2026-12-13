import type { Metadata } from "next";
import { FormularioSeguro } from "@/components/formulario-seguro";
import { EncabezadoPagina } from "@/components/ui";
import { camiones } from "@/lib/db/repo";

export const metadata: Metadata = { title: "Nueva póliza" };
export default async function PaginaNuevoSeguro({ searchParams }: { searchParams: Promise<{ camion?: string }> }) {
  const { camion } = await searchParams;
  const cams = (await camiones()).filter((c) => c.estado === "Activo").map((c) => ({ id: c.id_camion, placa: c.placa }));
  return (<><EncabezadoPagina seccion="Seguros" titulo="Nueva póliza" /><FormularioSeguro camiones={cams} camionInicial={camion} /></>);
}
