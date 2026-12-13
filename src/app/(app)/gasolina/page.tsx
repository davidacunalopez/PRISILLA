import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { BotonConfirmar } from "@/components/boton-confirmar";
import { Icono } from "@/components/icono";
import { MensajeOk } from "@/components/mensaje-ok";
import { TablaDatos, type ColumnaTabla } from "@/components/tabla-datos";
import { BOTON_PRIMARIO, BOTON_SECUNDARIO, CLASE_CAMPO, EncabezadoPagina, ETIQUETA, Stat, Tarjeta, Vacio } from "@/components/ui";
import { eliminarGasto } from "@/lib/acciones/catalogos";
import { camiones, choferes, gastos } from "@/lib/db/repo";
import { aIso, mostrarFecha } from "@/lib/logica/fechas";
import { aNumero, formatoCRC } from "@/lib/logica/formato";
import { analiticaGasolina, type Barra } from "@/lib/logica/gasolina";
import { leerParamsTabla, procesarTabla } from "@/lib/logica/tabla";

export const metadata: Metadata = { title: "Gasolina" };

const COLUMNAS_GASOLINA: ColumnaTabla[] = [
  { clave: "fecha", titulo: "Fecha", fija: true, sinSalto: true }, { clave: "boleta", titulo: "Boleta" }, { clave: "camion", titulo: "Camión" }, { clave: "chofer", titulo: "Chofer" },
  { clave: "combustible", titulo: "Combustible" }, { clave: "litros", titulo: "Litros", alinear: "der" }, { clave: "precio", titulo: "Precio/L", alinear: "der", sinSalto: true }, { clave: "total", titulo: "Total", alinear: "der", sinSalto: true },
];

