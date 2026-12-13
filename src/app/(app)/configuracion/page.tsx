import type { Metadata } from "next";
import Link from "next/link";
import { Alerta, BOTON_SECUNDARIO, EncabezadoPagina, Insignia, Tarjeta } from "@/components/ui";
import { Icono } from "@/components/icono";
import { leerConfig, perfilActual } from "@/lib/db/repo";
import { estadoCorreo } from "@/lib/servicios/notificaciones";
import { pushListo } from "@/lib/servicios/push";
import { FormularioConfiguracion } from "./formulario-configuracion";

export const metadata: Metadata = { title: "Configuración" };

export default async function PaginaConfiguracion({ searchParams }: { searchParams: Promise<{ guardado?: string }> }) {
  const { guardado } = await searchParams;
  const [config, perfil] = await Promise.all([leerConfig(), perfilActual()]);
  const correo = estadoCorreo(config);
  const gemini = !!process.env.GEMINI_API_KEY && /^(1|true|yes|si|sí)$/i.test(process.env.GEMINI_ENABLED ?? "");
  return (
    <>
      <EncabezadoPagina titulo="Configuración general" subtitulo="Identidad de la aplicación, alertas, catálogos y avisos por correo." />
      {guardado && <Alerta variante="success" mensaje="Configuración guardada correctamente." />}
      <FormularioConfiguracion config={config} estadoCorreo={{ smtpListo: correo.smtpListo, remitente: correo.remitente, cronListo: correo.cronListo, pushListo: pushListo() }} esAdmin={perfil?.rol === "admin"} />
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
