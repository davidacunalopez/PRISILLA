-- Esquema inicial de BITACORA. Generado por scripts/generar_sql_supabase.py: no editar a mano.
-- Seguridad: RLS activo en todas las tablas. La app consulta con el token de la persona que inició sesión;
-- solo quien tiene un perfil ACTIVO en public.perfiles puede leer o escribir. El rol «admin» además
-- administra los perfiles. El rol anónimo no tiene ningún permiso.

create table if not exists public.camiones (
  id_camion text primary key,
  placa text not null default '',
  marca text not null default '',
  modelo text not null default '',
  anio integer,
  capacidad text not null default '',
  estado text not null default '',
  notas text not null default '',
  id_choferpredeterminado text not null default '',
  creado_en timestamptz not null default now()
);
alter table public.camiones enable row level security;

create table if not exists public.seguros (
  id_seguro text primary key,
  id_camion text not null default '',
  tiposeguro text not null default '',
  aseguradora text not null default '',
  numeropoliza text not null default '',
  periodicidad text not null default '',
  fechainicio date,
  fechafin date,
  montoprima numeric,
  moneda text not null default '',
  estado text not null default '',
  fechaultimopago date,
  notas text not null default '',
  creado_en timestamptz not null default now()
);
alter table public.seguros enable row level security;
create index if not exists seguros_fechafin_idx on public.seguros (fechafin);
create index if not exists seguros_id_camion_idx on public.seguros (id_camion);

create table if not exists public.estaciones (
  id_empresa text primary key,
  nombreempresa text not null default '',
  contacto text not null default '',
  telefono text not null default '',
  email text not null default '',
  notas text not null default '',
  estado text not null default '',
  creado_en timestamptz not null default now()
);
alter table public.estaciones enable row level security;

create table if not exists public.choferes (
  id_chofer text primary key,
  nombre text not null default '',
  telefono text not null default '',
  licencia text not null default '',
  estado text not null default '',
  creado_en timestamptz not null default now()
);
alter table public.choferes enable row level security;

create table if not exists public.viajes (
  id_viaje text primary key,
  desde date,
  hasta date,
  semana integer,
  id_salida text not null default '',
  id_llegada text not null default '',
  id_camion text not null default '',
  id_chofer text not null default '',
  contenedor text not null default '',
  chasis text not null default '',
  guiatirmanifiesto text not null default '',
  estado text not null default '',
  fecharegistro date,
  fecha date,
  codigoruta text not null default '',
  precio numeric,
  moneda text not null default '',
  empresatrabajo text not null default '',
  categoria text not null default '',
  enviada boolean,
  creado_en timestamptz not null default now()
);
alter table public.viajes enable row level security;
create index if not exists viajes_fecha_idx on public.viajes (fecha);
create index if not exists viajes_enviada_idx on public.viajes (enviada);
create index if not exists viajes_id_salida_id_llegada_idx on public.viajes (id_salida, id_llegada);
create index if not exists viajes_id_camion_idx on public.viajes (id_camion);

create table if not exists public.gasolina (
  id_registro text primary key,
  fecha date,
  tipocombustible text not null default '',
  cantidadcomprada numeric,
  id_camion text not null default '',
  numeroboleta text not null default '',
  id_chofer text not null default '',
  montototal numeric,
  precioporlitro numeric,
  moneda text not null default '',
  creado_en timestamptz not null default now()
);
alter table public.gasolina enable row level security;
create index if not exists gasolina_fecha_idx on public.gasolina (fecha);
create index if not exists gasolina_id_camion_idx on public.gasolina (id_camion);

-- Configuración general (nombre, umbrales, marcas, empresas de trabajo y rutas con su tarifa).
create table if not exists public.configuracion (
  clave text primary key,
  valor jsonb not null default '{}'::jsonb,
  actualizado_en timestamptz not null default now()
);
alter table public.configuracion enable row level security;

