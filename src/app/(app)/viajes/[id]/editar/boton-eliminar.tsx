"use client";

import { Icono } from "@/components/icono";

export function BotonEliminar({ mensaje = "¿Eliminar este viaje?" }: { mensaje?: string }) {
  return (
    <button type="submit" onClick={(e) => { if (!confirm(mensaje)) e.preventDefault(); }} className="inline-flex items-center gap-1.5 text-sm text-red-600 hover:underline">
      <Icono nombre="trash" className="h-3.5 w-3.5" /> Eliminar
    </button>
  );
}
