"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Formulario } from "@/components/formulario";
import { BOTON_PRIMARIO, CLASE_CAMPO, ETIQUETA } from "@/components/ui";
import { restablecerClave } from "@/lib/acciones/auth";

export default function PaginaRestablecer() {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    // Supabase deja el permiso temporal en el fragmento (#access_token=...): nunca viaja en la URL al servidor.
    const datos = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    setToken(datos.get("access_token") ?? "");
    if (window.location.hash) history.replaceState(null, "", window.location.pathname);
  }, []);

  return (
    <>
      <h2 className="font-display text-xl font-semibold">Elija su contraseña nueva</h2>
      {token === "" ? (
        <p role="alert" className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700 dark:text-red-400 dark:border-red-900/50 dark:bg-surface2 dark:text-red-400">
          El enlace no es válido o ya venció. <Link href="/olvide" className="underline">Pida uno nuevo</Link>.
        </p>
      ) : (
        <Formulario accion={restablecerClave} className="mt-5 space-y-4">
          {(pendiente) => (
            <>
              <input type="hidden" name="token" value={token ?? ""} />
              <label className="block"><span className={ETIQUETA}>Contraseña nueva</span>
                <input name="nueva" type="password" required minLength={10} autoComplete="new-password" className={CLASE_CAMPO} /></label>
              <label className="block"><span className={ETIQUETA}>Repetir contraseña</span>
                <input name="confirmacion" type="password" required minLength={10} autoComplete="new-password" className={CLASE_CAMPO} /></label>
              <p className="text-xs text-soft">Mínimo 10 caracteres, combinando letras y números.</p>
              <button type="submit" disabled={pendiente || token === null} className={BOTON_PRIMARIO + " w-full py-3"}>{pendiente ? "Guardando…" : "Guardar contraseña"}</button>
            </>
          )}
        </Formulario>
      )}
      <p className="mt-4 text-center text-sm"><Link href="/login" className="font-semibold text-primary hover:underline">Volver a iniciar sesión</Link></p>
    </>
  );
}
