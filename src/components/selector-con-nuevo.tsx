"use client";

import { useState } from "react";
import { Icono } from "./icono";
import { CLASE_CAMPO, CLASE_SELECT, ETIQUETA } from "./ui";

/** Lista de opciones con la posibilidad de escribir una nueva (por ejemplo, una marca de camión). */
export function SelectorConNuevo({ nombre, etiqueta, opciones, valor, requerido, etiquetaNueva = "+ Agregar nueva…", placeholder }: {
  nombre: string; etiqueta: string; opciones: string[]; valor?: string; requerido?: boolean; etiquetaNueva?: string; placeholder?: string;
}) {
  const enLista = !valor || opciones.some((o) => o.toLowerCase() === valor.toLowerCase());
  const [sel, setSel] = useState(enLista ? (opciones.find((o) => o.toLowerCase() === (valor ?? "").toLowerCase()) ?? "") : "__nueva__");
  return (
    <div className="block">
      <label className={ETIQUETA} htmlFor={`${nombre}-sel`}>{etiqueta}{requerido && <span className="text-accent"> *</span>}</label>
      <div className="relative">
        <select id={`${nombre}-sel`} name={`${nombre}_sel`} required={requerido} value={sel} onChange={(e) => setSel(e.target.value)} className={CLASE_SELECT}>
          <option value="">Seleccione…</option>{opciones.map((o) => <option key={o}>{o}</option>)}<option value="__nueva__">{etiquetaNueva}</option>
        </select>
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-soft"><Icono nombre="chevron-down" className="h-4 w-4" /></span>
      </div>
      {sel === "__nueva__" && (
        <div className="mt-2">
          <input name={`${nombre}_nueva`} required maxLength={50} autoFocus placeholder={placeholder} defaultValue={enLista ? "" : valor} className={CLASE_CAMPO} />
          <button type="button" onClick={() => setSel("")} className="mt-1 text-xs text-soft hover:underline">Cancelar, elegir de la lista</button>
        </div>
      )}
    </div>
  );
}
