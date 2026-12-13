"use client";

import { useActionState, useState, useTransition } from "react";
import { useAccionConservando } from "@/components/usar-accion";
import { TablaDatos, type ColumnaTabla } from "@/components/tabla-datos";
import { BOTON_PRIMARIO, CLASE_CAMPO, CLASE_SELECT, ETIQUETA, Errores, Tarjeta } from "@/components/ui";
import { actualizarPerfil, crearPerfil } from "@/lib/acciones/usuarios";
import { quitarMfaDe } from "@/lib/acciones/mfa";
import type { Perfil } from "@/lib/db/tipos";
import type { Estado } from "@/lib/acciones/util";

/** Formulario de una fila: sus campos viven en otras celdas y se enlazan con el atributo form. */
function GuardarPerfil({ correo, formId }: { correo: string; formId: string }) {
  const [estado, ejecutar, pendiente] = useActionState(actualizarPerfil as (a: Estado, f: FormData) => Promise<Estado>, { errores: [] });
  const [mensaje, setMensaje] = useState("");
  const [quitando, quitar] = useTransition();
  return (
    <form id={formId} action={ejecutar} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="correo" value={correo} />
      <button disabled={pendiente} className="rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink transition hover:bg-surface2">{pendiente ? "Guardando…" : "Guardar"}</button>
      <button type="button" disabled={quitando} onClick={() => { if (confirm(`¿Quitar la verificación en dos pasos de ${correo}? Úselo solo si perdió su teléfono; podrá volver a activarla.`)) quitar(async () => { const r = await quitarMfaDe(correo); setMensaje(r.errores[0] ?? r.ok ?? ""); }); }} className="text-xs text-soft hover:underline">Quitar 2FA</button>
      {mensaje && <span role="status" className="max-w-[16rem] whitespace-normal text-xs text-soft">{mensaje}</span>}
      {estado.errores.map((e) => <span key={e} role="alert" className="max-w-[16rem] whitespace-normal text-xs font-medium text-red-600 dark:text-red-400">{e}</span>)}
    </form>
  );
}

const COLUMNAS: ColumnaTabla[] = [
  { clave: "correo", titulo: "Correo", fija: true }, { clave: "nombre", titulo: "Nombre" }, { clave: "rol", titulo: "Rol" }, { clave: "activo", titulo: "Estado" },
];

export function FormularioUsuarios({ perfiles, yo }: { perfiles: Perfil[]; yo: string }) {
  const { estado, ejecutar, pendiente, formulario } = useAccionConservando(crearPerfil as (a: Estado, f: FormData) => Promise<Estado>);
  return (
    <>
      <TablaDatos id="usuarios" etiqueta="perfiles" columnas={COLUMNAS} nombreAcciones="Guardar" filas={perfiles.map((p) => {
        const f = `perfil-${p.correo}`;
        return {
          id: p.correo,
          valores: { correo: p.correo, nombre: p.nombre, rol: p.rol === "admin" ? "Administrador" : "Operadora", activo: p.activo ? "Activo" : "Inactivo" },
          apagada: !p.activo,
          celdas: {
            correo: <span className="font-medium">{p.correo}{p.correo === yo && <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">usted</span>}</span>,
            nombre: <input form={f} name="nombre" defaultValue={p.nombre} maxLength={80} required aria-label={`Nombre de ${p.correo}`} className={CLASE_CAMPO + " min-w-[9rem]"} />,
            rol: <select form={f} name="rol" defaultValue={p.rol} aria-label={`Rol de ${p.correo}`} className={CLASE_SELECT + " w-auto"}><option value="admin">Administrador</option><option value="operadora">Operadora</option></select>,
            activo: <label className="flex items-center gap-2 text-sm"><input form={f} type="checkbox" name="activo" defaultChecked={p.activo} className="h-4 w-4 accent-primary" /> Activo</label>,
          },
          acciones: <GuardarPerfil correo={p.correo} formId={f} />,
        };
      })} />
      <div className="mt-8" />
      <Tarjeta titulo="Dar acceso a una persona nueva" subtitulo="Son dos pasos: la cuenta se crea en Supabase y el perfil aquí." className="border-0 bg-transparent p-0 shadow-none">
        <ol className="mb-5 list-decimal space-y-1 pl-5 text-sm text-soft">
          <li>En Supabase: <strong>Authentication → Users → Add user</strong>, con su correo y una contraseña (marque «Auto Confirm User»).</li>
          <li>Aquí abajo: escriba <strong>el mismo correo</strong>, su nombre y el rol.</li>
        </ol>
        <form ref={formulario} action={ejecutar} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-12">
          <div className="sm:col-span-2 xl:col-span-12"><Errores errores={estado.errores} /></div>
          <label className="block xl:col-span-4"><span className={ETIQUETA}>Correo *</span><input name="correo" type="email" required className={CLASE_CAMPO} /></label>
          <label className="block xl:col-span-4"><span className={ETIQUETA}>Nombre *</span><input name="nombre" maxLength={80} required className={CLASE_CAMPO} /></label>
          <label className="block xl:col-span-2"><span className={ETIQUETA}>Rol</span><select name="rol" defaultValue="operadora" className={CLASE_SELECT}><option value="operadora">Operadora</option><option value="admin">Administrador</option></select></label>
          <div className="flex items-end xl:col-span-2"><button disabled={pendiente} className={BOTON_PRIMARIO + " w-full"}>Crear perfil</button></div>
        </form>
      </Tarjeta>
    </>
  );
}
