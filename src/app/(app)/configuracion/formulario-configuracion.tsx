"use client";

import { useTransition, useState } from "react";
import { useAccionConservando } from "@/components/usar-accion";
import { Alerta, BOTON_PRIMARIO, BOTON_SECUNDARIO, CLASE_CAMPO, ETIQUETA, Errores, Insignia, Tarjeta } from "@/components/ui";
import { Icono } from "@/components/icono";
import { enviarCorreoDePrueba, guardarConfiguracion } from "@/lib/acciones/configuracion";
import type { Config } from "@/lib/db/tipos";
import type { Estado } from "@/lib/acciones/util";

interface Props { config: Config; estadoCorreo: { smtpListo: boolean; remitente: string; cronListo: boolean }; esAdmin: boolean }

export function FormularioConfiguracion({ config, estadoCorreo, esAdmin }: Props) {
  const { estado, ejecutar, pendiente, formulario } = useAccionConservando(guardarConfiguracion as (p: Estado, f: FormData) => Promise<Estado>);
  const [prueba, setPrueba] = useState<Estado | null>(null);
  const [probando, empezar] = useTransition();
  const campo = (n: string, etiqueta: string, v: string | number, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block"><span className={ETIQUETA}>{etiqueta}</span><input name={n} defaultValue={v} className={CLASE_CAMPO} {...extra} /></label>
  );
  return (
    <>
      <Tarjeta className="max-w-3xl">
        <form ref={formulario} action={ejecutar}>
          <Errores errores={estado.errores} />
          <div className="grid gap-4 sm:grid-cols-2">
            {campo("nombre_app", "Nombre de la aplicación *", config.nombre_app, { required: true })}
            {campo("nombre_empresa", "Nombre de la empresa", config.nombre_empresa)}
            {campo("moneda", "Moneda", config.moneda, { required: true })}
            <span />
            {campo("umbral_rojo_dias", "Rojo: días o menos", config.umbral_rojo_dias, { type: "number", required: true })}
            {campo("umbral_amarillo_dias", "Amarillo: días o menos", config.umbral_amarillo_dias, { type: "number", required: true })}
          </div>
          <p className="mt-4 text-sm text-soft">Con la configuración recomendada: verde con más de 28 días, amarillo de 8 a 28 días y rojo con 7 días o menos. El correo diario se envía solo para pólizas rojas.</p>

          <div className="mt-6 border-t border-line pt-6">
            <h3 className="font-display text-lg font-semibold">Marcas de camiones</h3>
            <p className="mb-4 mt-1 text-sm text-soft">Escriba una marca por línea. Estas serán las opciones disponibles al crear o editar un camión.</p>
            <label className="block"><span className={ETIQUETA}>Catálogo de marcas</span><textarea name="marcas_camiones" rows={8} defaultValue={config.marcas_camiones.join("\n")} className={CLASE_CAMPO} /></label>
          </div>
          <div className="mt-6 border-t border-line pt-6">
            <h3 className="font-display text-lg font-semibold">Empresas para las que se trabaja</h3>
            <p className="mb-4 mt-1 text-sm text-soft">Escriba una empresa por línea. Aparecerán como opciones al registrar un viaje.</p>
            <label className="block"><span className={ETIQUETA}>Catálogo de empresas</span><textarea name="empresas_trabajo" rows={6} defaultValue={config.empresas_trabajo.join("\n")} className={CLASE_CAMPO} /></label>
          </div>
          <div id="correo" className="mt-6 border-t border-line pt-6">
            <h3 className="font-display text-lg font-semibold">Notificaciones por correo</h3>
            <p className="mb-4 mt-1 text-sm text-soft">Avisos automáticos por Gmail: <strong>cada día</strong> si hay pólizas por vencer o vencidas, y un <strong>resumen cada lunes</strong> con las pólizas, los viajes por enviar a la contadora y el cierre de la semana anterior.</p>
            <div className="mb-4 flex flex-wrap gap-2 text-xs font-semibold">
              <Insignia tono={estadoCorreo.smtpListo ? "verde" : "amarillo"} className="px-3 py-1">{estadoCorreo.smtpListo ? `Cuenta de envío: ${estadoCorreo.remitente}` : "Falta la cuenta de envío (SMTP_USER y SMTP_PASSWORD)"}</Insignia>
              <Insignia tono={estadoCorreo.cronListo ? "verde" : "amarillo"} className="px-3 py-1">{estadoCorreo.cronListo ? "Envíos programados activos" : "Falta activar los envíos programados (CRON_SECRET y SUPABASE_SERVICE_ROLE_KEY)"}</Insignia>
            </div>
            <label className="block"><span className={ETIQUETA}>Quién recibe los avisos (un correo por línea)</span><textarea name="correos_alerta" rows={3} defaultValue={config.correos_alerta.join("\n")} className={CLASE_CAMPO} /></label>
            <div className="mt-4 flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="alerta_diaria" defaultChecked={config.alerta_diaria} className="h-4 w-4 accent-primary" /> Aviso diario de pólizas por vencer</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="resumen_semanal" defaultChecked={config.resumen_semanal} className="h-4 w-4 accent-primary" /> Resumen semanal (lunes)</label>
            </div>
          </div>
          <button type="submit" disabled={pendiente} className={BOTON_PRIMARIO + " mt-6"}>{pendiente ? "Guardando…" : "Guardar configuración"}</button>
        </form>
      </Tarjeta>
      <div className="mt-6" />
      <Tarjeta className="max-w-3xl" titulo="Correo de prueba" subtitulo="Guarde la configuración antes de enviar la prueba.">
        {prueba && <><Errores errores={prueba.errores} />{prueba.ok && <Alerta variante="success" mensaje={prueba.ok} />}</>}
        {esAdmin ? <button type="button" disabled={probando} onClick={() => empezar(async () => setPrueba(await enviarCorreoDePrueba()))} className={BOTON_SECUNDARIO}><Icono nombre="send" className="h-4 w-4" /> {probando ? "Enviando…" : "Enviar correo de prueba"}</button> : <p className="text-sm text-soft">Solo un administrador puede enviar el correo de prueba.</p>}
      </Tarjeta>
    </>
  );
}
