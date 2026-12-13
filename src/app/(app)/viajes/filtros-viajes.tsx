"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Combobox, type ItemCombo } from "@/components/combobox";
import { Icono } from "@/components/icono";
import { Alerta, BOTON_ACENTO, BOTON_PRIMARIO, BOTON_SECUNDARIO, CLASE_CAMPO, CLASE_SELECT, ETIQUETA, cn } from "@/components/ui";
import { confirmarEnvio, generarMensaje, type VistaMensaje } from "@/lib/acciones/viajes";
import type { Atajo, Filtros } from "@/lib/logica/viajes";

export interface OpcionesFiltro {
  rutas: ItemCombo[]; estaciones: { id: string; nombre: string; archivada: boolean }[]; anios: number[];
  empresas: string[]; categorias: string[]; monedas: string[]; iaLista: boolean;
}

const qs = (p: Record<string, string | undefined>) => new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString();

export function FiltrosViajes({ filtros, atajos, opciones, avanzadosActivos }: { filtros: Filtros; atajos: Atajo[]; opciones: OpcionesFiltro; avanzadosActivos: boolean }) {
  const router = useRouter();
  const nActivos = Object.keys(filtros).length;
  const [abierto, setAbierto] = useState(nActivos > 0);
  const [salida, setSalida] = useState(filtros.salida ?? "");
  const [llegada, setLlegada] = useState(filtros.llegada ?? "");
  const [usarIa, setUsarIa] = useState(false);
  const [vista, setVista] = useState<VistaMensaje | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [pendiente, empezar] = useTransition();

  const rutaValor = salida && llegada ? `${salida}|${llegada}` : "";
  const query = qs(filtros as Record<string, string>);

  function previsualizar() {
    empezar(async () => { setCopiado(false); setVista(await generarMensaje(filtros as Record<string, string>, usarIa)); });
  }
  function confirmar() {
    if (!vista) return;
    empezar(async () => {
      const r = await confirmarEnvio(vista.ids);
      setVista(null);
      router.push(`/viajes?${qs({ ...(filtros as Record<string, string>), ok: "lote_enviado", n: String(r.n) })}`);
      router.refresh();
    });
  }

  return (
    <>
      {vista && vista.errores.length > 0 && <Alerta variante="danger" titulo="No se pudo generar el mensaje" items={vista.errores} />}
      {vista && vista.mensaje && (
        <section className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 card-shadow dark:border-emerald-900/50 dark:bg-surface2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-ink">Vista previa del mensaje para la contadora</h3>
              <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-400">{vista.n} viaje{vista.n === 1 ? "" : "s"} pendiente{vista.n === 1 ? "" : "s"}{vista.totales.map((t) => ` · ${t.texto} ${t.moneda}`).join("")}. Todavía no se marcó nada como enviado.</p>
            </div>
            <button type="button" className={BOTON_PRIMARIO} onClick={async () => { try { await navigator.clipboard.writeText(vista.mensaje); } catch { /* sin permiso */ } setCopiado(true); }}><Icono nombre="copy" className="h-4 w-4" /> Copiar mensaje</button>
          </div>
          <textarea readOnly rows={12} value={vista.mensaje} className="mt-4 w-full rounded-xl border border-emerald-200 bg-surface p-4 font-mono text-sm leading-6 text-ink dark:border-emerald-900/50" />
          <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400" aria-live="polite">{copiado ? "Mensaje copiado al portapapeles." : ""}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-emerald-200 pt-4 dark:border-emerald-900/50">
            <button type="button" disabled={pendiente} onClick={confirmar} className={BOTON_ACENTO}><Icono nombre="send" className="h-4 w-4" /> Ya lo envié: marcar {vista.n} como enviado{vista.n === 1 ? "" : "s"}</button>
            <button type="button" onClick={() => setVista(null)} className="text-sm font-medium text-soft hover:underline">Descartar vista previa</button>
            <p className="basis-full text-xs text-soft">Al marcarlos, sus precios quedan congelados. Si no los marca, siguen pendientes y toman los cambios de tarifa.</p>
          </div>
        </section>
      )}

      <form method="get" action="/viajes" className="mb-5 rounded-2xl border border-line bg-surface p-4 card-shadow">
        <button type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} className="flex w-full items-center justify-between gap-2 text-left text-sm font-semibold text-ink md:hidden">
          <span className="inline-flex items-center gap-2"><Icono nombre="filter" className="h-4 w-4" /> Filtros y acciones{nActivos > 0 && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">{nActivos} activo{nActivos === 1 ? "" : "s"}</span>}</span>
          <span className="text-soft"><Icono nombre="chevron-down" className="h-4 w-4" /></span>
        </button>
        <div className={cn("mt-3 md:mt-0 md:block", !abierto && "hidden")}>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-xs font-semibold uppercase tracking-wider text-soft">Atajos</span>
            {atajos.map((a) => <Link key={a.texto} href={`/viajes?${qs(a.params)}`} className={cn("rounded-full border px-3 py-1 text-xs font-semibold transition", a.activo ? "border-primary bg-primary/10 text-primary" : "border-line text-ink hover:bg-surface2")}>{a.texto}</Link>)}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-12">
            <label className="text-sm xl:col-span-2"><span className={ETIQUETA}>Desde</span><input type="date" name="desde" defaultValue={filtros.desde ?? ""} className={CLASE_CAMPO} /></label>
            <label className="text-sm xl:col-span-2"><span className={ETIQUETA}>Hasta</span><input type="date" name="hasta" defaultValue={filtros.hasta ?? ""} className={CLASE_CAMPO} /></label>
            <div className="text-sm sm:col-span-2 xl:col-span-4">
              <label className={ETIQUETA}>Ruta</label>
              <Combobox items={opciones.rutas} valor={rutaValor} lupa={false} placeholder="Todas · escriba código o estación" sinResultados="Ningún viaje tiene esa ruta."
                onChange={(it) => { const [s, l] = it ? it.value.split("|") : ["", ""]; setSalida(s); setLlegada(l); }} />
            </div>
            <label className="text-sm xl:col-span-2"><span className={ETIQUETA}>Enviada</span>
              <select name="enviada" defaultValue={filtros.enviada ?? ""} className={CLASE_SELECT}><option value="">Todas</option><option value="no">Pendientes</option><option value="si">Enviadas</option></select></label>
            <label className="text-sm sm:col-span-2 xl:col-span-12"><span className={ETIQUETA}>Buscar <span className="font-normal normal-case tracking-normal">(contenedor, chasis, guía o código de ruta exacto)</span></span>
              <input type="search" name="buscar" defaultValue={filtros.buscar ?? ""} placeholder="Ej. MSKU1234 o 51" className={CLASE_CAMPO} /></label>
          </div>
          <input type="hidden" name="salida" value={salida} /><input type="hidden" name="llegada" value={llegada} />

          <details className="mt-3 rounded-xl border border-line bg-surface2/50 px-4 py-2" open={avanzadosActivos}>
            <summary className="cursor-pointer select-none text-sm font-semibold text-ink">Más filtros{avanzadosActivos && <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">activos</span>}</summary>
            <div className="mt-3 grid gap-3 pb-2 sm:grid-cols-2 xl:grid-cols-4">
              <label className="text-sm"><span className={ETIQUETA}>Semana</span><select name="semana" defaultValue={filtros.semana ?? ""} className={CLASE_SELECT}><option value="">Todas</option>{Array.from({ length: 53 }, (_, i) => <option key={i + 1} value={i + 1}>Semana {i + 1}</option>)}</select></label>
              <label className="text-sm"><span className={ETIQUETA}>Año de la semana</span><select name="anio" defaultValue={filtros.anio ?? ""} className={CLASE_SELECT}><option value="">Todos</option>{opciones.anios.map((a) => <option key={a} value={a}>{a}</option>)}</select></label>
              <label className="text-sm"><span className={ETIQUETA}>Categoría</span><select name="categoria" defaultValue={filtros.categoria ?? ""} className={CLASE_SELECT}><option value="">Todas</option>{opciones.categorias.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="text-sm"><span className={ETIQUETA}>Empresa de trabajo</span><select name="empresa_trabajo" defaultValue={filtros.empresa_trabajo ?? ""} className={CLASE_SELECT}><option value="">Todas</option>{opciones.empresas.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="text-sm"><span className={ETIQUETA}>Salida</span>
                <select value={salida} onChange={(e) => setSalida(e.target.value)} className={CLASE_SELECT}><option value="">Todas</option>{opciones.estaciones.map((e) => <option key={e.id} value={e.id}>{e.nombre}{e.archivada ? " (archivada)" : ""}</option>)}</select></label>
              <label className="text-sm"><span className={ETIQUETA}>Llegada</span>
                <select value={llegada} onChange={(e) => setLlegada(e.target.value)} className={CLASE_SELECT}><option value="">Todas</option>{opciones.estaciones.map((e) => <option key={e.id} value={e.id}>{e.nombre}{e.archivada ? " (archivada)" : ""}</option>)}</select></label>
              <label className="text-sm"><span className={ETIQUETA}>Código de ruta (exacto)</span><input name="codigo" defaultValue={filtros.codigo ?? ""} className={CLASE_CAMPO} /></label>
              <label className="text-sm"><span className={ETIQUETA}>Moneda</span><select name="moneda" defaultValue={filtros.moneda ?? ""} className={CLASE_SELECT}><option value="">Todas</option>{opciones.monedas.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="text-sm"><span className={ETIQUETA}>Precio</span><input type="number" min="0" step="0.01" name="precio" defaultValue={filtros.precio ?? ""} placeholder="Tarifa exacta" className={CLASE_CAMPO} /></label>
            </div>
          </details>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="submit" className={BOTON_PRIMARIO + " px-4"}>Filtrar</button>
            <Link href="/viajes" className={BOTON_SECUNDARIO}>Limpiar</Link>
            <span className="mx-1 hidden h-6 w-px bg-line sm:block" />
            <a href={`/api/viajes/export?fmt=xlsx${query ? "&" + query : ""}`} className={BOTON_SECUNDARIO}><Icono nombre="download" className="h-4 w-4" /> Excel</a>
            <a href={`/api/viajes/export?fmt=csv${query ? "&" + query : ""}`} className={BOTON_SECUNDARIO}><Icono nombre="download" className="h-4 w-4" /> CSV</a>
            <button type="button" disabled={pendiente} onClick={previsualizar} title="Arma el mensaje con los viajes pendientes del filtro. No marca nada como enviado." className={BOTON_ACENTO}><Icono nombre="send" className="h-4 w-4" /> {pendiente && !vista ? "Armando…" : "Vista previa del mensaje"}</button>
            <label className={cn("inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-sm", !opciones.iaLista && "cursor-not-allowed opacity-50")} title={opciones.iaLista ? "Gemini mejorará la redacción sin cambiar las cifras" : "Configure Gemini para habilitar esta opción"}>
              <input type="checkbox" disabled={!opciones.iaLista} checked={usarIa} onChange={(e) => setUsarIa(e.target.checked)} className="accent-primary" /> Con IA <Icono nombre="sparkle" className="h-3.5 w-3.5 text-accent" />
            </label>
          </div>
        </div>
      </form>
    </>
  );
}
