import Link from "next/link";
import { BOTON_PRIMARIO } from "@/components/ui";

export default function NoEncontrada() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-soft">Error 404</p>
      <h1 className="font-display text-3xl font-bold">No encontramos esa página</h1>
      <p className="text-sm text-soft">Puede que el enlace esté mal escrito o que el registro ya no exista.</p>
      <Link href="/" className={BOTON_PRIMARIO}>Ir al tablero</Link>
    </main>
  );
}
