"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useAccionConservando } from "./usar-accion";
import { Combobox, type ItemCombo } from "./combobox";
import { Icono } from "./icono";
import { BOTON_PRIMARIO, BOTON_SECUNDARIO, CLASE_CAMPO, CLASE_SELECT, ETIQUETA, Errores, cn } from "./ui";
import { guardarViaje } from "@/lib/acciones/viajes";
import { crearRutaRapida } from "@/lib/acciones/rutas";
import { aIso, semanaIso } from "@/lib/logica/fechas";
import { formatoMoneda } from "@/lib/logica/formato";
import type { OpcionRuta } from "@/lib/logica/rutas";
import type { Estado } from "@/lib/acciones/util";

export interface InicialViaje {
  id: string; fecha: string; id_salida: string; id_llegada: string; categoria: string; empresatrabajo: string; id_camion: string; id_chofer: string;
  contenedor: string; chasis: string; guiatirmanifiesto: string; codigoruta: string; precio: number | null; moneda: string;
}

const trayecto = (r: OpcionRuta) => (r.salida === r.llegada ? r.salida : `${r.salida} → ${r.llegada}`);
const aItem = (r: OpcionRuta): ItemCombo => ({
  value: `${r.salida_id}|${r.llegada_id}`, label: `${r.codigo} · ${trayecto(r)}${r.historica ? " (ruta histórica)" : ""}`,
  detail: r.precio_txt + (r.precio !== "" && r.precio !== null ? ` ${r.moneda}` : ""), busqueda: `${r.codigo} ${r.salida} ${r.llegada}`,
});

