"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { Errores, BOTON_PRIMARIO, CLASE_CAMPO, CLASE_SELECT, ETIQUETA, Insignia, Tarjeta } from "@/components/ui";
import { guardarRuta, eliminarRuta, vistaPrevia } from "@/lib/acciones/rutas";
import { normalizar, pluralizar } from "@/lib/logica/formato";
import type { RutaAnalizada, VistaPrevia } from "@/lib/logica/rutas";
import type { Estado } from "@/lib/acciones/util";

type Est = { id: string; nombre: string };

export function GestorRutas({ estaciones, rutas, prefill }: { estaciones: Est[]; rutas: RutaAnalizada[]; prefill?: { salida: string; llegada: string } }) {
  const [estado, ejecutar, pendiente] = useActionState(guardarRuta as (p: Estado, f: FormData) => Promise<Estado>, { errores: [] });
  const [salida, setSalida] = useState(prefill?.salida ?? "");
  const [llegada, setLlegada] = useState(prefill?.llegada ?? "");
  const [codigo, setCodigo] = useState("");
  const [precio, setPrecio] = useState("");
  const [moneda, setMoneda] = useState("CRC");
  const [bloqueada, setBloqueada] = useState<RutaAnalizada | null>(null);
  const [impacto, setImpacto] = useState<VistaPrevia | null>(null);
  const formulario = useRef<HTMLFormElement>(null);

  const nombre = (id: string) => estaciones.find((e) => e.id === id)?.nombre ?? "";
  const mismaRuta = (r: RutaAnalizada) => r.salida_id === salida && r.llegada_id === llegada;
  const existente = rutas.find(mismaRuta);

  // Vista previa del impacto (cuántos viajes pendientes cambian), con retardo para no consultar en cada tecla.
  useEffect(() => {
    if (!salida || !llegada) { setImpacto(null); return; }
    let vigente = true;
    const t = setTimeout(async () => { const r = await vistaPrevia({ salida, llegada, codigo, precio, moneda }); if (vigente) setImpacto(r); }, 250);
    return () => { vigente = false; clearTimeout(t); };
  }, [salida, llegada, codigo, precio, moneda]);

  const llegan = rutas.filter((r) => r.llegada_id === llegada && !mismaRuta(r));
  const salen = rutas.filter((r) => r.salida_id === salida && !mismaRuta(r));
  const regreso = salida && llegada && salida !== llegada ? rutas.find((r) => r.salida_id === llegada && r.llegada_id === salida) : undefined;
  const lista = (items: RutaAnalizada[]) => { const t = items.map((r) => `${r.etiqueta} (código ${r.codigo})`); return t.slice(0, 6).join(", ") + (t.length > 6 ? ` y ${t.length - 6} más` : ""); };

  function editar(r: RutaAnalizada) {
    setSalida(r.salida_id); setLlegada(r.llegada_id); setCodigo(r.codigo); setPrecio(r.precio === null ? "" : String(r.precio)); setMoneda(r.moneda); setBloqueada(r);
    formulario.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function cancelarEdicion() { setBloqueada(null); setSalida(""); setLlegada(""); setCodigo(""); setPrecio(""); setMoneda("CRC"); }

  return (
    <>
      <Tarjeta titulo="Registrar o actualizar una ruta" subtitulo="Si el par salida → llegada ya existe, se actualiza su código y precio. A → B y B → A son rutas distintas." className="max-w-6xl">
        {estaciones.length === 0 ? (
          <p className="text-sm text-soft">Registre al menos una estación antes de crear rutas.</p>
        ) : (
          <form ref={formulario} action={ejecutar} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-12">
            <div className="sm:col-span-2 xl:col-span-12"><Errores errores={estado.errores} /></div>
            {bloqueada && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm sm:col-span-2 xl:col-span-12">
                <span>Editando <strong>{bloqueada.etiqueta}</strong>. Las estaciones no se cambian: para otro recorrido cree una ruta nueva.</span>
                <button type="button" onClick={cancelarEdicion} className="font-semibold text-primary hover:underline">Cancelar edición</button>
              </div>
            )}
            <label className="block xl:col-span-3"><span className={ETIQUETA}>Salida <span className="text-accent">*</span></span>
              <select name={bloqueada ? undefined : "salida"} required value={salida} disabled={!!bloqueada} onChange={(e) => setSalida(e.target.value)} className={CLASE_SELECT}>
                <option value="">Seleccione…</option>{estaciones.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select></label>
            <label className="block xl:col-span-3"><span className={ETIQUETA}>Llegada <span className="text-accent">*</span></span>
              <select name={bloqueada ? undefined : "llegada"} required value={llegada} disabled={!!bloqueada} onChange={(e) => setLlegada(e.target.value)} className={CLASE_SELECT}>
                <option value="">Seleccione…</option>{estaciones.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select></label>
            {bloqueada && <><input type="hidden" name="salida" value={salida} /><input type="hidden" name="llegada" value={llegada} /></>}
            <label className="block xl:col-span-2"><span className={ETIQUETA}>Código <span className="text-accent">*</span></span>
              <input name="codigo" required maxLength={50} value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Ej. APM" className={CLASE_CAMPO} /></label>
            <label className="block xl:col-span-2"><span className={ETIQUETA}>Precio <span className="text-accent">*</span></span>
              <input name="precio" type="number" required min="0.01" max="1000000000" step="0.01" value={precio} onChange={(e) => setPrecio(e.target.value)} placeholder="0.00" className={CLASE_CAMPO} /></label>
            <label className="block xl:col-span-2"><span className={ETIQUETA}>Moneda <span className="text-accent">*</span></span>
              <select name="moneda" required value={moneda} onChange={(e) => setMoneda(e.target.value)} className={CLASE_SELECT}><option value="CRC">CRC · Colones</option><option value="USD">USD · Dólares</option></select></label>

            {salida && llegada && (
              <div aria-live="polite" className="space-y-1.5 rounded-xl border border-line bg-surface2 px-4 py-3 text-sm sm:col-span-2 xl:col-span-12">
                {existente ? (
                  <>
                    <p className="font-semibold text-amber-700 dark:text-amber-400">Esta ruta ya existe (código {existente.codigo} · {existente.precio_txt}{existente.precio !== "" && existente.precio !== null ? ` ${existente.moneda}` : ""}).</p>
                    {impacto && (() => {
                      const cambios = [impacto.cambia_codigo && `código ${impacto.antes?.codigo} → ${codigo.trim()}`, impacto.cambia_precio && `precio ${impacto.antes?.precio_txt} → ${impacto.precio_nuevo_txt}`].filter(Boolean) as string[];
                      if (cambios.length && impacto.pendientes) return <p className="font-semibold">Al guardar se actualizan {pluralizar(impacto.pendientes, "viaje pendiente", "viajes pendientes")} ({cambios.join(", ")}).{impacto.enviados ? ` Los ${pluralizar(impacto.enviados, "viaje enviado", "viajes enviados")} conservan su precio.` : ""}</p>;
                      if (cambios.length) return <p>Al guardar cambian {cambios.join(" y ")}. No hay viajes pendientes que actualizar.</p>;
                      return <p className="text-soft">Sin cambios respecto a lo guardado.</p>;
                    })()}
                  </>
                ) : <p className="font-semibold text-emerald-700 dark:text-emerald-400">Ruta nueva: {nombre(salida)} → {nombre(llegada)} todavía no está registrada.</p>}
                {impacto && impacto.comparte_con.length > 0 && <p className="text-soft">El código {codigo.trim()} ya lo usa: {impacto.comparte_con.join(", ")}. Está bien si es la misma empresa con varias bodegas.</p>}
                {llegan.length > 0 && <p className="text-soft">Otras rutas que llegan a {nombre(llegada)}: {lista(llegan)}.</p>}
                {salen.length > 0 && <p className="text-soft">Otras rutas que salen de {nombre(salida)}: {lista(salen)}.</p>}
                {regreso && <p className="text-soft">Ruta de regreso ya registrada: {regreso.etiqueta} (código {regreso.codigo}).</p>}
              </div>
            )}
            <div className="sm:col-span-2 xl:col-span-12"><button type="submit" disabled={pendiente} className={BOTON_PRIMARIO}>{pendiente ? "Guardando…" : "Guardar ruta"}</button></div>
          </form>
        )}
      </Tarjeta>
      <div className="mt-6" />
      {rutas.length > 0 && <TablaRutas rutas={rutas} onEditar={editar} />}
    </>
  );
}

function TablaRutas({ rutas, onEditar }: { rutas: RutaAnalizada[]; onEditar: (r: RutaAnalizada) => void }) {
  const [buscar, setBuscar] = useState("");
  const [orden, setOrden] = useState<"salida" | "llegada" | "codigo">("salida");
  const [soloCompartidas, setSoloCompartidas] = useState(false);
  const [soloProblemas, setSoloProblemas] = useState(false);
  const compartidas = rutas.filter((r) => r.comparte_con.length).length;
  const conProblemas = rutas.filter((r) => r.estado !== "ok").length;

  const visibles = useMemo(() => {
    const t = normalizar(buscar).trim();
    const claves = { salida: ["salida", "llegada", "codigo"], llegada: ["llegada", "salida", "codigo"], codigo: ["codigo", "salida", "llegada"] }[orden] as ("salida" | "llegada" | "codigo")[];
    return rutas
      .filter((r) => normalizar(`${r.salida} ${r.llegada} ${r.codigo}`).includes(t) && (!soloCompartidas || r.comparte_con.length > 0) && (!soloProblemas || r.estado !== "ok"))
      .sort((a, b) => { for (const k of claves) { const c = a[k].localeCompare(b[k], "es", { numeric: true, sensitivity: "base" }); if (c) return c; } return 0; });
  }, [rutas, buscar, orden, soloCompartidas, soloProblemas]);

  function confirmar(r: RutaAnalizada, ev: React.FormEvent) {
    let msg = "¿Eliminar esta ruta? Los viajes históricos conservan su código y precio.";
    if (r.viajes_pendientes) msg = `Esta ruta tiene ${pluralizar(r.viajes_pendientes, "viaje pendiente", "viajes pendientes")}. Si la elimina, esos viajes no se podrán editar hasta que vuelva a crear la ruta (los enviados no cambian).\n\n¿Eliminarla de todos modos?`;
    else if (r.viajes_total) msg = `Esta ruta tiene ${pluralizar(r.viajes_total, "viaje", "viajes")} ya enviados; conservan su código y precio.\n\n¿Eliminar la ruta?`;
    if (!confirm(msg)) ev.preventDefault();
  }

  return (
    <Tarjeta titulo="Rutas registradas" subtitulo="Busque por estación o código. Ordene por salida, llegada o código." className="max-w-6xl">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar por estación o código…" aria-label="Buscar ruta" className={CLASE_CAMPO + " min-w-[14rem] flex-1"} />
        <label className="flex items-center gap-2 text-sm text-soft">Ordenar por
          <select value={orden} onChange={(e) => setOrden(e.target.value as typeof orden)} className={CLASE_CAMPO + " w-auto"}><option value="salida">Salida</option><option value="llegada">Llegada</option><option value="codigo">Código</option></select></label>
        {conProblemas > 0 && <label className="flex items-center gap-2 text-sm text-soft"><input type="checkbox" checked={soloProblemas} onChange={(e) => setSoloProblemas(e.target.checked)} className="h-4 w-4 accent-primary" /> Solo con problemas ({conProblemas})</label>}
        {compartidas > 0 && <label className="flex items-center gap-2 text-sm text-soft"><input type="checkbox" checked={soloCompartidas} onChange={(e) => setSoloCompartidas(e.target.checked)} className="h-4 w-4 accent-primary" /> Solo códigos compartidos ({compartidas})</label>}
        <span className="text-sm text-soft" aria-live="polite">{visibles.length === rutas.length ? pluralizar(rutas.length, "ruta", "rutas") : `${visibles.length} de ${rutas.length} rutas`}</span>
      </div>
      <div className="mt-3 overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-surface2"><tr className="text-xs uppercase tracking-wider text-soft"><th className="px-4 py-3">Estado</th><th className="px-4 py-3">Salida</th><th className="px-4 py-3">Llegada</th><th className="px-4 py-3">Código</th><th className="px-4 py-3">Precio vigente</th><th className="px-4 py-3">Viajes</th><th className="px-4 py-3" /></tr></thead>
          <tbody>
            {visibles.map((r) => (
              <tr key={`${r.salida_id}|${r.llegada_id}`} className="border-t border-line align-top">
                <td className="whitespace-nowrap px-4 py-3"><Insignia tono={r.estado === "ok" ? "verde" : r.estado === "falta" || r.estado === "archivada" ? "rojo" : "amarillo"}>{r.estado_texto}</Insignia></td>
                <td className="px-4 py-3">{r.salida}</td>
                <td className="px-4 py-3">{r.llegada}{r.problemas.map((p) => <span key={p} className="mt-0.5 block text-xs font-medium text-red-600 dark:text-red-400">{p}</span>)}</td>
                <td className="px-4 py-3 font-medium">{r.codigo || "—"}{r.comparte_con.length > 0 && <button type="button" title={`También lo usa: ${r.comparte_con.join(", ")}. Clic para ver todas las rutas con este código.`} onClick={() => { setBuscar(r.codigo); setSoloCompartidas(false); setSoloProblemas(false); }} className="badge-gris ml-1.5 inline-flex rounded-full px-2 py-0.5 text-xs font-medium hover:underline">Comparte código</button>}</td>
                <td className="whitespace-nowrap px-4 py-3 font-medium">{r.precio_txt}{r.precio !== "" && r.precio !== null && <span className="text-xs text-soft"> {r.moneda}</span>}</td>
                <td className="whitespace-nowrap px-4 py-3">{r.viajes_total ? <><a href={`/viajes?salida=${r.salida_id}&llegada=${r.llegada_id}`} className="text-primary hover:underline">{r.viajes_total}</a>{r.viajes_pendientes > 0 && <span className="text-xs text-soft"> · {r.viajes_pendientes} pend.</span>}</> : <span className="text-soft">0</span>}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <button type="button" onClick={() => onEditar(r)} className="mr-3 text-primary hover:underline">Editar</button>
                  <form action={eliminarRuta} onSubmit={(e) => confirmar(r, e)} className="inline"><input type="hidden" name="salida" value={r.salida_id} /><input type="hidden" name="llegada" value={r.llegada_id} /><button type="submit" className="text-red-600 hover:underline">Eliminar</button></form>
                </td>
              </tr>
            ))}
            {visibles.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-center text-soft">Ninguna ruta coincide con la búsqueda.</td></tr>}
          </tbody>
        </table>
      </div>
    </Tarjeta>
  );
}
