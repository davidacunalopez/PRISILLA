"use client";

import Link from "next/link";
import { Formulario } from "@/components/formulario";
import { BOTON_PRIMARIO, CLASE_CAMPO, ETIQUETA } from "@/components/ui";
import { iniciarSesion } from "@/lib/acciones/auth";

export function FormularioLogin({ siguiente }: { siguiente: string }) {
  return (
    <>
      <Formulario accion={iniciarSesion} className="mt-5 space-y-4">
        {(pendiente) => (
          <>
            <input type="hidden" name="siguiente" value={siguiente} />
            <label className="block"><span className={ETIQUETA}>Correo</span>
              <input name="correo" type="email" required autoComplete="username" autoCapitalize="none" inputMode="email" autoFocus className={CLASE_CAMPO} /></label>
            <label className="block"><span className={ETIQUETA}>Contraseña</span>
              <input name="clave" type="password" required autoComplete="current-password" className={CLASE_CAMPO} /></label>
            <button type="submit" disabled={pendiente} className={BOTON_PRIMARIO + " w-full py-3"}>{pendiente ? "Entrando…" : "Entrar"}</button>
          </>
        )}
      </Formulario>
      <p className="mt-4 text-center text-sm"><Link href="/olvide" className="font-semibold text-primary hover:underline">¿Olvidó su contraseña?</Link></p>
    </>
  );
}
