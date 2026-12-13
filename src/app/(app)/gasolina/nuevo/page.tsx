import type { Metadata } from "next";
import { FormularioGasto } from "@/components/formulario-gasto";
import { EncabezadoPagina } from "@/components/ui";
import { camiones, choferes } from "@/lib/db/repo";
import { hoyIso } from "@/lib/logica/fechas";

export const metadata: Metadata = { title: "Nueva factura de combustible" };
export default async function PaginaNuevoGasto() {
  const [cams, chofs] = await Promise.all([camiones(), choferes()]);
  const activos = new Set(chofs.filter((c) => c.estado === "Activo").map((c) => c.id_chofer));
  return (<><EncabezadoPagina seccion="Gasolina" titulo="Nueva factura" />
    <FormularioGasto fechaInicial={hoyIso()} camiones={cams.filter((c) => c.estado === "Activo").map((c) => ({ id: c.id_camion, placa: c.placa, chofer: activos.has(c.id_choferpredeterminado) ? c.id_choferpredeterminado : "" }))} choferes={chofs.filter((c) => c.estado === "Activo").map((c) => ({ id: c.id_chofer, nombre: c.nombre }))} /></>);
}
