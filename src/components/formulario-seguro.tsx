"use client";

import Link from "next/link";
import { useState } from "react";
import { BotonEnviar, Formulario } from "./formulario";
import { AreaTexto, BOTON_SECUNDARIO, Campo, CLASE_CAMPO, ETIQUETA, Selector } from "./ui";
import { guardarSeguro } from "@/lib/acciones/catalogos";
import { PERIODICIDADES, TIPOS_SEGURO, type Seguro } from "@/lib/db/tipos";
import { aIso, sumarDias, sumarMeses } from "@/lib/logica/fechas";

/** Hasta cuándo rige un período que empieza en `inicio`: un mes (Mensual) o tres (los demás), menos un día. */
const finSugerido = (inicio: string, periodicidad: string) => { const i = aIso(inicio); return i ? sumarDias(sumarMeses(i, periodicidad === "Mensual" ? 1 : 3), -1) : ""; };

export function FormularioSeguro({ seguro, camiones, camionInicial }: { seguro?: Seguro; camiones: { id: string; placa: string }[]; camionInicial?: string }) {
  const [periodicidad, setPeriodicidad] = useState(seguro?.periodicidad ?? "Mensual");
  const [inicio, setInicio] = useState(aIso(seguro?.fechainicio) ?? "");
  const [fin, setFin] = useState(aIso(seguro?.fechafin) ?? "");
  const [finManual, setFinManual] = useState(!!seguro); // en edición no se pisa lo ya registrado
  const cambiar = (i: string, p: string) => { if (!finManual) setFin(finSugerido(i, p)); };

  return (
    <Formulario accion={guardarSeguro} className="max-w-3xl rounded-2xl border border-line bg-surface p-5 card-shadow sm:p-6">
      <input type="hidden" name="id" value={seguro?.id_seguro ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Selector nombre="id_camion" etiqueta="Camión" valor={seguro?.id_camion ?? camionInicial} requerido vacio="Seleccione…" autoFocus={!seguro} opciones={camiones.map((c) => ({ valor: c.id, texto: c.placa }))} />
        <Selector nombre="tiposeguro" etiqueta="Tipo de seguro" valor={seguro?.tiposeguro ?? "Auto"} requerido opciones={seguro?.tiposeguro && !(TIPOS_SEGURO as readonly string[]).includes(seguro.tiposeguro) ? [seguro.tiposeguro, ...TIPOS_SEGURO] : [...TIPOS_SEGURO]} />
        <Campo nombre="aseguradora" etiqueta="Aseguradora" valor={seguro?.aseguradora} />
        <Campo nombre="numeropoliza" etiqueta="Número de póliza" valor={seguro?.numeropoliza} />
        <Selector nombre="periodicidad" etiqueta="Periodicidad" valor={periodicidad} requerido opciones={[...PERIODICIDADES]} onChange={(e) => { setPeriodicidad(e.target.value); cambiar(inicio, e.target.value); }} />
        <Campo nombre="montoprima" etiqueta="Monto prima (CRC)" valor={seguro?.montoprima} tipo="number" step="0.01" min="0" inputMode="decimal" />
        <label className="block"><span className={ETIQUETA}>Vigencia desde <span className="text-accent">*</span></span>
          <input name="fechainicio" type="date" required value={inicio} onChange={(e) => { setInicio(e.target.value); cambiar(e.target.value, periodicidad); }} className={CLASE_CAMPO} /></label>
        <label className="block"><span className={ETIQUETA}>Vigencia hasta <span className="text-accent">*</span></span>
          <input name="fechafin" type="date" required value={fin} min={inicio || undefined} onChange={(e) => { setFin(e.target.value); setFinManual(true); }} className={CLASE_CAMPO} />
          {!finManual && <span className="mt-1 block text-xs text-soft">Se sugiere según la periodicidad; puede cambiarla.</span>}</label>
        <Campo nombre="fechaultimopago" etiqueta="Fecha límite de pago" valor={aIso(seguro?.fechaultimopago) ?? ""} tipo="date" ayuda="La que indica la aseguradora; es independiente de la vigencia." />
        <Selector nombre="estado" etiqueta="Estado" valor={seguro?.estado ?? "Activo"} requerido opciones={["Activo", "Renovado", "Cancelado"]} />
        <AreaTexto nombre="notas" etiqueta="Notas" valor={seguro?.notas} />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-5"><BotonEnviar className="px-7 py-3">Guardar póliza</BotonEnviar><Link href="/seguros" className={BOTON_SECUNDARIO + " py-3"}>Cancelar</Link></div>
    </Formulario>
  );
}
