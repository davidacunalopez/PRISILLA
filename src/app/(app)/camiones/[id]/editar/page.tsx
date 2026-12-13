import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormularioCamion } from "@/components/formularios-catalogo";
import { EncabezadoPagina } from "@/components/ui";
import { camiones, choferes, leerConfig } from "@/lib/db/repo";

export const metadata: Metadata = { title: "Editar camión" };

export default async function PaginaEditarCamion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [cfg, cams, chofs] = await Promise.all([leerConfig(), camiones(), choferes()]);
  const camion = cams.find((c) => c.id_camion === id);
  if (!camion) notFound();
  const marcas = [...new Map([...cfg.marcas_camiones, ...cams.map((c) => c.marca)].filter(Boolean).map((m) => [m.toLowerCase(), m])).values()].sort((a, b) => a.localeCompare(b, "es"));
  return (<><EncabezadoPagina seccion="Camiones" titulo="Editar camión" /><FormularioCamion camion={camion} marcas={marcas} choferes={chofs.filter((c) => c.estado === "Activo" || c.id_chofer === camion.id_choferpredeterminado).map((c) => ({ id: c.id_chofer, nombre: c.nombre }))} /></>);
}
