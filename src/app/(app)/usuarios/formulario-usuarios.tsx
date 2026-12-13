"use client";

import { useActionState } from "react";
import { BOTON_PRIMARIO, CLASE_CAMPO, CLASE_SELECT, ETIQUETA, Errores, Tarjeta } from "@/components/ui";
import { actualizarPerfil, crearPerfil } from "@/lib/acciones/usuarios";
import type { Perfil } from "@/lib/db/tipos";
import type { Estado } from "@/lib/acciones/util";

function Fila({ p, yo }: { p: Perfil; yo: string }) {
  const [estado, ejecutar, pendiente] = useActionState(actualizarPerfil as (a: Estado, f: FormData) => Promise<Estado>, { errores: [] });
  return (
    <>
      <tr className="border-t border-line align-middle">
        <td className="px-4 py-3 font-medium">{p.correo}{p.correo === yo && <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">usted</span>}</td>
        <td colSpan={4} className="p-0">
          <form action={ejecutar} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-3 px-4 py-3">
            <input type="hidden" name="correo" value={p.correo} />
            <input name="nombre" defaultValue={p.nombre} maxLength={80} required className={CLASE_CAMPO + " min-w-[9rem]"} />
            <select name="rol" defaultValue={p.rol} className={CLASE_SELECT + " w-auto"}><option value="admin">Administrador</option><option value="operadora">Operadora</option></select>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="activo" defaultChecked={p.activo} className="h-4 w-4 accent-primary" /> Activo</label>
            <button disabled={pendiente} className="rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink transition hover:bg-surface2">Guardar</button>
          </form>
        </td>
      </tr>
      {estado.errores.length > 0 && <tr><td colSpan={5} className="px-4 pb-3"><Errores errores={estado.errores} /></td></tr>}
    </>
  );
}

export function FormularioUsuarios({ perfiles, yo }: { perfiles: Perfil[]; yo: string }) {
  const [estado, ejecutar, pendiente] = useActionState(crearPerfil as (a: Estado, f: FormData) => Promise<Estado>, { errores: [] });
  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-surface2"><tr className="text-xs uppercase tracking-wider text-soft"><th className="px-4 py-3">Correo</th><th className="px-4 py-3" colSpan={4}>Nombre · rol · estado</th></tr></thead>
          <tbody>{perfiles.map((p) => <Fila key={p.correo} p={p} yo={yo} />)}</tbody>
        </table>
      </div>
      <div className="mt-8" />
      <Tarjeta titulo="Dar acceso a una persona nueva" subtitulo="Son dos pasos: la cuenta se crea en Supabase y el perfil aquí." className="border-0 bg-transparent p-0 shadow-none">
        <ol className="mb-5 list-decimal space-y-1 pl-5 text-sm text-soft">
          <li>En Supabase: <strong>Authentication → Users → Add user</strong>, con su correo y una contraseña (marque «Auto Confirm User»).</li>
          <li>Aquí abajo: escriba <strong>el mismo correo</strong>, su nombre y el rol.</li>
        </ol>
        <form action={ejecutar} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-12">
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