-- Propuestas pendientes del asistente de IA: deben sobrevivir entre la pregunta y la confirmación,
-- porque en Vercel cada petición puede atenderla una instancia distinta.
create table if not exists public.ia_propuestas (
  token text primary key,
  lote text not null,
  orden integer not null default 0,
  expira double precision not null,
  datos jsonb not null
);
alter table public.ia_propuestas enable row level security;
create index if not exists ia_propuestas_lote_idx on public.ia_propuestas (lote);

-- Bitácora de cambios aplicados con ayuda de la IA.
create table if not exists public.ia_cambios (
  id bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  datos jsonb not null
);
alter table public.ia_cambios enable row level security;

-- Perfiles: quién puede entrar y con qué rol. La cuenta (correo y contraseña) vive en Supabase Auth.
create table if not exists public.perfiles (
  correo text primary key check (correo = lower(correo)),
  nombre text not null default '',
  rol text not null default 'operadora' check (rol in ('admin', 'operadora')),
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);
alter table public.perfiles enable row level security;

-- Funciones de apoyo para las políticas, en un esquema PRIVADO (no expuesto por la API REST: nadie puede
-- llamarlas con /rpc). Leen el correo del JWT; SECURITY DEFINER para no depender de RLS sobre perfiles.
create schema if not exists privado;
revoke all on schema privado from public, anon;
grant usage on schema privado to authenticated;

create or replace function privado.correo_actual() returns text
language sql stable set search_path = '' as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function privado.es_perfil_activo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfiles p where p.activo and p.correo = privado.correo_actual())
$$;

create or replace function privado.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfiles p where p.activo and p.rol = 'admin' and p.correo = privado.correo_actual())
$$;

revoke execute on function privado.correo_actual(), privado.es_perfil_activo(), privado.es_admin() from public, anon;
grant execute on function privado.correo_actual(), privado.es_perfil_activo(), privado.es_admin() to authenticated;

-- Permisos de tabla (RLS filtra después) solo para usuarios con sesión.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Tablas operativas: cualquier perfil activo (admin u operadora).
create policy acceso_perfiles on public.camiones for all to authenticated
  using (privado.es_perfil_activo()) with check (privado.es_perfil_activo());
create policy acceso_perfiles on public.seguros for all to authenticated
  using (privado.es_perfil_activo()) with check (privado.es_perfil_activo());
create policy acceso_perfiles on public.estaciones for all to authenticated
  using (privado.es_perfil_activo()) with check (privado.es_perfil_activo());
create policy acceso_perfiles on public.choferes for all to authenticated
  using (privado.es_perfil_activo()) with check (privado.es_perfil_activo());
create policy acceso_perfiles on public.viajes for all to authenticated
  using (privado.es_perfil_activo()) with check (privado.es_perfil_activo());
create policy acceso_perfiles on public.gasolina for all to authenticated
  using (privado.es_perfil_activo()) with check (privado.es_perfil_activo());
create policy acceso_perfiles on public.configuracion for all to authenticated
  using (privado.es_perfil_activo()) with check (privado.es_perfil_activo());
create policy acceso_perfiles on public.ia_propuestas for all to authenticated
  using (privado.es_perfil_activo()) with check (privado.es_perfil_activo());

-- Bitácora de la IA: cualquier perfil activo la escribe; solo el administrador la lee.
create policy ia_cambios_insertar on public.ia_cambios for insert to authenticated with check (privado.es_perfil_activo());
create policy ia_cambios_leer on public.ia_cambios for select to authenticated using (privado.es_admin());

-- Perfiles: cada quien ve el suyo (para saber si está activo); el administrador ve y cambia todos.
create policy perfiles_leer on public.perfiles for select to authenticated
  using (correo = privado.correo_actual() or privado.es_admin());
create policy perfiles_admin_insertar on public.perfiles for insert to authenticated with check (privado.es_admin());
create policy perfiles_admin_actualizar on public.perfiles for update to authenticated
  using (privado.es_admin()) with check (privado.es_admin());
create policy perfiles_admin_borrar on public.perfiles for delete to authenticated using (privado.es_admin());
