import { GoogleGenAI } from "@google/genai";
import { ajustesIa } from "./ajustes";

const cifras = (t: string) => {
  const m = new Map<string, number>();
  for (const x of t.match(/\d+(?:[ .]\d+)*(?:,\d+)?/g) ?? []) m.set(x, (m.get(x) ?? 0) + 1);
  return JSON.stringify([...m.entries()].sort());
};

/** Mejora únicamente la redacción del mensaje; rechaza cualquier respuesta que altere una cifra. */
export async function redactarMensajeConIa(borrador: string): Promise<{ mensaje: string; error?: string }> {
  const a = ajustesIa();
  if (!a.habilitada) return { mensaje: borrador, error: "Configure y habilite Gemini antes de generar el mensaje con IA." };
  try {
    const ai = new GoogleGenAI({ apiKey: a.apiKey });
    const r = await ai.models.generateContent({
      model: a.modelo, contents: borrador,
      config: {
        systemInstruction: "Edita el borrador de facturación en español para que sea claro y profesional. Conserva exactamente empresas, códigos, cantidades, estaciones, precios, monedas y agrupaciones. No añadas explicaciones, saludos, cálculos ni datos nuevos. Devuelve solamente el mensaje final en texto plano.",
        temperature: 0, maxOutputTokens: 1200,
      },
    });
    const texto = (r.text ?? "").trim();
    if (!texto || cifras(texto) !== cifras(borrador)) return { mensaje: borrador, error: "La IA propuso un mensaje que alteraba cifras; BITACORA lo rechazó para proteger el informe." };
    return { mensaje: texto };
  } catch {
    return { mensaje: borrador, error: "No fue posible generar el mensaje con Gemini. Revise la conexión y la cuota disponible." };
  }
}
