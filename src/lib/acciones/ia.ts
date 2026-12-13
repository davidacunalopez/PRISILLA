"use server";

import { revalidatePath } from "next/cache";
import { IaNoConfigurada, IaServicio } from "@/lib/ia/ajustes";
import { aplicarPropuesta, descartarPropuesta, preguntarGemini, propuestasDelLote, type RespuestaIa, type ResultadoAplicado, type VistaPropuesta } from "@/lib/ia/gemini";
import { exigirPerfil } from "./util";

export interface EstadoIa { error?: string; respuesta?: RespuestaIa; pregunta?: string }

export async function preguntarIa(pregunta: string): Promise<EstadoIa> {
  await exigirPerfil();
  try { return { respuesta: await preguntarGemini(pregunta), pregunta }; }
  catch (e) { if (e instanceof IaServicio || e instanceof IaNoConfigurada) return { error: e.message, pregunta }; throw e; }
}

/** Aplica en orden y se detiene en el primer fallo; lo que no se aplicó sigue pendiente. */
export async function aplicarPropuestas(tokens: string[]): Promise<{ resultados: ResultadoAplicado[]; pendientes: VistaPropuesta[] }> {
  await exigirPerfil();
  const resultados: ResultadoAplicado[] = [];
  let lote = "";
  for (const t of tokens) {
    const r = await aplicarPropuesta(t);
    resultados.push({ ok: r.ok, titulo: r.titulo, mensaje: r.mensaje });
    lote ||= r.lote;
    if (!r.ok) break;
  }
  revalidatePath("/", "layout");
  return { resultados, pendientes: await propuestasDelLote(lote) };
}

export async function descartarIa(token: string): Promise<VistaPropuesta[]> {
  await exigirPerfil();
  return propuestasDelLote(await descartarPropuesta(token));
}
