import type { Metadata } from "next";
import { FormularioCamion } from "@/components/formularios-catalogo";
import { EncabezadoPagina } from "@/components/ui";
import { camiones, choferes, leerConfig } from "@/lib/db/repo";

export const metadata: Metadata = { title: "Nuevo camión" };

export default async function PaginaNuevoCamion() {
  const [cfg, cams, chofs] = await Promise.all([leerConfig(), camiones(), choferes()]);
  const marcas = [...new Map([...cfg.marcas_camiones, ...cams.map((c) => c.marca)].filter(Boolean).map((m) => [m.toLowerCase(), m])).values()].sort((a, b) => a.localeCompare(b, "es"));
  return (<><EncabezadoPagina seccion="Camiones" titulo="Nuevo camión" /><FormularioCamion marcas={marcas} choferes={chofs.filter((c) => c.estado === "Activo").map((c) => ({ id: c.id_chofer, nombre: c.nombre }))} /></>);
}
