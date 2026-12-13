"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Alerta, BOTON_PRIMARIO, Errores, cn } from "./ui";
import type { Estado } from "@/lib/acciones/util";
import { useAccionConservando } from "./usar-accion";

type Accion = (previo: Estado, datos: FormData) => Promise<Estado>;

/** Botón de envío que se deshabilita mientras la acción se ejecuta (para formularios armados en el servidor). */
export function BotonEnviar({ children, className, pendiente: texto = "Guardando…" }: { children: ReactNode; className?: string; pendiente?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className={cn(BOTON_PRIMARIO, className)}>{pending ? texto : children}</button>;
}

/** Formulario con Server Action: muestra los errores devueltos. Los hijos pueden ser nodos o una función (solo desde componentes cliente). */
export function Formulario({ accion, children, className, id }: { accion: Accion; children: ReactNode | ((pendiente: boolean) => ReactNode); className?: string; id?: string }) {
  const { estado, ejecutar, pendiente, formulario } = useAccionConservando(accion);
  return (
    <form ref={formulario} action={ejecutar} className={className} id={id}>
      <Errores errores={estado.errores} />
      {estado.ok && <Alerta variante="success" mensaje={estado.ok} />}
      {typeof children === "function" ? children(pendiente) : children}
    </form>
  );
}
