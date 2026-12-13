import type { Metadata } from "next";
import { Alerta, EncabezadoPagina } from "@/components/ui";
import { ajustesIa } from "@/lib/ia/ajustes";
import { ChatIa } from "./chat-ia";

export const metadata: Metadata = { title: "Pregúntale a la IA" };

const SUGERENCIAS = [
  "¿Cuánto gastamos en gasolina este mes y cómo se compara con el anterior?",
  "¿Cuántos viajes pendientes de enviar hay y de qué empresas?",
  "¿Qué pólizas vencen pronto?",
  "¿Tenemos registrada la ruta de Puerto Moín a Planta Alajuela?",
  "¿Cómo registro una ruta nueva?",
];

export default async function PaginaIa({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const a = ajustesIa();
  return (
    <>
      <EncabezadoPagina titulo="Pregúntale a la IA" subtitulo="Analiza viajes, gasolina, seguros y flota, y ayuda con rutas, estaciones, camiones, choferes y viajes. Nada se guarda sin su confirmación." />
      {!a.habilitada && <Alerta variante="warning" titulo="Gemini no está habilitado" mensaje="Defina GEMINI_API_KEY, GEMINI_MODEL y GEMINI_ENABLED=true en las variables de entorno de Vercel y vuelva a desplegar." />}
      <ChatIa sugerencias={SUGERENCIAS} inicial={q ?? ""} habilitada={a.habilitada} />
    </>
  );
}
