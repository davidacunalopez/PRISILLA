import type { Metadata } from "next";
import Link from "next/link";
import { BotonConfirmar } from "@/components/boton-confirmar";
import { Icono } from "@/components/icono";
import { MensajeOk } from "@/components/mensaje-ok";
import { TablaDatos, type ColumnaTabla } from "@/components/tabla-datos";
import { BOTON_PRIMARIO, EncabezadoPagina, Insignia, Vacio, cn } from "@/components/ui";
import { eliminarSeguro, renovarSeguro } from "@/lib/acciones/catalogos";
import { camiones, leerConfig, seguros } from "@/lib/db/repo";
import { aIso, hoyIso } from "@/lib/logica/fechas";
import { formatoCRC } from "@/lib/logica/formato";
import { segurosConAlerta } from "@/lib/logica/alertas";
import { mostrarFecha } from "@/lib/logica/fechas";

export const metadata: Metadata = { title: "Seguros" };
const COLUMNAS_SEGUROS: ColumnaTabla[] = [
  { clave: "urgencia", titulo: "Urgencia", sinSalto: true }, { clave: "camion", titulo: "Camión", fija: true }, { clave: "tipo", titulo: "Tipo" }, { clave: "aseguradora", titulo: "Aseguradora" }, { clave: "poliza", titulo: "Póliza" },
  { clave: "vigencia", titulo: "Vigencia", sinSalto: true }, { clave: "pago", titulo: "Límite de pago", sinSalto: true }, { clave: "prima", titulo: "Prima", alinear: "der", sinSalto: true }, { clave: "estado", titulo: "Estado" },
];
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
        <TablaDatos id="seguros" etiqueta="pólizas" columnas={COLUMNAS_SEGUROS} filas={filas.map((s) => ({
          id: s.id_seguro,
          valores: { urgencia: s.estado === "Activo" ? s.dias : 99999, camion: s.placa, tipo: s.tiposeguro, aseguradora: s.aseguradora, poliza: s.numeropoliza, vigencia: aIso(s.fechafin) ?? "", pago: aIso(s.fechaultimopago) ?? "", prima: s.montoprima, estado: s.estado },
          buscar: `${s.urgencia} ${s.fecha_fin_txt}`,
          apagada: s.estado !== "Activo",
          celdas: {
            urgencia: s.estado === "Activo" ? <span className="inline-flex items-center gap-2"><span className={cn("h-2.5 w-2.5 rounded-full", PUNTO[s.semaforo])} /><span className={cn("text-sm", s.semaforo === "rojo" ? "font-medium text-red-600 dark:text-red-400" : s.semaforo === "amarillo" ? "text-amber-600 dark:text-amber-400" : "text-soft")}>{s.urgencia}</span></span> : <span className="text-soft">—</span>,
            camion: <span className="font-medium">{s.placa}</span>, tipo: s.tiposeguro, aseguradora: s.aseguradora || "—", poliza: s.numeropoliza || "—",
            vigencia: `${mostrarFecha(s.fechainicio)} – ${s.fecha_fin_txt}`, pago: mostrarFecha(s.fechaultimopago) || "—", prima: s.montoprima === null ? "—" : formatoCRC(s.montoprima),
            estado: <Insignia tono={s.estado === "Activo" ? "verde" : "gris"}>{s.estado}</Insignia>,
          },
          acciones: (
            <>
              <Link href={`/seguros/${s.id_seguro}/editar`} className="text-primary hover:underline">Editar</Link>
              {s.estado === "Activo" && <form action={renovarSeguro} className="inline"><input type="hidden" name="id" value={s.id_seguro} /><BotonConfirmar mensaje="¿Renovar esta póliza? Se cierra el período actual y se abre el siguiente." className="text-primary hover:underline">Renovar</BotonConfirmar></form>}
              <form action={eliminarSeguro} className="inline"><input type="hidden" name="id" value={s.id_seguro} /><BotonConfirmar mensaje="¿Eliminar esta póliza?">Eliminar</BotonConfirmar></form>
            </>
          ),
        }))} />
      ) : <Vacio texto="No hay pólizas con ese filtro." href="/seguros/nuevo" etiqueta="Registrar póliza" icono="shield" />}
    </>
  );
}
