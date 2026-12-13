"use client";

import { Formulario } from "@/components/formulario";
import { BOTON_PRIMARIO, BOTON_SECUNDARIO, CLASE_CAMPO, ETIQUETA } from "@/components/ui";
import { cancelarSegundoPaso, verificarSegundoPaso } from "@/lib/acciones/mfa";

export function FormularioVerificar({ siguiente }: { siguiente: string }) {
  return (
    <>
      <Formulario accion={verificarSegundoPaso} className="mt-5 space-y-4">
        {(pendiente) => (
          <>
            <input type="hidden" name="siguiente" value={siguiente} />
            <label className="block"><span className={ETIQUETA}>Código de 6 números</span>
              <input name="codigo" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus placeholder="000000" className={CLASE_CAMPO + " text-center text-2xl tracking-[0.4em]"} /></label>
            <button type="submit" disabled={pendiente} className={BOTON_PRIMARIO + " w-full py-3"}>{pendiente ? "Verificando…" : "Verificar"}</button>
          </>
        )}
      </Formulario>
      <form action={cancelarSegundoPaso} className="mt-3"><button className={BOTON_SECUNDARIO + " w-full"}>Cancelar y salir</button></form>
      <p className="mt-4 text-xs text-soft">¿Perdió su teléfono? Pídale a un administrador que le quite la verificación en dos pasos.</p>
    </>
  );
}