function Barras({ titulo, barras, vacio }: { titulo: string; barras: Barra[]; vacio: string }) {
  return (
    <Tarjeta titulo={titulo}>
      {barras.length === 0 ? <p className="text-sm text-soft">{vacio}</p> : (
        <ul className="space-y-3">
          {barras.map((b) => (
            <li key={b.etiqueta}>
              <div className="flex items-baseline justify-between gap-3 text-sm"><span className="truncate font-medium">{b.etiqueta}</span><span className="shrink-0 font-semibold">{b.monto_txt}</span></div>
              <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface2" role="img" aria-label={`${b.etiqueta}: ${b.monto_txt}`}><div className="h-full rounded-full bg-primary" style={{ width: `${b.pct}%` }} /></div>
              <p className="mt-1 text-xs text-soft">{b.participacion}% del gasto · {b.litros} L · {b.n} factura{b.n === 1 ? "" : "s"} · {b.precio_litro_txt}/L</p>
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}

export default async function PaginaGasolina({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const [gs, cams, chofs] = await Promise.all([gastos(), camiones(), choferes()]);
  const desde = aIso(q.desde) ?? "", hasta = aIso(q.hasta) ?? "";
  const filas = gs.filter((g) => { const f = aIso(g.fecha); return !(desde && f && f < desde) && !(hasta && f && f > hasta); });
  const a = analiticaGasolina(filas, cams, chofs);
  const placas = new Map(cams.map((c) => [c.id_camion, c.placa])), nombres = new Map(chofs.map((c) => [c.id_chofer, c.nombre]));
  // Solo la página visible viaja al navegador (los parámetros t_* van en la URL).
  const params = leerParamsTabla(q, Number((await cookies()).get("bitacora-n-gasolina")?.value) || undefined);
  const pagina = procesarTabla(filas, params, {
    valores: (g) => ({ fecha: aIso(g.fecha) ?? "", boleta: g.numeroboleta, camion: placas.get(g.id_camion) ?? "", chofer: nombres.get(g.id_chofer) ?? "", combustible: g.tipocombustible, litros: aNumero(g.cantidadcomprada), precio: aNumero(g.precioporlitro), total: aNumero(g.montototal) }),
    buscar: (g) => mostrarFecha(g.fecha),
    ordenPorDefecto: { clave: "fecha", desc: true },
  });
  const lista = pagina.items;
  return (
    <>
      <EncabezadoPagina titulo="Gasolina" subtitulo="Facturas de combustible, comparación mensual y participación del gasto." acciones={<Link href="/gasolina/nuevo" className={BOTON_PRIMARIO}><Icono nombre="plus" className="h-4 w-4" /> Nueva factura</Link>} />
      <MensajeOk ok={q.ok} error={q.error} />
      <form method="get" className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4 card-shadow">
        <label className="text-sm"><span className={ETIQUETA}>Desde</span><input type="date" name="desde" defaultValue={desde} className={CLASE_CAMPO} /></label>
        <label className="text-sm"><span className={ETIQUETA}>Hasta</span><input type="date" name="hasta" defaultValue={hasta} className={CLASE_CAMPO} /></label>
        <button className={BOTON_PRIMARIO + " px-4"}>Filtrar</button><Link href="/gasolina" className={BOTON_SECUNDARIO}>Limpiar</Link>
      </form>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat etiqueta="Gasto total" valor={a.resumen.total_txt} pista={`${a.resumen.facturas} factura(s)`} tono="primary" />
        <Stat etiqueta="Litros" valor={a.resumen.litros} pista="comprados" />
        <Stat etiqueta="Precio promedio" valor={a.resumen.precio_promedio_txt} pista="por litro" tono="success" />
        <Stat etiqueta={a.resumen.ultimo_mes} valor={a.resumen.variacion_mes_txt} pista={`Promedio por factura ${a.resumen.promedio_factura_txt}`} tono={a.resumen.variacion_mes && a.resumen.variacion_mes > 0 ? "warning" : "neutral"} />
      </div>
      {filas.length ? (
        <>
          <div className="mb-6 grid gap-4 lg:grid-cols-2">
            <Barras titulo="Por mes" barras={a.meses} vacio="Sin fechas válidas." /><Barras titulo="Por tipo de combustible" barras={a.tipos} vacio="Sin datos." />
            <Barras titulo="Por vehículo" barras={a.camiones} vacio="Sin datos." /><Barras titulo="Por chofer" barras={a.choferes} vacio="Sin datos." />
          </div>
          <TablaDatos id="gasolina" etiqueta="facturas" columnas={COLUMNAS_GASOLINA} filas={lista.map((g) => ({
            id: g.id_registro,
            valores: { fecha: aIso(g.fecha) ?? "", boleta: g.numeroboleta, camion: placas.get(g.id_camion) ?? "", chofer: nombres.get(g.id_chofer) ?? "", combustible: g.tipocombustible, litros: aNumero(g.cantidadcomprada), precio: aNumero(g.precioporlitro), total: aNumero(g.montototal) },
            celdas: {
              fecha: mostrarFecha(g.fecha), boleta: g.numeroboleta || "—", camion: <span className="font-medium">{placas.get(g.id_camion) ?? "—"}</span>, chofer: nombres.get(g.id_chofer) ?? "Sin asignar",
              combustible: g.tipocombustible || "—", litros: g.cantidadcomprada, precio: formatoCRC(g.precioporlitro), total: <span className="font-semibold">{formatoCRC(g.montototal)}</span>,
            },
            acciones: (
              <>
                <Link href={`/gasolina/${g.id_registro}/editar`} className="text-primary hover:underline">Editar</Link>
                <form action={eliminarGasto} className="inline"><input type="hidden" name="id" value={g.id_registro} /><BotonConfirmar mensaje="¿Eliminar esta factura?">Eliminar</BotonConfirmar></form>
              </>
            ),
          }))} servidor={{ total: pagina.total, sinBuscar: pagina.sinBuscar, pagina: pagina.pagina, n: params.n, q: params.q, orden: pagina.orden, desc: pagina.desc }} />
        </>
      ) : <Vacio texto="Todavía no hay facturas de combustible en ese período." href="/gasolina/nuevo" etiqueta="Registrar factura" icono="fuel" />}
    </>
  );
}
