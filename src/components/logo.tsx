import { cn } from "./ui";

/** Insignia apaisada con el camión sobre fondo blanco (se ve igual en tema claro y oscuro). El tamaño se da con clases. */
export function Logo({ className, alt = "" }: { className?: string; alt?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center overflow-hidden bg-white p-1", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-camion.png" alt={alt} className="h-full w-full object-contain" />
    </span>
  );
}
