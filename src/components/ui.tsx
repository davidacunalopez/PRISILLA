import Link from "next/link";
import type { ReactNode } from "react";
import { Icono } from "./icono";

export const cn = (...clases: (string | false | null | undefined)[]) => clases.filter(Boolean).join(" ");

export const CLASE_CAMPO =
  "w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink shadow-sm outline-none transition placeholder:text-soft/60 focus:border-primary focus:ring-4 focus:ring-primary/15 disabled:cursor-not-allowed disabled:bg-surface2";
export const CLASE_SELECT = CLASE_CAMPO + " appearance-none pr-9";
export const ETIQUETA = "mb-1.5 block text-xs font-semibold uppercase tracking-wider text-soft";
export const BOTON_PRIMARIO =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-[rgb(var(--c-primary-ink))] shadow-sm shadow-primary/30 transition hover:-translate-y-0.5 disabled:opacity-60";
export const BOTON_SECUNDARIO =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink transition hover:bg-surface2 hover:-translate-y-0.5 disabled:opacity-60";
export const BOTON_ACENTO =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-[rgb(var(--c-accent-ink))] shadow-sm shadow-accent/30 transition hover:-translate-y-0.5 disabled:opacity-60";

export function Tarjeta({ titulo, subtitulo, className, children }: { titulo?: string; subtitulo?: string; className?: string; children: ReactNode }) {
  return (
    <section className={cn("rounded-2xl border border-line bg-surface p-5 card-shadow sm:p-6", className)}>
      {titulo && (
        <div className="mb-4">
          <h3 className="font-display text-xl font-semibold text-ink">{titulo}</h3>
          {subtitulo && <p className="mt-1 text-sm text-soft">{subtitulo}</p>}
        </div>
      )}
      {children}
    </section>
  );
}

const ESTILOS_ALERTA = {
  success: ["check-circle", "border-emerald-500", "bg-emerald-50 text-emerald-900", "text-emerald-600 dark:text-emerald-400"],
  warning: ["alert-triangle", "border-amber-500", "bg-amber-50 text-amber-900", "text-amber-600 dark:text-amber-400"],
  danger: ["x-circle", "border-red-500", "bg-red-50 text-red-900", "text-red-600 dark:text-red-400"],
  info: ["info", "border-primary", "bg-primary/5 text-ink", "text-primary"],
} as const;

export function Alerta({ variante = "info", titulo, mensaje, items, children }: { variante?: keyof typeof ESTILOS_ALERTA; titulo?: string; mensaje?: ReactNode; items?: string[]; children?: ReactNode }) {
  const [icono, borde, fondo, colorIcono] = ESTILOS_ALERTA[variante];
  return (
    <div role={variante === "danger" ? "alert" : "status"} className={cn("mb-5 flex gap-3 rounded-2xl border-l-4 px-4 py-3.5 text-sm shadow-sm dark:bg-surface2 dark:text-ink", borde, fondo)}>
      <span className={cn("mt-0.5 shrink-0", colorIcono)}><Icono nombre={icono} /></span>
      <div className="min-w-0 flex-1">
        {titulo && <p className="font-semibold">{titulo}</p>}
        {mensaje && <p className={titulo ? "mt-0.5" : ""}>{mensaje}</p>}
        {items && items.length > 0 && <ul className={cn("list-disc space-y-0.5 pl-4", (titulo || mensaje ? "mt-1" : ""))}>{items.map((i) => <li key={i}>{i}</li>)}</ul>}
        {children}
      </div>
    </div>
  );
}

export const Errores = ({ errores }: { errores: string[] }) =>
  errores.length ? <Alerta variante="danger" titulo="Revise lo siguiente antes de continuar" items={errores} /> : null;

