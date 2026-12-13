import { NextResponse, type NextRequest } from "next/server";
import { camiones, choferes, estaciones, perfilActual, viajes } from "@/lib/db/repo";
import { crearXlsx } from "@/lib/logica/xlsx";
import { COLUMNAS_EXPORT, celdasViaje, csvViajes, nombreExport, type FilaExport } from "@/lib/logica/exportar";
import { fechaDe, filtrarViajes, limpiarFiltros } from "@/lib/logica/viajes";

export const dynamic = "force-dynamic";

/** Descarga la bitácora filtrada (mismos filtros de la pantalla) en Excel o CSV. */
export async function GET(req: NextRequest) {
  if (!(await perfilActual())) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const q = Object.fromEntries(req.nextUrl.searchParams.entries());
  const { filtros } = limpiarFiltros(q);
  const [vs, ests, cams, chofs] = await Promise.all([viajes(), estaciones(), camiones(), choferes()]);
  const nombres = new Map(ests.map((e) => [e.id_empresa, e.nombreempresa]));
  const placas = new Map(cams.map((c) => [c.id_camion, c.placa]));
  const personas = new Map(chofs.map((c) => [c.id_chofer, c.nombre]));
  const filas: FilaExport[] = filtrarViajes(vs, filtros)
    .sort((a, b) => (fechaDe(a) ?? "").localeCompare(fechaDe(b) ?? ""))
    .map((viaje) => ({ viaje, salida: nombres.get(viaje.id_salida) ?? viaje.id_salida, llegada: nombres.get(viaje.id_llegada) ?? viaje.id_llegada, placa: placas.get(viaje.id_camion) ?? viaje.id_camion, chofer: personas.get(viaje.id_chofer) ?? viaje.id_chofer }));

  if (q.fmt === "csv") {
    return new NextResponse(csvViajes(filas), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nombreExport("csv")}"` } });
  }
  const datos = crearXlsx("Bitacora", [COLUMNAS_EXPORT, ...filas.map(celdasViaje)]);
  return new NextResponse(datos as unknown as BodyInit, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nombreExport("xlsx")}"` } });
}
