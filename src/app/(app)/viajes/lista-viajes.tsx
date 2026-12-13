"use client";

import Link from "next/link";
import { useTransition } from "react";
import { TablaDatos, type ColumnaTabla, type EstadoServidor, type FilaTabla } from "@/components/tabla-datos";
import { Insignia, InsigniaEstado, cn } from "@/components/ui";
import { alternarEnviada } from "@/lib/acciones/viajes";

export interface FilaViaje {
  id: string; fecha_iso: string; precio_num: number | null; fecha_txt: string; semana: number | null; codigo: string; categoria: string; salida: string; llegada: string; empresa: string;
  precio_txt: string; enviada: boolean; placa: string; chofer: string; contenedor: string; chasis: string; guia: string; estado: string;
}

const CATEGORIA = (c: string) => c === "Ruptura" ? "bg-violet-100 text-violet-700 ring-1 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30" : c === "Desvío" ? "bg-amber-100 text-amber-700 dark:text-amber-400 dark:bg-amber-500/15 dark:text-amber-300" : "bg-primary/10 text-primary";
const trayecto = (f: FilaViaje) => (f.salida === f.llegada ? f.salida : `${f.salida} → ${f.llegada}`);

function CasillaEnviada({ id, enviada, etiqueta, grande }: { id: string; enviada: boolean; etiqueta: string; grande?: boolean }) {
  const [pendiente, empezar] = useTransition();
  return <input type="checkbox" checked={enviada} disabled={pendiente} aria-label={etiqueta} onChange={(e) => empezar(async () => { await alternarEnviada(id, e.target.checked); })} className={cn("cursor-pointer accent-primary", grande ? "h-5 w-5" : "h-4 w-4")} />;
}

const COLUMNAS: ColumnaTabla[] = [
  { clave: "fecha", titulo: "Fecha", fija: true, sinSalto: true },
  { clave: "semana", titulo: "Semana", oculta: true, sinSalto: true },
  { clave: "codigo", titulo: "Código" },
  { clave: "categoria", titulo: "Categoría", sinSalto: true },
  { clave: "ruta", titulo: "Ruta", clase: "min-w-36" },
  { clave: "empresa", titulo: "Empresa" },
  { clave: "precio", titulo: "Precio", sinSalto: true },
  { clave: "enviada", titulo: "Enviada", alinear: "centro" },
  { clave: "camion", titulo: "Camión", oculta: true },
  { clave: "chofer", titulo: "Chofer", oculta: true },
  { clave: "contenedor", titulo: "Contenedor", oculta: true },
  { clave: "chasis", titulo: "Chasis", oculta: true },
  { clave: "guia", titulo: "Guía / TIR", oculta: true },
  { clave: "estado", titulo: "Estado", oculta: true },
];

function tarjeta(f: FilaViaje) {
  return (
    <article className="rounded-2xl border border-line bg-surface p-4 card-shadow">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="text-xs text-soft">{f.fecha_txt} · Semana {f.semana}</p><p className="mt-0.5 font-semibold leading-snug">{trayecto(f)}</p></div>
        <p className="shrink-0 text-right font-display text-lg font-bold">{f.precio_txt}</p>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
        <span className="inline-flex rounded-full bg-primary/10 px-2.5 py-1 font-semibold text-primary">Código {f.codigo || "—"}</span>
        <span className={cn("inline-flex rounded-full px-2.5 py-1 font-medium", CATEGORIA(f.categoria))}>{f.categoria || "Viaje completo"}</span>
        {f.empresa && <span className="inline-flex rounded-full bg-surface2 px-2.5 py-1 text-soft">{f.empresa}</span>}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        {f.placa && <div><dt className="text-soft">Camión</dt><dd className="font-medium">{f.placa}</dd></div>}
        {f.chofer && <div><dt className="text-soft">Chofer</dt><dd className="font-medium">{f.chofer}</dd></div>}
        {f.contenedor && <div><dt className="text-soft">Contenedor</dt><dd className="break-all font-medium">{f.contenedor}</dd></div>}
        {f.guia && <div><dt className="text-soft">Guía / TIR</dt><dd className="break-all font-medium">{f.guia}</dd></div>}
      </dl>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
        <label className="flex min-h-[44px] items-center gap-2 text-sm"><CasillaEnviada id={f.id} enviada={f.enviada} etiqueta={`Enviada: ${f.codigo}`} grande /> {f.enviada ? "Enviada" : "Pendiente"}</label>
        <Link href={`/viajes/${f.id}/editar`} className="inline-flex min-h-[44px] items-center rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-primary">Editar</Link>
      </div>
    </article>
  );
}

export function ListaViajes({ filas, servidor }: { filas: FilaViaje[]; servidor?: EstadoServidor }) {
  const datos: FilaTabla[] = filas.map((f) => ({
    id: f.id,
    valores: { fecha: f.fecha_iso, semana: f.semana, precio: f.precio_num, enviada: f.enviada ? 1 : 0, ruta: trayecto(f) },
    buscar: `${f.contenedor} ${f.chasis} ${f.guia} ${f.placa} ${f.chofer} ${f.fecha_txt}`,
    celdas: {
      fecha: f.fecha_txt, semana: f.semana ? `Semana ${f.semana}` : "—", codigo: <span className="font-medium">{f.codigo || "—"}</span>,
      categoria: <Insignia className={CATEGORIA(f.categoria)} tono="gris">{f.categoria || "Viaje completo"}</Insignia>, ruta: trayecto(f), empresa: f.empresa || "—",
      precio: <span className="font-medium">{f.precio_txt}</span>, enviada: <CasillaEnviada id={f.id} enviada={f.enviada} etiqueta={`Enviada: ${f.codigo || f.id}`} />,
      camion: f.placa, chofer: f.chofer, contenedor: f.contenedor || "—", chasis: f.chasis || "—", guia: f.guia || "—", estado: <InsigniaEstado estado={f.estado} />,
    },
    acciones: <Link href={`/viajes/${f.id}/editar`} className="text-primary hover:underline">Editar</Link>,
    tarjeta: tarjeta(f),
  }));
  return <TablaDatos id="viajes" columnas={COLUMNAS} filas={datos} etiqueta="viajes" servidor={servidor} />;
}
