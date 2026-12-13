import type { Metadata } from "next";
import Link from "next/link";
import { Icono } from "@/components/icono";
import { BOTON_PRIMARIO, BOTON_SECUNDARIO, Stat, Vacio, cn } from "@/components/ui";
import { TablaDatos, type ColumnaTabla } from "@/components/tabla-datos";
import { renovarSeguro } from "@/lib/acciones/catalogos";
import { camiones, estaciones, gastos, leerConfig, seguros, viajes } from "@/lib/db/repo";
import { hoyIso, mostrarFecha, semanaIso } from "@/lib/logica/fechas";
import { formatoCRC, formatoUSD, aNumero } from "@/lib/logica/formato";
import { resumenAlertas } from "@/lib/logica/alertas";
import { esEnviado, fechaDe } from "@/lib/logica/viajes";

export const metadata: Metadata = { title: "Tablero" };
const COLUMNAS_POLIZAS: ColumnaTabla[] = [{ clave: "urgencia", titulo: "Urgencia", fija: true, sinSalto: true }, { clave: "camion", titulo: "Camión" }, { clave: "tipo", titulo: "Tipo" }, { clave: "aseguradora", titulo: "Aseguradora" }, { clave: "vence", titulo: "Vence", sinSalto: true }];
const COLUMNAS_RECIENTES: ColumnaTabla[] = [{ clave: "fecha", titulo: "Fecha", fija: true, sinSalto: true }, { clave: "ruta", titulo: "Ruta" }, { clave: "contenedor", titulo: "Contenedor" }, { clave: "estado", titulo: "Estado" }];
const PUNTO: Record<string, string> = { rojo: "bg-red-500", amarillo: "bg-amber-500", verde: "bg-emerald-500", gris: "bg-gray-400" };

