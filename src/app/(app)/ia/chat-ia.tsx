"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Alerta, BOTON_PRIMARIO, BOTON_SECUNDARIO, CLASE_CAMPO, Tarjeta, cn } from "@/components/ui";
import { Icono } from "@/components/icono";
import { aplicarPropuestas, descartarIa, preguntarIa } from "@/lib/acciones/ia";
import type { ResultadoAplicado, VistaPropuesta } from "@/lib/ia/gemini";

/** Formato mínimo y seguro: **negrita** y listas con guion (sin HTML del modelo). */
function Formateado({ texto }: { texto: string }) {
  const negrita = (t: string): ReactNode[] => t.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p));
  const bloques: ReactNode[] = []; let lista: string[] = [];
  const cerrar = () => { if (lista.length) { bloques.push(<ul key={bloques.length} className="list-disc space-y-1 pl-5">{lista.map((l, i) => <li key={i}>{negrita(l)}</li>)}</ul>); lista = []; } };
  texto.split("\n").forEach((l) => { const m = /^\s*[-*•]\s+(.*)$/.exec(l); if (m) lista.push(m[1]); else { cerrar(); if (l.trim()) bloques.push(<p key={bloques.length}>{negrita(l)}</p>); } });
  cerrar();
  return <div className="space-y-2 text-sm leading-6">{bloques}</div>;
}

export function ChatIa({ sugerencias, inicial, habilitada }: { sugerencias: string[]; inicial: string; habilitada: boolean }) {
  const [pregunta, setPregunta] = useState(inicial);
  const [respuesta, setRespuesta] = useState<{ pregunta: string; texto: string } | null>(null);
  const [propuestas, setPropuestas] = useState<VistaPropuesta[]>([]);
  const [resultados, setResultados] = useState<ResultadoAplicado[]>([]);
  const [error, setError] = useState("");
  const [pendiente, empezar] = useTransition();

  const preguntar = () => empezar(async () => {
    setError(""); setResultados([]);
    const r = await preguntarIa(pregunta);
    if (r.error) { setError(r.error); return; }
    setRespuesta({ pregunta: r.pregunta ?? pregunta, texto: r.respuesta!.texto });
    setPropuestas(r.respuesta!.propuestas);
  });
  const aplicar = (tokens: string[]) => empezar(async () => { const r = await aplicarPropuestas(tokens); setResultados(r.resultados); setPropuestas(r.pendientes); });
  const descartar = (token: string) => empezar(async () => setPropuestas(await descartarIa(token)));
  const validas = propuestas.filter((p) => p.token);

  return (
    <div className="max-w-3xl">
      <Tarjeta>
        <label className="block"><span className="sr-only">Su pregunta</span>
          <textarea value={pregunta} onChange={(e) => setPregunta(e.target.value)} rows={3} maxLength={1000} placeholder="Escriba su pregunta o pida un cambio…" className={CLASE_CAMPO} /></label>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" disabled={pendiente || !pregunta.trim() || !habilitada} onClick={preguntar} className={BOTON_PRIMARIO}><Icono nombre="sparkle" className="h-4 w-4" /> {pendiente ? "Pensando…" : "Preguntar"}</button>
          <span className="text-xs text-soft">{pregunta.length}/1000</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">{sugerencias.map((s) => <button key={s} type="button" onClick={() => setPregunta(s)} className="rounded-full border border-line px-3 py-1.5 text-left text-xs text-ink transition hover:bg-surface2">{s}</button>)}</div>
        <p className="mt-4 text-xs leading-5 text-soft">La consulta se procesa por Internet con Gemini. BITACORA envía resúmenes operativos (sin datos personales ni documentos de viaje).</p>
      </Tarjeta>

      {error && <div className="mt-5"><Alerta variante="danger" mensaje={error} /></div>}
      {respuesta && (
        <div className="mt-5"><Tarjeta titulo="Respuesta" subtitulo={respuesta.pregunta}><Formateado texto={respuesta.texto} /></Tarjeta></div>
      )}
      {propuestas.length > 0 && (
        <div className="mt-5"><Tarjeta titulo="Cambios propuestos" subtitulo="Revise cada uno: solo se guarda lo que usted confirme.">
          <ul className="space-y-3">
            {propuestas.map((p, i) => (
              <li key={p.token || i} className={cn("rounded-xl border p-4", p.error ? "border-red-300 bg-red-50 dark:border-red-900/50 dark:bg-surface2" : p.destructiva ? "border-amber-300 bg-amber-50 dark:border-amber-900/40 dark:bg-surface2" : "border-line bg-surface2/50")}>
                <p className="font-semibold">{p.titulo}</p>
                {p.detalles.map((d) => <p key={d} className="mt-0.5 text-sm text-soft">{d}</p>)}
                {p.error && <p className="mt-1 text-sm font-medium text-red-700 dark:text-red-400">{p.error}</p>}
                {p.token && <div className="mt-3 flex gap-2"><button type="button" disabled={pendiente} onClick={() => aplicar([p.token])} className={BOTON_PRIMARIO + " px-4 py-2"}>{p.destructiva ? "Confirmar y eliminar" : "Confirmar"}</button><button type="button" disabled={pendiente} onClick={() => descartar(p.token)} className={BOTON_SECUNDARIO}>Descartar</button></div>}
              </li>
            ))}
          </ul>
          {validas.length > 1 && <button type="button" disabled={pendiente} onClick={() => aplicar(validas.map((p) => p.token))} className={BOTON_PRIMARIO + " mt-4"}>Confirmar todos en orden ({validas.length})</button>}
        </Tarjeta></div>
      )}
      {resultados.map((r, i) => <div key={i} className="mt-4"><Alerta variante={r.ok ? "success" : "danger"} titulo={r.titulo || undefined} mensaje={r.mensaje} /></div>)}
    </div>
  );
}
