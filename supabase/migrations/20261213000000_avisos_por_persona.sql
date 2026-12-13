-- Avisos por persona: preferencias de notificación y suscripciones de notificaciones push (celular).
-- Cada persona solo lee y cambia lo suyo (RLS). La tarea programada (cron) usa la llave de servicio para leer todo.

create table if not exists public.preferencias_avisos (
  correo text primary key,
  valor jsonb not null default '{}'::jsonb,
  actualizado_en timestamptz not null default now()
);
alter table public.preferencias_avisos enable row level security;

create table if not exists public.suscripciones_push (
  endpoint text primary key,
  correo text not null,
  p256dh text not null,
  auth text not null,
  agente text not null default '',
  creado_en timestamptz not null default now()
);
alter table public.suscripciones_push enable row level security;
create index if not exists suscripciones_push_correo_idx on public.suscripciones_push (correo);

revoke all on public.preferencias_avisos, public.suscripciones_push from anon;
grant select, insert, update, delete on public.preferencias_avisos, public.suscripciones_push to authenticated;

create policy avisos_propios on public.preferencias_avisos for all to authenticated
  using (correo = privado.correo_actual() and privado.es_perfil_activo())
  with check (correo = privado.correo_actual() and privado.es_perfil_activo());
create policy push_propias on public.suscripciones_push for all to authenticated
  using (correo = privado.correo_actual() and privado.es_perfil_activo())
  with check (correo = privado.correo_actual() and privado.es_perfil_activo());
