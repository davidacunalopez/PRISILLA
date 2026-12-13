import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { destinoSeguro } from "@/lib/logica/clave";
import { pendienteDeSegundoPaso } from "@/lib/db/repo";
import { FormularioVerificar } from "./formulario-verificar";

export const metadata: Metadata = { title: "Verificación en dos pasos" };

export default async function PaginaVerificar({ searchParams }: { searchParams: Promise<{ siguiente?: string }> }) {
  const { siguiente } = await searchParams;
  if (!(await pendienteDeSegundoPaso())) redirect(destinoSeguro(siguiente));
  return (
    <>
      <h2 className="font-display text-xl font-semibold">Verificación en dos pasos</h2>
      <p className="mt-1 text-sm text-soft">Abra su aplicación de autenticación (Google Authenticator, Microsoft Authenticator, Authy…) y escriba el código de 6 números de BITACORA.</p>
      <FormularioVerificar siguiente={destinoSeguro(siguiente)} />
    </>
  );
}
