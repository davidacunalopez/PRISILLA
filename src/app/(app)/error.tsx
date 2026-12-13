"use client";

import Link from "next/link";
import { useEffect } from "react";
import { BOTON_PRIMARIO, BOTON_SECUNDARIO } from "@/components/ui";

/** Si una pantalla falla (por ejemplo, la base de datos no responde), el menú sigue ahí y se puede reintentar. */
export default function ErrorDePantalla({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("Error de pantalla:", error.digest ?? "", error.message); }, [error]);
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-line bg-surface p-8 text-center card-shadow" role="alert">
      <h2 className="font-display text-2xl font-bold">Algo no salió bien</h2>
      <p className="mt-2 text-sm text-soft">No pudimos cargar esta pantalla. Puede ser algo pasajero, como una falla de conexión con la base de datos. Sus datos no se perdieron.</p>
      {error.digest && <p className="mt-3 text-xs text-soft">Código para soporte: <code>{error.digest}</code></p>}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={reset} className={BOTON_PRIMARIO}>Reintentar</button>
        <Link href="/" className={BOTON_SECUNDARIO}>Ir al tablero</Link>
      </div>
    </div>
  );
}
