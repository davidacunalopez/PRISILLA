"use client";

import type { ReactNode } from "react";

/** Botón de envío que pide confirmación antes de continuar (borrar, eliminar…). */
export function BotonConfirmar({ mensaje, children, className = "text-red-600 dark:text-red-400 hover:underline" }: { mensaje: string; children: ReactNode; className?: string }) {
  return <button type="submit" onClick={(e) => { if (!confirm(mensaje)) e.preventDefault(); }} className={className}>{children}</button>;
}
