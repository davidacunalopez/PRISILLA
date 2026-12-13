import type { Metadata } from "next";
import Link from "next/link";
import { BotonConfirmar } from "@/components/boton-confirmar";
import { Icono } from "@/components/icono";
import { MensajeOk } from "@/components/mensaje-ok";
import { BOTON_PRIMARIO, EncabezadoPagina, Insignia, Vacio, cn } from "@/components/ui";
import { eliminarSeguro, renovarSeguro } from "@/lib/acciones/catalogos";
import { camiones, leerConfig, seguros } from "@/lib/db/repo";
import { hoyIso } from "@/lib/logica/fechas";
import { formatoCRC } from "@/lib/logica/formato";
import { segurosConAlerta } from "@/lib/logica/alertas";
import { mostrarFecha } from "@/lib/logica/fechas";

export const metadata: Metadata = { title: "Seguros" };
const FILTROS = ["Activo", "Renovado", "Cancelado", "todos"];
const PUNTO: Record<string, string> = { rojo: "bg-red-500", amarillo: "bg-amber-500", verde: "bg-emerald-500", gris: "bg-gray-400" };

export default async function PaginaSeguros({ searchParams }: { searchParams: Promise<{ estado?: string; ok?: string; error?: string }> }) {
  const q = await searchParams;
  const estado = FILTROS.includes(q.estado ?? "") ? q.estado! : "Activo";
  const [segs, cams, cfg] = await Promise.all([seguros(), camiones(), leerConfig()]);
  const filas = segurosConAlerta(segs.filter((s) => estado === "todos" || s.estado === estado), cams, cfg, hoyIso(), false);
  return (
    <>
      <EncabezadoPagina titulo="Seguros" subtitulo="Pólizas por camión con su semáforo de vencimiento." acciones={<Link href="/seguros/nuevo" className={BOTON_PRIMARIO}><Icono nombre="plus" className="h-4 w-4" /> Nueva póliza</Link>} />
      <MensajeOk ok={q.ok} error={q.error} />
      <div className="mb-4 flex flex-wrap gap-2">{FILTROS.map((f) => <Link key={f} href={`/seguros?estado=${f}`} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", f === estado ? "border-primary bg-primary/10 text-primary" : "border-line text-ink hover:bg-surface2")}>{f === "todos" ? "Todas" : f}</Link>)}</div>
      {filas.length ? (
        <div className="table-wrap rounded-2xl border border-line bg-surface card-shadow">
          <table className="data w-full min-w-[1000px] text-left text-sm">
            <thead className="bg-surface2"><tr><th className="px-4 py-3">Urgencia</th><th className="px-4 py-3">Camión</th><th className="px-4 py-3">Tipo</th><th className="px-4 py-3">Aseguradora</th><th className="px-4 py-3">Póliza</th><th className="px-4 py-3">Vigencia</th><th className="px-4 py-3">Límite de pago</th><th className="px-4 py-3">Prima</th><th className="px-4 py-3">Estado</th><th className="px-4 py-3" /></tr></thead>
            <tbody>
              {filas.map((s) => (
                <tr key={s.id_seguro} className="border-t border-line hover:bg-surface2/70">
                  <td className="px-4 py-3">{s.estado === "Activo" ? <span className="inline-flex items-center gap-2"><span className={cn("h-2.5 w-2.5 rounded-full", PUNTO[s.semaforo])} /><span className={cn("text-sm", s.semaforo === "rojo" ? "font-medium text-red-600" : s.semaforo === "amarillo" ? "text-amber-600" : "text-soft")}>{s.urgencia}</span></span> : <span className="text-soft">—</span>}</td>
                  <td className="px-4 py-3 font-medium">{s.placa}</td><td className="px-4 py-3">{s.tiposeguro}</td><td className="px-4 py-3">{s.aseguradora || "—"}</td><td className="px-4 py-3">{s.numeropoliza || "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3">{mostrarFecha(s.fechainicio)} – {s.fecha_fin_txt}</td><td className="whitespace-nowrap px-4 py-3">{mostrarFecha(s.fechaultimopago) || "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3">{s.montoprima === null ? "—" : formatoCRC(s.montoprima)}</td>
                  <td className="px-4 py-3"><Insignia tono={s.estado === "Activo" ? "verde" : "gris"}>{s.estado}</Insignia></td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <Link href={`/seguros/${s.id_seguro}/editar`} className="mr-3 text-primary hover:underline">Editar</Link>
                    {s.estado === "Activo" && <form action={renovarSeguro} className="mr-3 inline"><input type="hidden" name="id" value={s.id_seguro} /><BotonConfirmar mensaje="¿Renovar esta póliza? Se cierra el período actual y se abre el siguiente." className="text-primary hover:underline">Renovar</BotonConfirmar></form>}
                    <form action={eliminarSeguro} className="inline"><input type="hidden" name="id" value={s.id_seguro} /><BotonConfirmar mensaje="¿Eliminar esta póliza?">Eliminar</BotonConfirmar></form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Vacio texto="No hay pólizas con ese filtro." href="/seguros/nuevo" etiqueta="Registrar póliza" icono="shield" />}
    </>
  );
}
