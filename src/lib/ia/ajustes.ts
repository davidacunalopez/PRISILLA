export function ajustesIa() {
  const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  return { apiKey, modelo: (process.env.GEMINI_MODEL || "gemini-3.6-flash").trim(), habilitada: /^(1|true|yes|si|sí)$/i.test((process.env.GEMINI_ENABLED ?? "").trim()) && !!apiKey };
}
export class IaNoConfigurada extends Error {}
export class IaServicio extends Error {}
