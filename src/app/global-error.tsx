"use client";

/** Último recurso: falla del propio diseño base. Debe traer su propio <html>, sin depender de estilos ni componentes. */
export default function ErrorGlobal({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#100f26", color: "#f4f4f8", display: "grid", minHeight: "100vh", placeItems: "center", margin: 0, padding: 24 }}>
        <div role="alert" style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: 24, margin: "0 0 8px" }}>BITACORA no pudo cargar</h1>
          <p style={{ opacity: 0.8, fontSize: 14, margin: "0 0 20px" }}>Es probable que sea algo pasajero. Sus datos no se perdieron.{error.digest ? ` (código ${error.digest})` : ""}</p>
          <button type="button" onClick={reset} style={{ background: "#6366f1", color: "#fff", border: 0, borderRadius: 12, padding: "12px 20px", fontSize: 15, fontWeight: 600, cursor: "pointer" }}>Reintentar</button>
        </div>
      </body>
    </html>
  );
}
