"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CLASE_CAMPO, cn } from "./ui";
import { Icono } from "./icono";
import { normalizar } from "@/lib/logica/formato";

export interface ItemCombo { value: string; label: string; detail?: string; busqueda?: string }

const MAX_VISIBLES = 60;

/** Selector con búsqueda: se escribe y aparecen las sugerencias (sin importar tildes ni mayúsculas). */
export function Combobox({ items, valor, onChange, placeholder, sinResultados = "Ninguna coincidencia.", disabled, id, className, lupa = true }: {
  items: ItemCombo[]; valor: string; onChange: (item: ItemCombo | null) => void; placeholder?: string; sinResultados?: string;
  disabled?: boolean; id?: string; className?: string; lupa?: boolean;
}) {
  const idLista = useId();
  const elegido = items.find((i) => i.value === valor) ?? null;
  const [texto, setTexto] = useState(elegido?.label ?? "");
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(-1);
  const lista = useRef<HTMLUListElement>(null);

  // Si la selección cambia desde fuera (por ejemplo, al crear una ruta nueva), el texto la sigue.
  useEffect(() => { if (!abierto) setTexto(elegido?.label ?? ""); }, [elegido?.label, abierto]);

  const indices = useMemo(() => items.map((i) => normalizar(i.busqueda ?? `${i.label} ${i.detail ?? ""}`)), [items]);
  const visibles = useMemo(() => {
    const palabras = normalizar(texto).trim().split(/\s+/).filter(Boolean);
    // Con una ruta ya elegida y el texto intacto se muestran todas, para poder cambiarla.
    const filtrar = !(elegido && texto === elegido.label);
    return items.filter((_, n) => !filtrar || palabras.every((p) => indices[n].includes(p)));
  }, [items, indices, texto, elegido]);

  useEffect(() => { lista.current?.querySelector<HTMLElement>(`[data-i="${activo}"]`)?.scrollIntoView({ block: "nearest" }); }, [activo]);

  const elegir = (it: ItemCombo | null) => { onChange(it); setTexto(it?.label ?? ""); setAbierto(false); setActivo(-1); };

  return (
    <div className="relative">
      <input
        id={id} type="text" role="combobox" aria-expanded={abierto} aria-controls={idLista} aria-autocomplete="list" autoComplete="off"
        disabled={disabled} value={texto} placeholder={placeholder}
        className={cn(CLASE_CAMPO, lupa && "pr-9", className)}
        onFocus={(e) => { e.currentTarget.select(); setAbierto(true); }}
        onChange={(e) => { setTexto(e.target.value); if (elegido) onChange(null); setAbierto(true); setActivo(0); }}
        onBlur={() => setTimeout(() => { setAbierto(false); setTexto(elegido?.label ?? ""); }, 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setAbierto(true); setActivo((a) => Math.min(a + 1, Math.min(visibles.length, MAX_VISIBLES) - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActivo((a) => Math.max(a - 1, 0)); }
          else if (e.key === "Enter" && abierto && visibles.length) { e.preventDefault(); elegir(visibles[activo >= 0 ? activo : 0] ?? null); }
          else if (e.key === "Escape") setAbierto(false);
        }}
      />
      {lupa && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-soft"><Icono nombre="search" className="h-4 w-4" /></span>}
      {abierto && !disabled && (
        <ul id={idLista} ref={lista} role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-line bg-surface py-1 shadow-xl">
          {visibles.length === 0 && <li className="px-3.5 py-3 text-sm text-soft">{sinResultados}</li>}
          {visibles.slice(0, MAX_VISIBLES).map((it, n) => (
            <li key={it.value} role="option" aria-selected={it.value === valor} data-i={n}
              onMouseDown={(e) => { e.preventDefault(); elegir(it); }}
              className={cn("flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-sm text-ink", n === activo && "bg-primary/10")}>
              <span className="min-w-0 truncate">{it.label}</span>
              {it.detail && <span className="shrink-0 text-xs font-semibold text-soft">{it.detail}</span>}
            </li>
          ))}
          {visibles.length > MAX_VISIBLES && <li className="px-3.5 py-2 text-xs text-soft">Y {visibles.length - MAX_VISIBLES} más: escriba para acotar.</li>}
        </ul>
      )}
    </div>
  );
}
