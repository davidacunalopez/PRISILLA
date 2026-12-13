"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alerta, BOTON_PRIMARIO, BOTON_SECUNDARIO, CLASE_CAMPO, Errores, ETIQUETA } from "@/components/ui";
import { confirmarMfa, desactivarMfa, iniciarMfa } from "@/lib/acciones/mfa";

type Paso = "reposo" | "activando" | "desactivando";

/** Verificación en dos pasos opcional: cada persona decide si la usa. */
export function SegundoPaso({ activo, factorId }: { activo: boolean; factorId: string }) {
  const router = useRouter();
  const [paso, setPaso] = useState<Paso>("reposo");
  const [qr, setQr] = useState(""), [clave, setClave] = useState(""), [idNuevo, setIdNuevo] = useState("");
  const [codigo, setCodigo] = useState("");
  const [errores, setErrores] = useState<string[]>([]);
  const [ok, setOk] = useState("");
  const [trabajando, empezar] = useTransition();

  const empezarActivar = () => empezar(async () => {
    setErrores([]); setOk("");
    const r = await iniciarMfa();
    if (r.errores.length || !r.factorId) { setErrores(r.errores); return; }
    setQr(r.qr ?? ""); setClave(r.clave ?? ""); setIdNuevo(r.factorId); setCodigo(""); setPaso("activando");
  });
  const terminar = (accion: () => Promise<{ errores: string[]; ok?: string }>) => empezar(async () => {
    setErrores([]);
    const r = await accion();
    if (r.errores.length) { setErrores(r.errores); return; }
    setOk(r.ok ?? ""); setPaso("reposo"); setCodigo(""); setQr(""); setClave("");
    router.refresh();
  });

  const campoCodigo = (
    <label className="block max-w-xs"><span className={ETIQUETA}>Código de 6 números</span>
      <input value={codigo} onChange={(e) => setCodigo(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="000000" autoFocus className={CLASE_CAMPO + " text-center text-xl tracking-[0.3em]"} /></label>
  );

  return (
    <div className="space-y-4 text-sm">
      <Errores errores={errores} />
      {ok && <Alerta variante="success" mensaje={ok} />}
      <p className="text-soft">Añade una capa extra de seguridad: además de su contraseña, se pide un código de 6 números que cambia cada 30 segundos y que solo usted ve en su teléfono. Es opcional.</p>

      {paso === "reposo" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface2/50 p-4">
          <p className={activo ? "font-medium text-emerald-700 dark:text-emerald-400" : "text-soft"}>{activo ? "Activada: se le pide un código al iniciar sesión." : "No está activada."}</p>
          {activo
            ? <button type="button" onClick={() => { setErrores([]); setOk(""); setCodigo(""); setPaso("desactivando"); }} className={BOTON_SECUNDARIO}>Desactivar</button>
            : <button type="button" onClick={empezarActivar} disabled={trabajando} className={BOTON_PRIMARIO}>{trabajando ? "Preparando…" : "Activar"}</button>}
        </div>
      )}

      {paso === "activando" && (
        <div className="space-y-4 rounded-xl border border-line p-4">
          <ol className="list-decimal space-y-1 pl-5 text-soft">
            <li>Instale una aplicación de autenticación en su teléfono (Google Authenticator, Microsoft Authenticator o Authy).</li>
            <li>Escanee este código QR, o escriba la clave a mano.</li>
            <li>Escriba el código de 6 números que le muestre la aplicación.</li>
          </ol>
          {qr && /* eslint-disable-next-line @next/next/no-img-element */ <img src={qr} alt="Código QR para la aplicación de autenticación" width={176} height={176} className="rounded-lg bg-white p-2" />}
          {clave && <p className="text-soft">¿No puede escanear? Clave: <code className="break-all rounded bg-surface2 px-2 py-1 text-ink">{clave}</code></p>}
          {campoCodigo}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={trabajando} onClick={() => terminar(() => confirmarMfa(idNuevo, codigo))} className={BOTON_PRIMARIO}>{trabajando ? "Verificando…" : "Confirmar y activar"}</button>
            <button type="button" onClick={() => { setPaso("reposo"); setErrores([]); }} className={BOTON_SECUNDARIO}>Cancelar</button>
          </div>
        </div>
      )}

      {paso === "desactivando" && (
        <div className="space-y-4 rounded-xl border border-line p-4">
          <p className="text-soft">Para desactivarla, escriba el código actual de su aplicación.</p>
          {campoCodigo}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={trabajando} onClick={() => terminar(() => desactivarMfa(factorId, codigo))} className={BOTON_PRIMARIO}>{trabajando ? "Verificando…" : "Desactivar"}</button>
            <button type="button" onClick={() => { setPaso("reposo"); setErrores([]); }} className={BOTON_SECUNDARIO}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}
