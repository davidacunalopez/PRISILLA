"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Icono } from "@/components/icono";
import { Insignia, InsigniaEstado, cn } from "@/components/ui";
import { alternarEnviada } from "@/lib/acciones/viajes";

export interface FilaViaje {
  id: string; fecha_txt: string; semana: number | null; codigo: string; categoria: string; salida: string; llegada: string; empresa: string;
  precio_txt: string; enviada: boolean; placa: string; chofer: string; contenedor: string; chasis: string; guia: string; estado: string;
}

const OPCIONALES = [["semana", "Semana"], ["empresa", "Empresa"], ["camion", "Camión"], ["chofer", "Chofer"], ["contenedor", "Contenedor"], ["chasis", "Chasis"], ["guia", "Guía / TIR"], ["estado", "Estado"]] as const;
const VISIBLES_INICIALES = ["empresa"];
const CATEGORIA = (c: string) => c === "Ruptura" ? "bg-violet-100 text-violet-700 ring-1 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30" : c === "Desvío" ? "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" : "bg-primary/10 text-primary";
const trayecto = (f: FilaViaje) => (f.salida === f.llegada ? f.salida : `${f.salida} → ${f.llegada}`);

function CasillaEnviada({ id, enviada, etiqueta, grande }: { id: string; enviada: boolean; etiqueta: string; grande?: boolean }) {
  const [pendiente, empezar] = useTransition();
  return <input type="checkbox" checked={enviada} disabled={pendiente} aria-label={etiqueta} onChange={(e) => empezar(async () => { await alternarEnviada(id, e.target.checked); })} className={cn("cursor-pointer accent-primary", grande ? "h-5 w-5" : "h-4 w-4")} />;
}

export function ListaViajes({ filas }: { filas: FilaViaje[] }) {
  const [visibles, setVisibles] = useState<string[]>(VISIBLES_INICIALES);
  useEffect(() => { try { const g = JSON.parse(localStorage.getItem("bitacora-columnas-viajes") || "null"); if (Array.isArray(g)) setVisibles(g); } catch { /* sin preferencia */ } }, []);
  const alternar = (c: string, on: boolean) => setVisibles((v) => { const n = on ? [...new Set([...v, c])] : v.filter((x) => x !== c); try { localStorage.setItem("bitacora-columnas-viajes", JSON.stringify(n)); } catch { /* sin almacenamiento */ } return n; });
  const ver = (c: string) => visibles.includes(c);

  return (
    <>
      <div className="mb-3 hidden justify-end md:flex">
        <details className="relative">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-medium text-ink shadow-sm"><Icono nombre="filter" className="h-4 w-4" /> Columnas</summary>
          <div className="absolute right-0 z-20 mt-2 grid w-64 grid-cols-2 gap-2 rounded-xl border border-line bg-surface p-4 text-sm shadow-xl">
            {OPCIONALES.map(([k, t]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={ver(k)} onChange={(e) => alternar(k, e.target.checked)} className="accent-primary" /> {t}</label>)}
          </div>
        </details>
      </div>

      {/* Celular: una tarjeta por viaje */}
      <div className="space-y-3 md:hidden">
        {filas.map((f) => (
          <article key={f.id} className="rounded-2xl border border-line bg-surface p-4 card-shadow">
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
        ))}
      </div>

      {/* Pantalla grande: tabla */}
      <div className="table-wrap hidden rounded-2xl border border-line bg-surface card-shadow md:block">
        <table className="data min-w-[860px] w-full text-left text-sm">
          <thead className="bg-surface2">
            <tr>
              <th className="px-3 py-3">Fecha</th>{ver("semana") && <th className="px-3 py-3">Semana</th>}<th className="px-3 py-3">Código</th><th className="px-3 py-3">Categoría</th><th className="px-3 py-3">Ruta</th>
              {ver("empresa") && <th className="px-3 py-3">Empresa</th>}<th className="px-3 py-3">Precio</th><th className="px-3 py-3 text-center">Enviada</th>
              {ver("camion") && <th className="px-3 py-3">Camión</th>}{ver("chofer") && <th className="px-3 py-3">Chofer</th>}{ver("contenedor") && <th className="px-3 py-3">Contenedor</th>}
              {ver("chasis") && <th className="px-3 py-3">Chasis</th>}{ver("guia") && <th className="px-3 py-3">Guía / TIR</th>}{ver("estado") && <th className="px-3 py-3">Estado</th>}<th className="px-3 py-3" />
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id} className="border-t border-line hover:bg-surface2/70">
                <td className="whitespace-nowrap px-3 py-3">{f.fecha_txt}</td>{ver("semana") && <td className="whitespace-nowrap px-3 py-3">Semana {f.semana}</td>}
                <td className="px-3 py-3 font-medium">{f.codigo || "—"}</td>
                <td className="px-3 py-3"><Insignia className={CATEGORIA(f.categoria)} tono="gris">{f.categoria || "Viaje completo"}</Insignia></td>
                <td className="min-w-36 px-3 py-3">{trayecto(f)}</td>
                {ver("empresa") && <td className="px-3 py-3">{f.empresa || "—"}</td>}
                <td className="whitespace-nowrap px-3 py-3 font-medium">{f.precio_txt}</td>
                <td className="px-3 py-3 text-center"><CasillaEnviada id={f.id} enviada={f.enviada} etiqueta={`Enviada: ${f.codigo || f.id}`} /></td>
                {ver("camion") && <td className="px-3 py-3">{f.placa}</td>}{ver("chofer") && <td className="px-3 py-3">{f.chofer}</td>}{ver("contenedor") && <td className="px-3 py-3">{f.contenedor || "—"}</td>}
                {ver("chasis") && <td className="px-3 py-3">{f.chasis || "—"}</td>}{ver("guia") && <td className="px-3 py-3">{f.guia || "—"}</td>}{ver("estado") && <td className="px-3 py-3"><InsigniaEstado estado={f.estado} /></td>}
                <td className="whitespace-nowrap px-3 py-3 text-right"><Link href={`/viajes/${f.id}/editar`} className="text-primary hover:underline">Editar</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
