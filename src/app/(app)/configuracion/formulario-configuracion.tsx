"use client";

import { useAccionConservando } from "@/components/usar-accion";
import { BOTON_PRIMARIO, CLASE_CAMPO, ETIQUETA, Errores, Tarjeta } from "@/components/ui";
import { guardarConfiguracion } from "@/lib/acciones/configuracion";
import type { Config } from "@/lib/db/tipos";
import type { Estado } from "@/lib/acciones/util";

interface Props { config: Config }

export function FormularioConfiguracion({ config }: Props) {
  const { estado, ejecutar, pendiente, formulario } = useAccionConservando(guardarConfiguracion as (p: Estado, f: FormData) => Promise<Estado>);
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
          <button type="submit" disabled={pendiente} className={BOTON_PRIMARIO + " mt-6"}>{pendiente ? "Guardando…" : "Guardar configuración"}</button>
        </form>
      </Tarjeta>
    </>
  );
}
