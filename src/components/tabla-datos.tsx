"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icono } from "./icono";
import { CLASE_CAMPO, cn } from "./ui";
import { normalizar } from "@/lib/logica/formato";

/**
 * Tabla estándar de BITACORA. Todas las pantallas con listados la usan: lo único que cambia son las columnas y su contenido.
 * Incluye búsqueda, orden por columna, selector de columnas visibles, filas por página (cualquier número, por defecto 20),
 * contador «INICIO–FIN / TOTAL», paginación y una columna fija de acciones. Las preferencias se recuerdan en este navegador.
 */
export interface ColumnaTabla {
  clave: string;
  titulo: string;
  /** Empieza oculta (se activa en «Columnas»). */
  oculta?: boolean;
  /** No se puede ocultar. */
  fija?: boolean;
  alinear?: "izq" | "centro" | "der";
  /** Evita que el contenido se parta en varias líneas (fechas, importes). */
  sinSalto?: boolean;
  clase?: string;
  ordenable?: boolean;
}

export interface FilaTabla {
  id: string;
  /** Contenido de cada celda por clave de columna. */
  celdas: Record<string, ReactNode>;
  /** Valor simple para ordenar y buscar (si falta, se usa la celda cuando es texto o número). */
  valores?: Record<string, string | number | null>;
  /** Texto extra que debe encontrar la búsqueda. */
  buscar?: string;
  /** Botones de la fila (Editar, Archivar…): van siempre en la última columna. */
  acciones?: ReactNode;
  /** Vista de tarjeta para el celular; si todas las filas la traen, en pantallas pequeñas se muestran tarjetas en vez de tabla. */
  tarjeta?: ReactNode;
  /** Fila atenuada (por ejemplo, archivada). */
  apagada?: boolean;
  /** Mensaje o fila adicional debajo de esta (errores, notas). */
  extra?: ReactNode;
}

interface Preferencias { ocultas?: string[]; mostradas?: string[]; n?: number }

const POR_DEFECTO = 20;
const MAXIMO = 5000;
const CALIGN = { izq: "text-left", centro: "text-center", der: "text-right" } as const;

function valorDe(f: FilaTabla, c: ColumnaTabla): string | number | null {
  const v = f.valores?.[c.clave];
  if (v !== undefined) return v;
  const celda = f.celdas[c.clave];
  if (typeof celda === "string") return celda === "—" ? "" : celda;
  return typeof celda === "number" ? celda : null;
}

function comparar(a: string | number | null, b: string | number | null): number {
  if (a === null || a === "") return b === null || b === "" ? 0 : 1; // vacíos al final
  if (b === null || b === "") return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "es", { numeric: true, sensitivity: "base" });
}

