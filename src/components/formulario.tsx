"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Alerta, BOTON_PRIMARIO, Errores, cn } from "./ui";
import type { Estado } from "@/lib/acciones/util";

type Accion = (previo: Estado, datos: FormData) => Promise<Estado>;

/** Botón de envío que se deshabilita mientras la acción se ejecuta (para formularios armados en el servidor). */
export function BotonEnviar({ children, className, pendiente: texto = "Guardando…" }: { children: ReactNode; className?: string; pendiente?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className={cn(BOTON_PRIMARIO, className)}>{pending ? texto : children}</button>;
}

/** Formulario con Server Action: muestra los errores devueltos. Los hijos pueden ser nodos o una función (solo desde componentes cliente). */
export function Formulario({ accion, children, className, id }: { accion: Accion; children: ReactNode | ((pendiente: boolean) => ReactNode); className?: string; id?: string }) {
  const enviado = useRef<FormData | null>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const [estado, ejecutar, pendiente] = useActionState(async (previo: Estado, datos: FormData) => { enviado.current = datos; return accion(previo, datos); }, { errores: [] } as Estado);

  // React 19 vacía los campos sin control al terminar la acción. Si hubo errores se devuelve lo escrito
  // (salvo contraseñas) para que nadie tenga que volver a teclear el formulario completo.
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

  return (
    <form ref={formulario} action={ejecutar} className={className} id={id}>
      <Errores errores={estado.errores} />
      {estado.ok && <Alerta variante="success" mensaje={estado.ok} />}
      {typeof children === "function" ? children(pendiente) : children}
    </form>
  );
}
