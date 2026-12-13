"use client";

import Link from "next/link";
import { useState } from "react";
import { Formulario, BotonEnviar } from "./formulario";
import { BOTON_SECUNDARIO, CLASE_CAMPO, CLASE_SELECT, ETIQUETA } from "./ui";
import { guardarGasto } from "@/lib/acciones/catalogos";
import { aIso } from "@/lib/logica/fechas";
import { aNumero, formatoCRC } from "@/lib/logica/formato";
import { COMBUSTIBLES, type Gasto } from "@/lib/db/tipos";

export function FormularioGasto({ gasto, base, fechaInicial, camiones, choferes }: {
  gasto?: Gasto; /** Factura anterior de la que se copian fecha, camión, chofer y combustible (guardar y registrar otra). */ base?: Gasto; fechaInicial: string; camiones: { id: string; placa: string; chofer: string }[]; choferes: { id: string; nombre: string }[];
}) {
  const origen = gasto ?? base;
  const repitiendo = !gasto && !!base;
  const choferObligatorio = !(gasto && !gasto.id_chofer); // facturas antiguas sin chofer se pueden editar tal cual
  const [camion, setCamion] = useState(origen?.id_camion ?? "");
  const [chofer, setChofer] = useState(origen?.id_chofer ?? "");
  const [litros, setLitros] = useState(gasto?.cantidadcomprada?.toString() ?? "");
  const [total, setTotal] = useState(gasto?.montototal?.toString() ?? "");
  const porLitro = aNumero(litros) > 0 && aNumero(total) > 0 ? aNumero(total) / aNumero(litros) : null;

  return (
    <Formulario accion={guardarGasto} className="max-w-3xl rounded-2xl border border-line bg-surface p-5 card-shadow sm:p-6">
      {repitiendo && <p className="mb-4 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm text-ink">Se conservaron fecha, camión, chofer y combustible de la factura anterior. Solo escriba la boleta, los litros y el total.</p>}
      <input type="hidden" name="id" value={gasto?.id_registro ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className={ETIQUETA}>Fecha <span className="text-accent">*</span></span><input name="fecha" type="date" required defaultValue={aIso(origen?.fecha) ?? fechaInicial} className={CLASE_CAMPO} /></label>
        <label className="block"><span className={ETIQUETA}>Tipo de combustible <span className="text-accent">*</span></span>
          <select name="tipocombustible" required defaultValue={origen?.tipocombustible || "Diesel"} className={CLASE_SELECT}>{COMBUSTIBLES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="block"><span className={ETIQUETA}>Camión <span className="text-accent">*</span></span>
          <select name="id_camion" required value={camion} autoFocus={!gasto && !repitiendo} className={CLASE_SELECT} onChange={(e) => { setCamion(e.target.value); const c = camiones.find((x) => x.id === e.target.value); if (c?.chofer) setChofer(c.chofer); }}>
            <option value="">Seleccione…</option>{camiones.map((c) => <option key={c.id} value={c.id}>{c.placa}</option>)}</select></label>
        <label className="block"><span className={ETIQUETA}>Chofer{choferObligatorio && <span className="text-accent"> *</span>}</span>
          <select name="id_chofer" required={choferObligatorio} value={chofer} onChange={(e) => setChofer(e.target.value)} className={CLASE_SELECT}><option value="">{choferObligatorio ? "Seleccione…" : "Sin asignar"}</option>{choferes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
        <label className="block"><span className={ETIQUETA}>Número de boleta <span className="text-accent">*</span></span><input name="numeroboleta" required defaultValue={gasto?.numeroboleta} autoFocus={repitiendo} className={CLASE_CAMPO} /></label>
        <label className="block"><span className={ETIQUETA}>Litros <span className="text-accent">*</span></span><input name="cantidadcomprada" type="number" required min="0.001" step="0.001" inputMode="decimal" value={litros} onChange={(e) => setLitros(e.target.value)} className={CLASE_CAMPO} /></label>
        <label className="block"><span className={ETIQUETA}>Total pagado (CRC) <span className="text-accent">*</span></span><input name="montototal" type="number" required min="0.01" step="0.01" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} className={CLASE_CAMPO} /></label>
        <div className="flex flex-col justify-center rounded-xl border border-line bg-surface2 px-4 py-3" aria-live="polite">
          <p className="text-xs font-semibold uppercase tracking-wider text-soft">Precio por litro</p>
          <p className="font-display text-2xl font-bold text-ink">{porLitro === null ? "—" : formatoCRC(porLitro)}</p>
          <p className="text-xs text-soft">Se calcula solo: total ÷ litros.</p>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-5"><BotonEnviar className="px-7 py-3">Guardar factura</BotonEnviar>{!gasto && <button type="submit" name="accion_guardar" value="otro" title="Guarda esta factura y abre otra con la misma fecha, camión y chofer" className={BOTON_SECUNDARIO + " py-3"}>+ Guardar y registrar otra</button>}<Link href="/gasolina" className={BOTON_SECUNDARIO + " py-3"}>Cancelar</Link></div>
    </Formulario>
  );
}
