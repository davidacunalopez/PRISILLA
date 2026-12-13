import type { Metadata } from "next";
import Link from "next/link";
import { Alerta, BOTON_SECUNDARIO, EncabezadoPagina, Insignia, Tarjeta } from "@/components/ui";
import { Icono } from "@/components/icono";
import { leerConfig } from "@/lib/db/repo";
import { FormularioConfiguracion } from "./formulario-configuracion";

export const metadata: Metadata = { title: "Configuración" };

export default async function PaginaConfiguracion({ searchParams }: { searchParams: Promise<{ guardado?: string }> }) {
  const { guardado } = await searchParams;
  const config = await leerConfig();
  const gemini = !!process.env.GEMINI_API_KEY && /^(1|true|yes|si|sí)$/i.test(process.env.GEMINI_ENABLED ?? "");
  return (
    <>
      <EncabezadoPagina titulo="Configuración general" subtitulo="Identidad de la aplicación, umbrales de alerta y catálogos. Los avisos se eligen en Mi cuenta." />
      {guardado && <Alerta variante="success" mensaje="Configuración guardada correctamente." />}
      <FormularioConfiguracion config={config} />
      <div className="mt-6" />
      <Tarjeta className="max-w-3xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div><h3 className="font-display text-lg font-semibold">Códigos de rutas</h3><p className="mt-1 text-sm text-soft">Las rutas, sus códigos y tarifas tienen su propio menú. {config.rutas_configuradas.length} {config.rutas_configuradas.length === 1 ? "ruta registrada" : "rutas registradas"}.</p></div>
          <Link href="/rutas" className={BOTON_SECUNDARIO}><Icono nombre="map" className="h-4 w-4" /> Ir a Rutas</Link>
        </div>
      </Tarjeta>
      <div className="mt-6" />
      <Tarjeta className="max-w-3xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h3 className="font-display text-lg font-semibold">Gemini · Pregúntale a la IA</h3><p className="mt-1 text-sm text-soft">La clave y el modelo se definen en las <strong>variables de entorno de Vercel</strong> (<code>GEMINI_API_KEY</code>, <code>GEMINI_MODEL</code>, <code>GEMINI_ENABLED</code>), no desde esta pantalla.</p></div>
          <Insignia tono={gemini ? "verde" : "amarillo"} className="px-3 py-1">{gemini ? `Habilitada · ${process.env.GEMINI_MODEL || "gemini-3.6-flash"}` : "Sin habilitar"}</Insignia>
        </div>
      </Tarjeta>
    </>
  );
}
