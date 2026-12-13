import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormularioGasto } from "@/components/formulario-gasto";
import { EncabezadoPagina } from "@/components/ui";
import { camiones, choferes, gastos } from "@/lib/db/repo";
import { hoyIso } from "@/lib/logica/fechas";

export const metadata: Metadata = { title: "Editar factura" };
export default async function PaginaEditarGasto({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [gs, cams, chofs] = await Promise.all([gastos(), camiones(), choferes()]);
  const gasto = gs.find((g) => g.id_registro === id);
  if (!gasto) notFound();
  const activos = new Set(chofs.filter((c) => c.estado === "Activo").map((c) => c.id_chofer));
  return (<><EncabezadoPagina seccion="Gasolina" titulo="Editar factura" />
    <FormularioGasto gasto={gasto} fechaInicial={hoyIso()} camiones={cams.filter((c) => c.estado === "Activo" || c.id_camion === gasto.id_camion).map((c) => ({ id: c.id_camion, placa: c.placa, chofer: activos.has(c.id_choferpredeterminado) ? c.id_choferpredeterminado : "" }))} choferes={chofs.filter((c) => c.estado === "Activo" || c.id_chofer === gasto.id_chofer).map((c) => ({ id: c.id_chofer, nombre: c.nombre }))} /></>);
}
