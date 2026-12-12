"""Genera supabase/migrations/<fecha>_esquema_inicial.sql a partir de app/db/schema.py.

schema.py es la fuente única de verdad de las columnas; este script evita que el SQL se desincronice.
Uso (desde la raíz del proyecto):  python scripts/generar_sql_supabase.py
"""

from __future__ import annotations

import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))

from app.db.schema import HOJAS, columnas  # noqa: E402
from app.db.supabase_repo import TABLAS, TIPOS, col_db  # noqa: E402

DESTINO = RAIZ / "supabase" / "migrations" / "20261212000000_esquema_inicial.sql"
INDICES = {
    "viajes": ["fecha", "enviada", "id_salida, id_llegada", "id_camion"],
    "gasolina": ["fecha", "id_camion"],
    "seguros": ["fechafin", "id_camion"],
}


def sql() -> str:
    partes = [
        "-- Esquema inicial de BITACORA. Generado por scripts/generar_sql_supabase.py: no editar a mano.",
        "-- Seguridad: RLS activo en todas las tablas. La app consulta con el token de la persona que inició sesión;",
        "-- solo quien tiene un perfil ACTIVO en public.perfiles puede leer o escribir. El rol «admin» además",
        "-- administra los perfiles. El rol anónimo no tiene ningún permiso.",
        "",
    ]
    for hoja, tabla in TABLAS.items():
        id_col = HOJAS[hoja]["id_col"]
        lineas = []
        for c in columnas(hoja):
            tipo = TIPOS.get(c, "text")
            if c == id_col:
                lineas.append(f"  {col_db(c)} text primary key")
            elif tipo == "text":
                lineas.append(f"  {col_db(c)} text not null default ''")
            else:
                lineas.append(f"  {col_db(c)} {tipo}")
        lineas.append("  creado_en timestamptz not null default now()")
        partes.append(f"create table if not exists public.{tabla} (\n" + ",\n".join(lineas) + "\n);")
        partes.append(f"alter table public.{tabla} enable row level security;")
        for i, cols in enumerate(INDICES.get(tabla, [])):
            nombre = f"{tabla}_{cols.replace(', ', '_')}_idx"
            partes.append(f"create index if not exists {nombre} on public.{tabla} ({cols});")
        partes.append("")
    partes += [
        "-- Configuración general (nombre, umbrales, marcas, empresas de trabajo y rutas con su tarifa).",
        "create table if not exists public.configuracion (",
        "  clave text primary key,",
        "  valor jsonb not null default '{}'::jsonb,",
        "  actualizado_en timestamptz not null default now()",
        ");",
        "alter table public.configuracion enable row level security;",
        "",
        "-- Propuestas pendientes del asistente de IA: deben sobrevivir entre la pregunta y la confirmación,",
        "-- porque en Vercel cada petición puede atenderla una instancia distinta.",
        "create table if not exists public.ia_propuestas (",
        "  token text primary key,",
        "  lote text not null,",
        "  orden integer not null default 0,",
        "  expira double precision not null,",
        "  datos jsonb not null",
        ");",
        "alter table public.ia_propuestas enable row level security;",
        "create index if not exists ia_propuestas_lote_idx on public.ia_propuestas (lote);",
        "",
        "-- Bitácora de cambios aplicados con ayuda de la IA.",
        "create table if not exists public.ia_cambios (",
        "  id bigint generated always as identity primary key,",
        "  creado_en timestamptz not null default now(),",
        "  datos jsonb not null",
        ");",
        "alter table public.ia_cambios enable row level security;",
        "",
        "-- Perfiles: quién puede entrar y con qué rol. La cuenta (correo y contraseña) vive en Supabase Auth.",
        "create table if not exists public.perfiles (",
        "  correo text primary key check (correo = lower(correo)),",
        "  nombre text not null default '',",
        "  rol text not null default 'operadora' check (rol in ('admin', 'operadora')),",
        "  activo boolean not null default true,",
        "  creado_en timestamptz not null default now()",
        ");",
        "alter table public.perfiles enable row level security;",
        "",
        "-- Funciones de apoyo para las políticas, en un esquema PRIVADO (no expuesto por la API REST: nadie puede",
        "-- llamarlas con /rpc). Leen el correo del JWT; SECURITY DEFINER para no depender de RLS sobre perfiles.",
        "create schema if not exists privado;",
        "revoke all on schema privado from public, anon;",
        "grant usage on schema privado to authenticated;",
        "",
        "create or replace function privado.correo_actual() returns text",
        "language sql stable set search_path = '' as $$",
        "  select lower(coalesce(auth.jwt() ->> 'email', ''))",
        "$$;",
        "",
        "create or replace function privado.es_perfil_activo() returns boolean",
        "language sql stable security definer set search_path = '' as $$",
        "  select exists (select 1 from public.perfiles p where p.activo and p.correo = privado.correo_actual())",
        "$$;",
        "",
        "create or replace function privado.es_admin() returns boolean",
        "language sql stable security definer set search_path = '' as $$",
        "  select exists (select 1 from public.perfiles p where p.activo and p.rol = 'admin' and p.correo = privado.correo_actual())",
        "$$;",
        "",
        "revoke execute on function privado.correo_actual(), privado.es_perfil_activo(), privado.es_admin() from public, anon;",
        "grant execute on function privado.correo_actual(), privado.es_perfil_activo(), privado.es_admin() to authenticated;",
        "",
        "-- Permisos de tabla (RLS filtra después) solo para usuarios con sesión.",
        "revoke all on all tables in schema public from anon;",
        "revoke all on all sequences in schema public from anon;",
        "grant select, insert, update, delete on all tables in schema public to authenticated;",
        "grant usage, select on all sequences in schema public to authenticated;",
        "",
        "-- Tablas operativas: cualquier perfil activo (admin u operadora).",
    ]
    operativas = list(TABLAS.values()) + ["configuracion", "ia_propuestas"]
    for tabla in operativas:
        partes += [
            f'create policy acceso_perfiles on public.{tabla} for all to authenticated',
            "  using (privado.es_perfil_activo()) with check (privado.es_perfil_activo());",
        ]
    partes += [
        "",
        "-- Bitácora de la IA: cualquier perfil activo la escribe; solo el administrador la lee.",
        "create policy ia_cambios_insertar on public.ia_cambios for insert to authenticated with check (privado.es_perfil_activo());",
        "create policy ia_cambios_leer on public.ia_cambios for select to authenticated using (privado.es_admin());",
        "",
        "-- Perfiles: cada quien ve el suyo (para saber si está activo); el administrador ve y cambia todos.",
        "create policy perfiles_leer on public.perfiles for select to authenticated",
        "  using (correo = privado.correo_actual() or privado.es_admin());",
        "create policy perfiles_admin_insertar on public.perfiles for insert to authenticated with check (privado.es_admin());",
        "create policy perfiles_admin_actualizar on public.perfiles for update to authenticated",
        "  using (privado.es_admin()) with check (privado.es_admin());",
        "create policy perfiles_admin_borrar on public.perfiles for delete to authenticated using (privado.es_admin());",
        "",
    ]
    return "\n".join(partes)


if __name__ == "__main__":
    DESTINO.parent.mkdir(parents=True, exist_ok=True)
    DESTINO.write_text(sql(), encoding="utf-8", newline="\n")
    print(f"Escrito {DESTINO.relative_to(RAIZ)}")
