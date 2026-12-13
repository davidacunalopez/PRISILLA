"use client";

import { useState, useTransition } from "react";
import { Alerta, BOTON_PRIMARIO, BOTON_SECUNDARIO, CLASE_CAMPO, Errores, cn } from "@/components/ui";
import { useAccionConservando } from "@/components/usar-accion";
import { enviarPruebaDeAvisos, guardarPreferencias, vistaPreviaDeHoy, type VistaPreviaAvisos } from "@/lib/acciones/avisos";
import type { PrefsAvisos } from "@/lib/logica/avisos";
import type { Estado } from "@/lib/acciones/util";
import { DispositivoPush } from "./dispositivo-push";

const NUM = CLASE_CAMPO + " w-20 px-2.5 py-1.5 text-center";

function Aviso({ nombre, titulo, descripcion, activo, children }: { nombre: string; titulo: string; descripcion: string; activo: boolean; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line p-4">
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" name={nombre} defaultChecked={activo} className="mt-1 h-4 w-4 shrink-0 accent-primary" />
        <span className="min-w-0"><span className="block font-semibold">{titulo}</span><span className="mt-0.5 block text-sm text-soft">{descripcion}</span></span>
      </label>
      {children && <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 pl-7 text-sm">{children}</div>}
    </div>
  );
}
const Campo = ({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) => <label className="flex flex-wrap items-center gap-2 text-soft">{etiqueta}{children}</label>;

export function PreferenciasAvisos({ prefs, correo, smtpListo, pushListo, dispositivos }: { prefs: PrefsAvisos; correo: string; smtpListo: boolean; pushListo: boolean; dispositivos: number }) {
  const { estado, ejecutar, pendiente, formulario } = useAccionConservando(guardarPreferencias as (p: Estado, f: FormData) => Promise<Estado>);
  const [prueba, setPrueba] = useState<Estado | null>(null);
  const [vista, setVista] = useState<VistaPreviaAvisos | null>(null);
  const [trabajando, empezar] = useTransition();

  return (
    <form ref={formulario} action={ejecutar} className="space-y-4">
      <Errores errores={estado.errores} />
      {estado.ok && !estado.errores.length && <Alerta variante="success" mensaje={estado.ok} />}

      <div className="rounded-xl border border-line p-4">
        <p className="font-semibold">¿Dónde quiere recibirlos?</p>
        <div className="mt-3 space-y-3 text-sm">
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" name="canal_correo" defaultChecked={prefs.canales.correo} className="mt-1 h-4 w-4 accent-primary" />
            <span>Correo <span className="text-soft">a <strong className="break-all text-ink">{correo}</strong>{!smtpListo && " (el envío de correos aún no está configurado en el servidor)"}</span></span>
          </label>
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" name="canal_push" defaultChecked={prefs.canales.push} className="mt-1 h-4 w-4 accent-primary" />
            <span>Notificación al celular <span className="text-soft">(a cada dispositivo que active aquí abajo)</span></span>
          </label>
          <DispositivoPush servidorListo={pushListo} registrados={dispositivos} />
        </div>
      </div>

      <p className="pt-1 text-sm text-soft">Elija qué avisos quiere recibir. Todos se envían una vez al día, a las 7:00 a. m., y solo si hay algo que avisar. Recibirá un solo mensaje con todo lo que toque ese día.</p>

      <Aviso nombre="diario_activo" activo={prefs.diario_rojas.activo} titulo="Pólizas por vencer" descripcion="Cada día mientras una póliza esté en rojo (le quedan pocos días). Los días del umbral rojo se cambian en Configuración." />
      <Aviso nombre="esc_activo" activo={prefs.escalonadas.activo} titulo="Recordatorios anticipados de pólizas" descripcion="Un aviso solo el día en que faltan exactamente esos días para el vencimiento.">
        <Campo etiqueta="Avisar cuando falten (días)"><input name="esc_dias" defaultValue={prefs.escalonadas.dias.join(", ")} inputMode="numeric" placeholder="30, 15, 7, 1" className={CLASE_CAMPO + " w-40 px-2.5 py-1.5"} /></Campo>
      </Aviso>
      <Aviso nombre="renov_activo" activo={prefs.sin_renovar.activo} titulo="Pólizas vencidas sin renovar" descripcion="Pólizas que ya vencieron y siguen como «Activo» hasta que las renueve o cambie su estado.">
        <Campo etiqueta="Repetir cada"><input name="renov_cada" type="number" min={1} max={30} defaultValue={prefs.sin_renovar.cada} className={NUM} /> días</Campo>
      </Aviso>
      <Aviso nombre="viajes_activo" activo={prefs.viajes_sin_enviar.activo} titulo="Viajes sin enviar a la contadora" descripcion="Viajes pendientes que llevan varios días sin marcarse como enviados.">
        <Campo etiqueta="Con"><input name="viajes_dias" type="number" min={1} max={90} defaultValue={prefs.viajes_sin_enviar.dias} className={NUM} /> días o más</Campo>
        <Campo etiqueta="Repetir cada"><input name="viajes_cada" type="number" min={1} max={30} defaultValue={prefs.viajes_sin_enviar.cada} className={NUM} /> días</Campo>
      </Aviso>
      <Aviso nombre="gas_activo" activo={prefs.gasolina.activo} titulo="Gasolina" descripcion="Resumen del mes anterior y alerta de facturas que se salen de lo normal.">
        <label className="flex flex-wrap items-center gap-2 text-soft"><input type="checkbox" name="gas_mensual" defaultChecked={prefs.gasolina.mensual} className="h-4 w-4 accent-primary" /> Resumen mensual el día <input name="gas_dia" type="number" min={1} max={28} defaultValue={prefs.gasolina.dia_mes} className={NUM} /> de cada mes</label>
        <label className="flex flex-wrap items-center gap-2 text-soft"><input type="checkbox" name="gas_alta" defaultChecked={prefs.gasolina.factura_alta} className="h-4 w-4 accent-primary" /> Factura alta: más de <input name="gas_alta_pct" type="number" min={5} max={500} defaultValue={prefs.gasolina.factura_alta_pct} className={NUM} /> % sobre el promedio reciente</label>
      </Aviso>
      <Aviso nombre="sem_activo" activo={prefs.resumen_semanal.activo} titulo="Resumen semanal (lunes)" descripcion="Pólizas por vencer, viajes por enviar y el cierre de la semana anterior." />

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <button type="submit" disabled={pendiente} className={BOTON_PRIMARIO}>{pendiente ? "Guardando…" : "Guardar preferencias"}</button>
        <button type="button" disabled={trabajando} onClick={() => empezar(async () => setVista(await vistaPreviaDeHoy()))} className={BOTON_SECUNDARIO}>Ver qué me avisaría hoy</button>
        <button type="button" disabled={trabajando} onClick={() => empezar(async () => setPrueba(await enviarPruebaDeAvisos()))} className={BOTON_SECUNDARIO}>{trabajando ? "Enviando…" : "Enviar prueba"}</button>
      </div>
      <p className="text-xs text-soft">«Ver qué me avisaría hoy» y «Enviar prueba» usan lo que tiene <strong>guardado</strong>: guarde antes de probar.</p>

      {prueba && <div><Errores errores={prueba.errores} />{prueba.ok && <Alerta variante="success" mensaje={prueba.ok} />}</div>}
      {vista && (
        <div className={cn("rounded-xl border border-line bg-surface2/50 p-4 text-sm")}>
          <p className="font-semibold">Avisos de hoy ({vista.hoy})</p>
          {vista.secciones.length === 0 ? <p className="mt-1 text-soft">Con sus preferencias actuales, hoy no le tocaría ningún aviso.</p> : vista.secciones.map((s) => (
            <div key={s.titulo} className="mt-3"><p className="font-medium">{s.titulo}</p><p className="text-soft">{s.resumen}</p><ul className="mt-1 list-disc space-y-0.5 pl-5 text-soft">{s.lineas.slice(0, 6).map((l) => <li key={l}>{l}</li>)}{s.lineas.length > 6 && <li>y {s.lineas.length - 6} más…</li>}</ul></div>
          ))}
        </div>
      )}
    </form>
  );
}