export function Campo({ nombre, etiqueta, valor, tipo = "text", requerido, ayuda, ...resto }: { nombre: string; etiqueta: string; valor?: string | number | null; tipo?: string; requerido?: boolean; ayuda?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name" | "type" | "defaultValue">) {
  return (
    <label className="block">
      <span className={ETIQUETA}>{etiqueta}{requerido && <span className="text-accent"> *</span>}</span>
      <input name={nombre} type={tipo} defaultValue={valor ?? ""} required={requerido} className={CLASE_CAMPO} {...resto} />
      {ayuda && <span className="mt-1 block text-xs text-soft">{ayuda}</span>}
    </label>
  );
}

export function Selector({ nombre, etiqueta, valor, opciones, requerido, vacio, ayuda, ...resto }: { nombre: string; etiqueta: string; valor?: string | null; opciones: (string | { valor: string; texto: string })[]; requerido?: boolean; vacio?: string; ayuda?: string } & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "name" | "defaultValue">) {
  return (
    <label className="block">
      <span className={ETIQUETA}>{etiqueta}{requerido && <span className="text-accent"> *</span>}</span>
      <div className="relative">
        <select name={nombre} defaultValue={valor ?? ""} required={requerido} className={CLASE_SELECT} {...resto}>
          {vacio !== undefined && <option value="">{vacio}</option>}
          {opciones.map((o) => typeof o === "string" ? <option key={o} value={o}>{o}</option> : <option key={o.valor} value={o.valor}>{o.texto}</option>)}
        </select>
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-soft"><Icono nombre="chevron-down" className="h-4 w-4" /></span>
      </div>
      {ayuda && <span className="mt-1 block text-xs text-soft">{ayuda}</span>}
    </label>
  );
}

export function AreaTexto({ nombre, etiqueta, valor, filas = 3, ayuda }: { nombre: string; etiqueta: string; valor?: string; filas?: number; ayuda?: string }) {
  return (
    <label className="block sm:col-span-2">
      <span className={ETIQUETA}>{etiqueta}</span>
      <textarea name={nombre} rows={filas} defaultValue={valor ?? ""} className={CLASE_CAMPO} />
      {ayuda && <span className="mt-1 block text-xs text-soft">{ayuda}</span>}
    </label>
  );
}

const INSIGNIA = { verde: "badge-verde", amarillo: "badge-amarillo", rojo: "badge-rojo", gris: "badge-gris" } as const;
export function Insignia({ tono = "gris", children, className }: { tono?: keyof typeof INSIGNIA; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium", INSIGNIA[tono], className)}>{children}</span>;
}

export function InsigniaEstado({ estado }: { estado: string }) {
  const tono = estado === "Activo" || estado === "Pendiente" ? "verde" : estado === "Enviado a contadora" ? "amarillo" : "gris";
  return <Insignia tono={tono}>{estado}</Insignia>;
}

export function Vacio({ texto, href, etiqueta, icono = "box" }: { texto: string; href?: string; etiqueta?: string; icono?: string }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-line bg-surface/60 px-6 py-14 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Icono nombre={icono} className="h-7 w-7" /></span>
      <p className="max-w-sm text-sm text-soft">{texto}</p>
      {href && <Link href={href} className={BOTON_PRIMARIO}><Icono nombre="plus" className="h-4 w-4" />{etiqueta}</Link>}
    </div>
  );
}

const TONOS = { neutral: "text-ink", danger: "text-red-600 dark:text-red-400", warning: "text-amber-600 dark:text-amber-400", success: "text-emerald-600 dark:text-emerald-400", primary: "text-primary" } as const;
export function Stat({ etiqueta, valor, pista, tono = "neutral" }: { etiqueta: string; valor: ReactNode; pista?: string; tono?: keyof typeof TONOS }) {
  return (
    <article className="min-w-0 rounded-2xl border border-line bg-surface p-5 card-shadow">
      <p className="truncate text-xs font-semibold uppercase tracking-wider text-soft">{etiqueta}</p>
      <p className={cn("mt-2 break-words font-display text-2xl font-bold leading-tight sm:text-3xl", TONOS[tono])}>{valor}</p>
      {pista && <p className="mt-1 text-sm text-soft">{pista}</p>}
    </article>
  );
}

export function EncabezadoPagina({ titulo, subtitulo, acciones, seccion }: { titulo: string; subtitulo?: string; acciones?: ReactNode; seccion?: string }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4 lg:mb-7 lg:gap-4 lg:pb-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-soft">{seccion ?? titulo}</p>
        <h2 className="font-display text-2xl font-bold text-ink sm:text-3xl lg:text-4xl">{titulo}</h2>
        {subtitulo && <p className="mt-1 text-sm text-soft">{subtitulo}</p>}
      </div>
      {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
    </header>
  );
}

export const Enlace = ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <Link href={href} className={className}>{children}</Link>;
