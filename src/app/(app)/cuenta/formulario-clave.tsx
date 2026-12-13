"use client";

import { Formulario } from "@/components/formulario";
import { BOTON_PRIMARIO, CLASE_CAMPO, ETIQUETA } from "@/components/ui";
import { cambiarClave } from "@/lib/acciones/auth";

export function FormularioClave() {
  return (
    <Formulario accion={cambiarClave} className="space-y-4">
      {(pendiente) => (
        <>
          <label className="block"><span className={ETIQUETA}>Contraseña actual</span><input name="actual" type="password" required autoComplete="current-password" className={CLASE_CAMPO} /></label>
          <label className="block"><span className={ETIQUETA}>Contraseña nueva</span><input name="nueva" type="password" required minLength={10} autoComplete="new-password" className={CLASE_CAMPO} /></label>
          <label className="block"><span className={ETIQUETA}>Repetir contraseña nueva</span><input name="confirmacion" type="password" required minLength={10} autoComplete="new-password" className={CLASE_CAMPO} /></label>
          <p className="text-xs text-soft">Mínimo 10 caracteres, combinando letras y números. Debe ser distinta de la actual.</p>
          <button type="submit" disabled={pendiente} className={BOTON_PRIMARIO}>{pendiente ? "Cambiando…" : "Cambiar contraseña"}</button>
        </>
      )}
    </Formulario>
  );
}
