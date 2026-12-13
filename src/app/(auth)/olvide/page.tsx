"use client";

import Link from "next/link";
import { Formulario } from "@/components/formulario";
import { BOTON_PRIMARIO, CLASE_CAMPO, ETIQUETA } from "@/components/ui";
import { pedirRecuperacion } from "@/lib/acciones/auth";

export default function PaginaOlvide() {
  return (
    <>
      <h2 className="font-display text-xl font-semibold">Recuperar contraseña</h2>
      <p className="mt-1 text-sm text-soft">Escriba su correo y le enviaremos un enlace para elegir una contraseña nueva.</p>
      <Formulario accion={pedirRecuperacion} className="mt-5 space-y-4">
        {(pendiente) => (
          <>
            <label className="block"><span className={ETIQUETA}>Correo</span>
              <input name="correo" type="email" required autoComplete="username" autoCapitalize="none" inputMode="email" autoFocus className={CLASE_CAMPO} /></label>
            <button type="submit" disabled={pendiente} className={BOTON_PRIMARIO + " w-full py-3"}>{pendiente ? "Enviando…" : "Enviar enlace"}</button>
          </>
        )}
      </Formulario>
      <p className="mt-4 text-center text-sm"><Link href="/login" className="font-semibold text-primary hover:underline">Volver a iniciar sesión</Link></p>
    </>
  );
}
