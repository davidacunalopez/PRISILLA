"use client";

import { useActionState, type ReactNode } from "react";
import { Alerta, Errores } from "./ui";
import type { Estado } from "@/lib/acciones/util";

type Accion = (previo: Estado, datos: FormData) => Promise<Estado>;

/** Formulario con Server Action: muestra los errores devueltos y deshabilita el envío mientras se guarda. */
export function Formulario({ accion, children, className, id }: { accion: Accion; children: (pendiente: boolean) => ReactNode; className?: string; id?: string }) {
  const [estado, ejecutar, pendiente] = useActionState(accion, { errores: [] } as Estado);
  return (
    <form action={ejecutar} className={className} id={id}>
      <Errores errores={estado.errores} />
      {estado.ok && <Alerta variante="success" mensaje={estado.ok} />}
      {children(pendiente)}
    </form>
  );
}