export function FormularioViaje({ inicial, rutasIniciales, estaciones, camiones, choferes, empresas, categorias, enviado, repitiendo }: {
  inicial: InicialViaje; rutasIniciales: OpcionRuta[]; estaciones: { id: string; nombre: string }[];
  camiones: { id: string; placa: string; chofer: string; archivado: boolean }[]; choferes: { id: string; nombre: string; archivado: boolean }[];
  empresas: string[]; categorias: string[]; enviado: boolean; repitiendo: boolean;
}) {
  const { estado, ejecutar, pendiente, formulario } = useAccionConservando(guardarViaje as (p: Estado, f: FormData) => Promise<Estado>);
  const [rutas, setRutas] = useState(rutasIniciales);
  const [ruta, setRuta] = useState(inicial.id_salida && inicial.id_llegada ? `${inicial.id_salida}|${inicial.id_llegada}` : "");
  const [fecha, setFecha] = useState(inicial.fecha);
  const [camion, setCamion] = useState(inicial.id_camion);
  const [chofer, setChofer] = useState(inicial.id_chofer);
  const [empresaSel, setEmpresaSel] = useState(inicial.empresatrabajo && !empresas.includes(inicial.empresatrabajo) ? "__nueva__" : inicial.empresatrabajo);
  const [aviso, setAviso] = useState("");
  const [rapida, setRapida] = useState(false);
  const [rapidaErrores, setRapidaErrores] = useState<string[]>([]);
  const [r, setR] = useState({ salida: "", llegada: "", codigo: "", precio: "", moneda: "CRC" });
  const [guardandoRuta, setGuardandoRuta] = useState(false);
  const [comparte, setComparte] = useState<string[]>([]);

  const items = useMemo(() => rutas.map(aItem), [rutas]);
  const elegida = rutas.find((x) => `${x.salida_id}|${x.llegada_id}` === ruta) ?? null;
  const [salida, llegada] = ruta ? ruta.split("|") : ["", ""];
  const semana = aIso(fecha) ? semanaIso(aIso(fecha)!).semana : null;
  const congelada = enviado && !!inicial.codigoruta && inicial.precio !== null;
  const precio = congelada ? inicial.precio : elegida?.precio ?? null;
  const moneda = congelada ? inicial.moneda || "CRC" : elegida?.moneda ?? "CRC";
  const rep = repitiendo ? "ring-2 ring-primary/30" : "";

  async function guardarRapida() {
    setRapidaErrores([]); setGuardandoRuta(true);
    const res = await crearRutaRapida(r);
    setGuardandoRuta(false);
    if (res.errores.length || !res.ruta) { setRapidaErrores(res.errores); return; }
    setRutas((rs) => [...rs.filter((x) => !(x.salida_id === res.ruta!.salida_id && x.llegada_id === res.ruta!.llegada_id)), res.ruta!]);
    setRuta(`${res.ruta.salida_id}|${res.ruta.llegada_id}`);
    setComparte(res.comparteCon ?? []);
    setRapida(false); setR({ salida: "", llegada: "", codigo: "", precio: "", moneda: "CRC" });
  }

  return (
    <form ref={formulario} action={ejecutar} onSubmit={(e) => { if (!enviado && !ruta) { e.preventDefault(); setAviso("Elija una ruta de la lista antes de guardar."); } }} className="rounded-2xl border border-line bg-surface p-5 card-shadow sm:p-6">
      <Errores errores={estado.errores} />
      {repitiendo && <p className="mb-4 flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm text-ink"><Icono nombre="refresh" className="h-4 w-4 shrink-0 text-primary" /> Se conservaron del viaje anterior los campos resaltados (fecha, ruta, empresa, categoría, camión y chofer). Solo complete contenedor, chasis y guía.</p>}
      {enviado && <p className="mb-4 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-900/40 dark:bg-surface2 dark:text-amber-200"><Icono nombre="lock" className="h-4 w-4 shrink-0" /> Este viaje ya fue enviado a la contadora: su ruta y precio quedan congelados. Para cambiarlos, desmarque «Enviada» en la bitácora.</p>}
      <input type="hidden" name="id" value={inicial.id} />
      <input type="hidden" name="id_salida" value={salida} /><input type="hidden" name="id_llegada" value={llegada} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className={ETIQUETA}>Fecha <span className="text-accent">*</span></span>
          <input name="fecha" type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={cn(CLASE_CAMPO, rep)} /></label>
        <label className="block"><span className={ETIQUETA}>Semana</span>
          <input readOnly value={semana ? `Semana ${semana}` : ""} className={CLASE_CAMPO + " cursor-not-allowed bg-surface2 text-soft"} /><span className="mt-1 block text-xs text-soft">Se calcula automáticamente desde la fecha.</span></label>

        <div className="sm:col-span-2">
          <label htmlFor="ruta-buscar" className={ETIQUETA}>Ruta <span className="text-accent">*</span></label>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
            <div>
              <Combobox id="ruta-buscar" items={items} valor={ruta} disabled={enviado} className={rep} placeholder="Escriba código o estación: «APM», «Moín», «51»…" sinResultados="No hay una ruta así. Puede crearla con el enlace de abajo."
                onChange={(it) => { setRuta(it?.value ?? ""); setAviso(""); }} />
              <p className={cn("mt-1.5 text-xs", aviso ? "font-semibold text-red-600 dark:text-red-400" : elegida ? "text-emerald-600 dark:text-emerald-400" : "text-soft")}>
                {aviso || (elegida ? `Ruta ${elegida.codigo}: ${trayecto(elegida)}.${comparte.length ? ` Comparte código con: ${comparte.join(", ")}.` : ""}` : inicial.id_salida && !ruta ? "La ruta de este viaje ya no está registrada. Elija otra o créela aquí." : "Escriba el código o el nombre de una estación y elija de la lista.")}
              </p>
              {!enviado && <button type="button" onClick={() => setRapida(true)} className="mt-1 text-xs font-semibold text-primary hover:underline">¿No encuentra la ruta? Créela aquí mismo</button>}
            </div>
            <div className={cn("flex flex-col justify-center rounded-xl border border-line bg-surface2 px-4 py-3", rep)} aria-live="polite">
              <p className="text-xs font-semibold uppercase tracking-wider text-soft">Código y tarifa</p>
              <p className="mt-0.5 font-display text-2xl font-bold leading-tight text-ink">{precio === null || precio === "" ? "—" : formatoMoneda(precio, moneda)}</p>
              <p className="text-xs text-soft">{elegida || congelada ? `Código ${congelada ? inicial.codigoruta : elegida?.codigo} · ${congelada ? "tarifa congelada (viaje enviado)" : "tarifa vigente"}` : "Elija una ruta para ver su precio."}</p>
            </div>
          </div>

          {rapida && (
            <div className="mt-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
              <div className="flex items-start justify-between gap-3">
                <div><p className="font-display text-base font-semibold text-ink">Crear una ruta nueva</p><p className="text-xs text-soft">Se guarda en el menú Rutas y queda elegida para este viaje. Varias rutas pueden compartir código.</p></div>
                <button type="button" onClick={() => setRapida(false)} aria-label="Cerrar" className="text-soft hover:text-ink"><Icono nombre="x" className="h-4 w-4" /></button>
              </div>
              {rapidaErrores.length > 0 && <p className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-400 dark:border-red-900/50 dark:bg-surface2 dark:text-red-400">{rapidaErrores.join(" ")}</p>}
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void guardarRapida(); } }}>
                <label className="block"><span className={ETIQUETA}>Salida</span><select value={r.salida} onChange={(e) => setR({ ...r, salida: e.target.value })} className={CLASE_SELECT}><option value="">Seleccione…</option>{estaciones.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></label>
                <label className="block"><span className={ETIQUETA}>Llegada</span><select value={r.llegada} onChange={(e) => setR({ ...r, llegada: e.target.value })} className={CLASE_SELECT}><option value="">Seleccione…</option>{estaciones.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></label>
                <label className="block"><span className={ETIQUETA}>Código</span><input value={r.codigo} maxLength={50} onChange={(e) => setR({ ...r, codigo: e.target.value })} placeholder="Ej. APM" className={CLASE_CAMPO} /></label>
                <label className="block"><span className={ETIQUETA}>Precio</span><input type="number" min="0.01" step="0.01" value={r.precio} onChange={(e) => setR({ ...r, precio: e.target.value })} placeholder="0.00" className={CLASE_CAMPO} /></label>
                <label className="block"><span className={ETIQUETA}>Moneda</span><select value={r.moneda} onChange={(e) => setR({ ...r, moneda: e.target.value })} className={CLASE_SELECT}><option>CRC</option><option>USD</option></select></label>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={guardandoRuta} onClick={guardarRapida} className={BOTON_PRIMARIO + " px-4 py-2"}>{guardandoRuta ? "Guardando…" : "Guardar y usar esta ruta"}</button>
                <button type="button" onClick={() => setRapida(false)} className={BOTON_SECUNDARIO}>Cancelar</button>
              </div>
            </div>
          )}
        </div>

        <label className="block"><span className={ETIQUETA}>Categoría <span className="text-accent">*</span></span>
          <div className="relative"><select name="categoria" required defaultValue={inicial.categoria} className={cn(CLASE_SELECT, rep)}>{categorias.map((c) => <option key={c}>{c}</option>)}</select>
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-soft"><Icono nombre="chevron-down" className="h-4 w-4" /></span></div>
          <span className="mt-1 block text-xs text-soft">Viaje completo, desvío o ruptura, según el servicio realizado.</span></label>

        <div className="block">
          <label className={ETIQUETA} htmlFor="empresa-sel">Empresa para la que se trabaja <span className="text-accent">*</span></label>
          <div className="relative">
            <select id="empresa-sel" name="empresa_sel" required value={empresaSel} onChange={(e) => setEmpresaSel(e.target.value)} className={cn(CLASE_SELECT, rep)}>
              <option value="">Seleccione…</option>{empresas.map((e) => <option key={e}>{e}</option>)}<option value="__nueva__">+ Agregar empresa nueva…</option>
            </select>
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-soft"><Icono nombre="chevron-down" className="h-4 w-4" /></span>
          </div>
          {empresaSel === "__nueva__" && (
            <div className="mt-2">
              <input name="empresa_nueva" required maxLength={100} defaultValue={inicial.empresatrabajo && !empresas.includes(inicial.empresatrabajo) ? inicial.empresatrabajo : ""} placeholder="Nombre de la empresa" autoFocus className={CLASE_CAMPO} />
              <button type="button" onClick={() => setEmpresaSel("")} className="mt-1 text-xs text-soft hover:underline">Cancelar, elegir de la lista</button>
            </div>
          )}
        </div>

        <label className="block"><span className={ETIQUETA}>Camión <span className="text-accent">*</span></span>
          <div className="relative"><select name="id_camion" required value={camion} className={cn(CLASE_SELECT, rep)}
            onChange={(e) => { setCamion(e.target.value); const c = camiones.find((x) => x.id === e.target.value); if (c?.chofer) setChofer(c.chofer); }}>
            <option value="">Seleccione…</option>{camiones.map((c) => <option key={c.id} value={c.id}>{c.placa}{c.archivado ? " (archivado)" : ""}</option>)}</select>
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-soft"><Icono nombre="chevron-down" className="h-4 w-4" /></span></div></label>
        <label className="block"><span className={ETIQUETA}>Chofer <span className="text-accent">*</span></span>
          <div className="relative"><select name="id_chofer" required value={chofer} onChange={(e) => setChofer(e.target.value)} className={cn(CLASE_SELECT, rep)}>
            <option value="">Seleccione…</option>{choferes.map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.archivado ? " (archivado)" : ""}</option>)}</select>
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-soft"><Icono nombre="chevron-down" className="h-4 w-4" /></span></div></label>
        <label className="block"><span className={ETIQUETA}>Contenedor</span><input name="contenedor" defaultValue={inicial.contenedor} autoFocus={repitiendo} className={CLASE_CAMPO} /></label>
        <label className="block"><span className={ETIQUETA}>Chasis</span><input name="chasis" defaultValue={inicial.chasis} className={CLASE_CAMPO} /></label>
        <label className="block"><span className={ETIQUETA}>Guía / TIR / Manifiesto</span><input name="guiatirmanifiesto" defaultValue={inicial.guiatirmanifiesto} className={CLASE_CAMPO} /></label>
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={pendiente} className={BOTON_PRIMARIO + " px-7 py-3"}>{pendiente ? "Guardando…" : "Guardar viaje"}</button>
          {!inicial.id && <button type="submit" name="accion_guardar" value="otro" disabled={pendiente} title="Guarda este viaje y abre otro formulario con la misma fecha, ruta, camión y chofer" className={BOTON_SECUNDARIO + " py-3"}><Icono nombre="plus" className="h-4 w-4" /> Guardar y registrar otro</button>}
          <Link href="/viajes" className="px-2 text-sm font-medium text-soft hover:underline">Cancelar</Link>
        </div>
      </div>
    </form>
  );
}
