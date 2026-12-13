"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icono } from "./icono";
import { cn } from "./ui";
import { salir } from "@/lib/acciones/auth";

interface Item { href: string; etiqueta: string; icono: string; prioridad?: boolean }

const ITEMS: Item[] = [
  { href: "/", etiqueta: "Tablero", icono: "home", prioridad: true },
  { href: "/viajes", etiqueta: "Viajes", icono: "route", prioridad: true },
  { href: "/rutas", etiqueta: "Rutas", icono: "map", prioridad: true },
  { href: "/gasolina", etiqueta: "Gasolina", icono: "fuel", prioridad: true },
  { href: "/camiones", etiqueta: "Camiones", icono: "truck" },
  { href: "/seguros", etiqueta: "Seguros", icono: "shield" },
  { href: "/estaciones", etiqueta: "Estaciones", icono: "building" },
  { href: "/choferes", etiqueta: "Choferes", icono: "users" },
  { href: "/ia", etiqueta: "Pregúntale a la IA", icono: "chat" },
  { href: "/configuracion", etiqueta: "Configuración", icono: "cog" },
];

function BotonTema({ className }: { className?: string }) {
  return (
    <button type="button" aria-label="Cambiar tema" title="Cambiar tema" className={className}
      onClick={() => { const oscuro = document.documentElement.classList.toggle("dark"); try { localStorage.setItem("bitacora-theme", oscuro ? "dark" : "light"); } catch { /* sin almacenamiento */ } }}>
      <span className="theme-icon-sun"><Icono nombre="sun" className="h-4 w-4" /></span>
      <span className="theme-icon-moon"><Icono nombre="moon" className="h-4 w-4" /></span>
    </button>
  );
}

export function Navegacion({ nombreApp, nombreEmpresa, perfil, hijos }: { nombreApp: string; nombreEmpresa: string; perfil: { nombre: string; rol: string }; hijos: React.ReactNode }) {
  const ruta = usePathname();
  const [abierto, setAbierto] = useState(false);
  useEffect(() => { setAbierto(false); }, [ruta]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, []);
  useEffect(() => { document.body.classList.toggle("overflow-hidden", abierto); }, [abierto]);

  const items = perfil.rol === "admin" ? [...ITEMS, { href: "/usuarios", etiqueta: "Usuarios", icono: "users" }] : ITEMS;
  const activo = (href: string) => (href === "/" ? ruta === "/" : ruta === href || ruta.startsWith(href + "/"));

  return (
    <>
      <header className="barra-movil sticky top-0 z-40 flex items-center justify-between gap-3 bg-gradient-to-r from-[#181a35] to-[#100f26] px-3 py-2 text-white lg:hidden">
        <button type="button" onClick={() => setAbierto(true)} aria-label="Abrir el menú" aria-expanded={abierto} className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 active:bg-white/20">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-6 w-6" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
        <Link href="/" className="flex min-w-0 items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" className="h-9 w-9 shrink-0 rounded-xl" />
          <span className="truncate font-display text-base font-bold">{nombreApp}</span>
        </Link>
        <BotonTema className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 active:bg-white/20" />
      </header>
      {abierto && <div onClick={() => setAbierto(false)} className="fixed inset-0 z-40 bg-black/60 lg:hidden" />}
      <div className="flex min-h-screen">
        <aside id="menu" className={cn("sidebar-scroll fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-gradient-to-b from-[#181a35] to-[#100f26] text-white transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-64 lg:max-w-none lg:shrink-0 lg:translate-x-0", abierto ? "translate-x-0" : "-translate-x-full")}>
          <div className="px-6 pb-5 pt-7">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.svg" alt={nombreApp} className="h-12 w-12 shrink-0 rounded-xl shadow-md shadow-black/30" />
              <div className="min-w-0">
                <h1 className="truncate font-display text-xl font-bold leading-tight text-white">{nombreApp}</h1>
                <p className="truncate text-xs text-white/50">{nombreEmpresa || "Transportes"}</p>
              </div>
            </div>
          </div>
          <nav className="flex flex-1 flex-col gap-0.5 px-3 pb-4">
            {items.map((it) => (
              <Link key={it.href} href={it.href}
                className={cn("flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition",
                  activo(it.href) ? (it.prioridad ? "bg-white/10 font-semibold text-accent" : "bg-white/10 font-semibold text-white")
                    : it.prioridad ? "font-semibold text-accent hover:bg-white/5" : "text-white/65 hover:bg-white/5 hover:text-white")}>
                <Icono nombre={it.icono} className="h-[18px] w-[18px] shrink-0" />
                <span className="truncate">{it.etiqueta}</span>
              </Link>
            ))}
            <span className="mt-1 flex cursor-not-allowed items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-white/25">
              <Icono nombre="box" className="h-[18px] w-[18px] shrink-0" />Inventario<span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wider">Pronto</span>
            </span>
          </nav>
          <div className="mx-3 mb-4 flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
            <form action={salir} className="min-w-0">
              <Link href="/cuenta" className="block truncate text-[11px] font-semibold leading-tight text-white/70 hover:text-white hover:underline" title="Mi cuenta">{perfil.nombre}</Link>
              <p className="truncate text-[11px] leading-tight text-white/40">{perfil.rol === "admin" ? "Administrador" : "Operadora"}</p>
              <button type="submit" className="text-[11px] font-semibold text-white/70 hover:text-white hover:underline">Cerrar sesión</button>
            </form>
            <BotonTema className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white/80 transition hover:bg-white/20 hover:text-white" />
          </div>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-8">{hijos}</main>
      </div>
    </>
  );
}
