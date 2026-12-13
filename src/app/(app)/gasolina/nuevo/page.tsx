import type { Metadata } from "next";
import { FormularioGasto } from "@/components/formulario-gasto";
import { MensajeOk } from "@/components/mensaje-ok";
import { EncabezadoPagina } from "@/components/ui";
import { camiones, choferes, gastos } from "@/lib/db/repo";
import { hoyIso } from "@/lib/logica/fechas";

export const metadata: Metadata = { title: "Nueva factura de combustible" };
export default async function PaginaNuevoGasto({ searchParams }: { searchParams: Promise<{ repetir?: string; ok?: string }> }) {
  const { repetir, ok } = await searchParams;
  const [cams, chofs, gs] = await Promise.all([camiones(), choferes(), gastos()]);
  const base = repetir ? gs.find((g) => g.id_registro === repetir) : undefined;
  const activos = new Set(chofs.filter((c) => c.estado === "Activo").map((c) => c.id_chofer));
  return (<><EncabezadoPagina seccion="Gasolina" titulo="Nueva factura" /><MensajeOk ok={ok} />
    <FormularioGasto base={base} fechaInicial={hoyIso()} camiones={cams.filter((c) => c.estado === "Activo").map((c) => ({ id: c.id_camion, placa: c.placa, chofer: activos.has(c.id_choferpredeterminado) ? c.id_choferpredeterminado : "" }))} choferes={chofs.filter((c) => c.estado === "Activo").map((c) => ({ id: c.id_chofer, nombre: c.nombre }))} /></>);
}