export default async function PaginaTablero() {
  const [segs, cams, vs, gs, ests, cfg] = await Promise.all([seguros(), camiones(), viajes(), gastos(), estaciones(), leerConfig()]);
  const hoy = hoyIso();
  const alertas = resumenAlertas(segs, cams, cfg, hoy);
  const { anio, semana } = semanaIso(hoy);
  const deLaSemana = vs.filter((v) => { const f = fechaDe(v); return f && semanaIso(f).anio === anio && semanaIso(f).semana === semana; });
  const pendientes = deLaSemana.filter((v) => !esEnviado(v)).length;
  const totalCrc = deLaSemana.filter((v) => (v.moneda || "CRC") === "CRC").reduce((s, v) => s + aNumero(v.precio), 0);
  const totalUsd = deLaSemana.filter((v) => v.moneda === "USD").reduce((s, v) => s + aNumero(v.precio), 0);
  const nombres = new Map(ests.map((e) => [e.id_empresa, e.nombreempresa]));
  const recientes = [...vs].sort((a, b) => (fechaDe(b) ?? "").localeCompare(fechaDe(a) ?? "")).slice(0, 6);
  const totalGas = gs.reduce((s, g) => s + aNumero(g.montototal), 0);

  return (
    <>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4 lg:mb-7 lg:pb-6">
        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-soft">Tablero</p><h2 className="font-display text-2xl font-bold sm:text-3xl lg:text-4xl">Buen día</h2>
          <p className="mt-1 max-w-xl text-sm text-soft">Semáforo de pólizas en vivo. Los días restantes se calculan al abrir.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/seguros/nuevo" className={BOTON_PRIMARIO}><Icono nombre="shield" className="h-4 w-4" /> Registrar póliza</Link>
          <Link href="/viajes/nuevo" className={BOTON_SECUNDARIO}><Icono nombre="route" className="h-4 w-4" /> Nuevo viaje</Link>
        </div>
      </header>

      <section className="mb-6 overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 via-surface to-accent/10 p-5 card-shadow sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary"><Icono nombre="route" className="h-4 w-4" /> Semana {semana} en curso</p>
            <div className="mt-3 flex flex-wrap items-end gap-x-8 gap-y-3">
              <div><p className="font-display text-4xl font-bold leading-none">{deLaSemana.length}</p><p className="mt-1 text-sm text-soft">viaje(s) registrados</p></div>
              <div><p className={cn("font-display text-4xl font-bold leading-none", pendientes ? "text-accent" : "text-emerald-600 dark:text-emerald-400")}>{pendientes}</p><p className="mt-1 text-sm text-soft">sin enviar a la contadora</p></div>
              <div><p className="font-display text-2xl font-bold leading-none">{formatoCRC(totalCrc)}{totalUsd > 0 && <> <span className="text-soft">+</span> {formatoUSD(totalUsd)}</>}</p><p className="mt-1 text-sm text-soft">tarifas de la semana</p></div>
            </div>
          </div>
          <div className="flex flex-col items-start gap-2">
            {pendientes ? <Link href="/viajes?enviada=no" className={BOTON_PRIMARIO + " px-5"}>Ver pendientes <Icono nombre="arrow-right" className="h-4 w-4" /></Link>
              : <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-2.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400 dark:border-emerald-900/50 dark:bg-emerald-500/10 dark:text-emerald-400"><Icono nombre="check-circle" className="h-4 w-4" /> Todo enviado</span>}
            <p className="text-xs text-soft">Corte: lunes al mediodía</p>
          </div>
        </div>
      </section>

      <section className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat etiqueta="Vencidos o críticos" valor={alertas.rojos.length} pista={`Umbral rojo (≤ ${cfg.umbral_rojo_dias} días o vencido)`} tono="danger" />
        <Stat etiqueta="Por vencer" valor={alertas.amarillos.length} pista={`Umbral amarillo (${cfg.umbral_rojo_dias + 1}–${cfg.umbral_amarillo_dias} días)`} tono="warning" />
        <Stat etiqueta="Camiones activos" valor={cams.filter((c) => c.estado === "Activo").length} pista={`${vs.length} viajes · ${vs.filter((v) => !esEnviado(v)).length} pendientes`} tono="primary" />
        <Stat etiqueta="Gasolina acumulada" valor={gs.length ? formatoCRC(totalGas) : "—"} pista="Suma de compras registradas" tono="success" />
      </section>

      <section className="mb-8">
        <div className="mb-3 flex items-end justify-between"><h3 className="font-display text-xl font-semibold">Pólizas activas</h3><Link href="/seguros" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">Ver todas <Icono nombre="arrow-right" className="h-3.5 w-3.5" /></Link></div>
        {alertas.todos.length ? (
          <TablaDatos id="tablero-polizas" simple etiqueta="pólizas" columnas={COLUMNAS_POLIZAS} filas={alertas.todos.map((s) => ({
            id: s.id_seguro,
            valores: { urgencia: s.dias ?? 99999, camion: s.placa, tipo: s.tiposeguro, aseguradora: s.aseguradora, vence: s.fechafin ? String(s.fechafin) : "" },
            celdas: {
              urgencia: <span className="inline-flex items-center gap-2"><span className={cn("h-2.5 w-2.5 rounded-full", PUNTO[s.semaforo])} /><span className={cn("text-sm", s.semaforo === "rojo" ? "font-medium text-red-600 dark:text-red-400" : s.semaforo === "amarillo" ? "text-amber-600 dark:text-amber-400" : "text-soft")}>{s.urgencia}</span></span>,
              camion: <span className="font-medium">{s.placa}</span>, tipo: s.tiposeguro, aseguradora: s.aseguradora || "—", vence: s.fecha_fin_txt,
            },
            acciones: s.semaforo !== "verde" ? <form action={renovarSeguro} className="inline"><input type="hidden" name="id" value={s.id_seguro} /><button type="submit" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"><Icono nombre="refresh" className="h-3.5 w-3.5" /> Renovar</button></form> : undefined,
          }))} porPagina={50} />
        ) : <Vacio texto="Todavía no hay pólizas. Empiece por cargar los camiones y sus seguros." href="/seguros/nuevo" etiqueta="Registrar póliza" icono="shield" />}
      </section>

      {recientes.length > 0 && (
        <section>
          <h3 className="mb-3 font-display text-xl font-semibold">Últimos viajes</h3>
          <TablaDatos id="tablero-viajes" simple etiqueta="viajes" columnas={COLUMNAS_RECIENTES} filas={recientes.map((v) => ({
            id: v.id_viaje,
            valores: { fecha: fechaDe(v) ?? "", ruta: `${nombres.get(v.id_salida) ?? v.id_salida} → ${nombres.get(v.id_llegada) ?? v.id_llegada}` },
            celdas: { fecha: `${mostrarFecha(v.fecha ?? v.desde)} · Semana ${v.semana}`, ruta: `${nombres.get(v.id_salida) ?? v.id_salida} → ${nombres.get(v.id_llegada) ?? v.id_llegada}`, contenedor: v.contenedor || "—", estado: v.estado },
          }))} />
        </section>
      )}
    </>
  );
}