export function TablaDatos({
  id, columnas, filas, porPagina = POR_DEFECTO, simple, etiqueta = "filas", barra, vacio,
  buscar: buscarExterno, onBuscar, ordenInicial, nombreAcciones = "Acciones",
}: {
  /** Identificador de la tabla (guarda columnas y filas por página en este navegador). */
  id: string;
  columnas: ColumnaTabla[];
  filas: FilaTabla[];
  porPagina?: number;
  /** Modo compacto: sin buscador, columnas ni selector de filas (resúmenes del tablero). */
  simple?: boolean;
  /** Cómo se llaman las filas, para los avisos («viajes», «pólizas»…). */
  etiqueta?: string;
  /** Filtros propios de la pantalla (casillas, listas) que se muestran junto al buscador. */
  barra?: ReactNode;
  vacio?: ReactNode;
  /** Si se dan, la búsqueda la controla la pantalla. */
  buscar?: string;
  onBuscar?: (texto: string) => void;
  ordenInicial?: { clave: string; descendente?: boolean };
  nombreAcciones?: string;
}) {
  const clave = `bitacora-tabla-${id}`;
  const [buscarLocal, setBuscarLocal] = useState("");
  const buscar = buscarExterno ?? buscarLocal;
  const cambiarBuscar = (t: string) => { (onBuscar ?? setBuscarLocal)(t); setPagina(1); };
  const [orden, setOrden] = useState<{ clave: string; desc: boolean } | null>(ordenInicial ? { clave: ordenInicial.clave, desc: !!ordenInicial.descendente } : null);
  const [pagina, setPagina] = useState(1);
  const [n, setN] = useState(porPagina);
  const [textoN, setTextoN] = useState(String(porPagina));
  const [prefs, setPrefs] = useState<Preferencias>({});
  const menu = useRef<HTMLDetailsElement>(null);
  // En el celular cada fila se muestra como tarjeta (solo se dibuja una de las dos vistas para no duplicar campos de formulario).
  const [movil, setMovil] = useState(false);
  useEffect(() => { const m = window.matchMedia("(max-width: 767px)"); const f = () => setMovil(m.matches); f(); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);

  // Preferencias guardadas en este navegador (no viajan al servidor).
  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem(clave) || "null") as Preferencias | null;
      if (g) { setPrefs(g); if (g.n && g.n >= 1) { setN(g.n); setTextoN(String(g.n)); } }
    } catch { /* sin preferencia */ }
  }, [clave]);
  const guardar = (p: Preferencias) => { setPrefs(p); try { localStorage.setItem(clave, JSON.stringify(p)); } catch { /* sin almacenamiento */ } };

  // El selector de columnas se cierra al pulsar fuera.
  useEffect(() => {
    const cerrar = (e: MouseEvent) => { if (menu.current?.open && !menu.current.contains(e.target as Node)) menu.current.open = false; };
    document.addEventListener("mousedown", cerrar);
    return () => document.removeEventListener("mousedown", cerrar);
  }, []);

  const visible = (c: ColumnaTabla) => c.fija || (c.oculta ? !!prefs.mostradas?.includes(c.clave) : !prefs.ocultas?.includes(c.clave));
  const alternar = (c: ColumnaTabla, on: boolean) => {
    const ocultas = new Set(prefs.ocultas ?? []), mostradas = new Set(prefs.mostradas ?? []);
    if (c.oculta) { on ? mostradas.add(c.clave) : mostradas.delete(c.clave); } else { on ? ocultas.delete(c.clave) : ocultas.add(c.clave); }
    guardar({ ...prefs, ocultas: [...ocultas], mostradas: [...mostradas] });
  };
  const visibles = columnas.filter(visible);

  const resultado = useMemo(() => {
    const t = normalizar(buscar).trim();
    let r = filas;
    if (t) r = r.filter((f) => normalizar([f.buscar ?? "", ...columnas.map((c) => valorDe(f, c) ?? "")].join(" ")).includes(t));
    const col = orden && columnas.find((c) => c.clave === orden.clave);
    if (col) r = [...r].sort((a, b) => { const c = comparar(valorDe(a, col), valorDe(b, col)); return orden!.desc ? -c : c; });
    return r;
  }, [filas, columnas, buscar, orden]);

  const total = resultado.length;
  const paginas = Math.max(1, Math.ceil(total / n));
  const actual = Math.min(pagina, paginas);
  const inicio = total === 0 ? 0 : (actual - 1) * n + 1;
  const fin = Math.min(total, actual * n);
  const pagina_filas = resultado.slice((actual - 1) * n, actual * n);
  const conTarjetas = filas.length > 0 && filas.every((f) => f.tarjeta);
  const hayAcciones = filas.some((f) => f.acciones);
  const filtrado = total !== filas.length;

  const aplicarN = (texto: string) => {
    setTextoN(texto);
    const v = Math.floor(Number(texto));
    if (Number.isFinite(v) && v >= 1) { const m = Math.min(v, MAXIMO); setN(m); setPagina(1); guardar({ ...prefs, n: m }); }
  };
  const ordenar = (c: ColumnaTabla) => { setOrden((o) => (!o || o.clave !== c.clave ? { clave: c.clave, desc: false } : o.desc ? null : { clave: c.clave, desc: true })); setPagina(1); };

  const paginador = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-soft">
      <span aria-live="polite" className="font-semibold text-ink">{inicio}–{fin} / {total}</span>
      {filtrado && <span>de {filas.length} en total</span>}
      {paginas > 1 && (
        <span className="inline-flex items-center gap-1">
          <button type="button" onClick={() => setPagina(actual - 1)} disabled={actual <= 1} aria-label="Página anterior" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink hover:bg-surface2 disabled:opacity-40"><Icono nombre="chevron-down" className="h-4 w-4 rotate-90" /></button>
          <span className="px-2">Página {actual} de {paginas}</span>
          <button type="button" onClick={() => setPagina(actual + 1)} disabled={actual >= paginas} aria-label="Página siguiente" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink hover:bg-surface2 disabled:opacity-40"><Icono nombre="chevron-down" className="h-4 w-4 -rotate-90" /></button>
        </span>
      )}
    </div>
  );

  return (
    <div>
      {!simple && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="relative min-w-[12rem] flex-1 sm:max-w-sm">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-soft"><Icono nombre="search" className="h-4 w-4" /></span>
            <input type="search" value={buscar} onChange={(e) => cambiarBuscar(e.target.value)} placeholder={`Buscar en ${etiqueta}…`} aria-label={`Buscar en ${etiqueta}`} className={CLASE_CAMPO + " pl-9"} />
          </div>
          {barra}
          <label className="flex items-center gap-2 text-sm text-soft">
            Filas
            <input type="number" inputMode="numeric" min={1} max={MAXIMO} value={textoN} onChange={(e) => aplicarN(e.target.value)} onBlur={() => setTextoN(String(n))} aria-label="Filas por página" className={CLASE_CAMPO + " w-20 px-2.5 py-2 text-center"} />
          </label>
          <details ref={menu} className={cn("relative", conTarjetas && movil && "hidden")}>
            <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-medium text-ink shadow-sm hover:bg-surface2"><Icono nombre="filter" className="h-4 w-4" /> Columnas</summary>
            <div className="absolute right-0 z-20 mt-2 grid max-h-80 w-64 gap-2 overflow-y-auto rounded-xl border border-line bg-surface p-4 text-sm shadow-xl">
              {columnas.filter((c) => !c.fija).map((c) => <label key={c.clave} className="flex items-center gap-2"><input type="checkbox" checked={visible(c)} onChange={(e) => alternar(c, e.target.checked)} className="accent-primary" /> {c.titulo}</label>)}
              {columnas.every((c) => c.fija) && <p className="text-soft">Todas las columnas son fijas.</p>}
            </div>
          </details>
        </div>
      )}

      {total === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface/60 px-6 py-10 text-center text-sm text-soft">{filas.length === 0 ? (vacio ?? `No hay ${etiqueta}.`) : `Ningún resultado coincide con la búsqueda.`}</div>
      ) : (
        <>
          {movil ? (
            <div className="space-y-3">
              {pagina_filas.map((f) => f.tarjeta ? <div key={f.id}>{f.tarjeta}</div> : (
                <article key={f.id} className={cn("rounded-2xl border border-line bg-surface p-4 card-shadow", f.apagada && "opacity-70")}>
                  <div className="font-semibold">{f.celdas[visibles[0]?.clave] ?? "—"}</div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                    {visibles.slice(1).map((c) => <div key={c.clave} className="min-w-0"><dt className="text-xs text-soft">{c.titulo}</dt><dd className="break-words">{f.celdas[c.clave] ?? "—"}</dd></div>)}
                  </dl>
                  {f.acciones && <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-sm">{f.acciones}</div>}
                  {f.extra && <div className="mt-2">{f.extra}</div>}
                </article>
              ))}
            </div>
          ) : (
            <div className="table-wrap rounded-2xl border border-line bg-surface card-shadow">
              <table className="data w-full text-left text-sm">
                <thead className="bg-surface2">
                  <tr>
                    {visibles.map((c) => {
                      const activa = orden?.clave === c.clave;
                      return (
                        <th key={c.clave} scope="col" aria-sort={activa ? (orden!.desc ? "descending" : "ascending") : undefined} className={cn("px-3 py-3", CALIGN[c.alinear ?? "izq"])}>
                          {c.ordenable === false ? c.titulo : (
                            <button type="button" onClick={() => ordenar(c)} className="inline-flex items-center gap-1 uppercase tracking-[0.08em] hover:text-ink" title="Ordenar por esta columna">
                              {c.titulo}<span aria-hidden="true" className={cn("text-[0.7rem]", activa ? "text-primary" : "opacity-0")}>{activa && orden!.desc ? "▼" : "▲"}</span>
                            </button>
                          )}
                        </th>
                      );
                    })}
                    {hayAcciones && <th scope="col" className="sticky right-0 bg-surface2 px-3 py-3 text-right">{nombreAcciones}</th>}
                  </tr>
                </thead>
                <tbody>
                  {pagina_filas.map((f) => <FilaDeTabla key={f.id} f={f} visibles={visibles} hayAcciones={hayAcciones} />)}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {(total > 0 || filas.length > 0) && (!simple || paginas > 1) && <div className="mt-3">{paginador}</div>}
    </div>
  );
}

function FilaDeTabla({ f, visibles, hayAcciones }: { f: FilaTabla; visibles: ColumnaTabla[]; hayAcciones: boolean }) {
  return (
    <>
      <tr className={cn("group border-t border-line hover:bg-surface2/70", f.apagada && "opacity-70")}>
        {visibles.map((c) => <td key={c.clave} className={cn("px-3 py-3", CALIGN[c.alinear ?? "izq"], c.sinSalto && "whitespace-nowrap", c.clase)}>{f.celdas[c.clave] ?? "—"}</td>)}
        {hayAcciones && <td className="sticky right-0 whitespace-nowrap bg-surface px-3 py-3 text-right group-hover:bg-surface2"><div className="inline-flex items-center justify-end gap-3">{f.acciones}</div></td>}
      </tr>
      {f.extra && <tr><td colSpan={visibles.length + (hayAcciones ? 1 : 0)} className="px-4 pb-3">{f.extra}</td></tr>}
    </>
  );
}
