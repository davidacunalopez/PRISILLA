import type { Metadata } from "next";
import { Alerta } from "@/components/ui";
import { destinoSeguro } from "@/lib/logica/clave";
import { FormularioLogin } from "./formulario-login";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default async function PaginaLogin({ searchParams }: { searchParams: Promise<{ siguiente?: string; ok?: string }> }) {
  const { siguiente, ok } = await searchParams;
  return (
    <>
      <h2 className="font-display text-xl font-semibold">Iniciar sesión</h2>
      <p className="mt-1 text-sm text-soft">Use la cuenta con la que fue invitada o invitado.</p>
      {ok === "clave" && <div className="mt-4"><Alerta variante="success" mensaje="Contraseña cambiada. Ya puede entrar con la nueva." /></div>}
      <FormularioLogin siguiente={destinoSeguro(siguiente)} />
    </>
  );
}
