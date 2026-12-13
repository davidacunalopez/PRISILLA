"use client";

import { useActionState, useEffect, useRef } from "react";
import type { Estado } from "@/lib/acciones/util";

type Accion = (previo: Estado, datos: FormData) => Promise<Estado>;

/**
 * Como useActionState, pero si la acción devuelve errores se restituye lo que la persona había escrito
 * (React 19 vacía los campos sin control al terminar la acción). Las contraseñas nunca se restituyen.
 */
export function useAccionConservando(accion: Accion) {
  const enviado = useRef<FormData | null>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const [estado, ejecutar, pendiente] = useActionState(async (previo: Estado, datos: FormData) => { enviado.current = datos; return accion(previo, datos); }, { errores: [] } as Estado);

  useEffect(() => {
    const datos = enviado.current, f = formulario.current;
    if (!datos || !f || !estado.errores.length) return;
    for (const el of Array.from(f.elements)) {
      if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) || !el.name || el.name.startsWith("$")) continue;
      if (el instanceof HTMLInputElement && (el.type === "password" || el.type === "hidden" || el.type === "file")) continue;
      if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) { el.checked = datos.getAll(el.name).map(String).includes(el.value); continue; }
      const v = datos.get(el.name);
      if (typeof v === "string") el.value = v;
    }
  }, [estado]);

  return { estado, ejecutar, pendiente, formulario };
}
