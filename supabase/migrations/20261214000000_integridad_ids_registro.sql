-- Integridad de datos, IDs que nunca se reutilizan y registro de tareas programadas.
-- Las columnas de referencia guardan '' (no NULL) cuando no hay valor, así que en lugar de llaves foráneas se usan
-- disparadores que verifican lo mismo sin cambiar cómo la aplicación guarda los datos.

-- ------------------------------------------------------------------ 1. IDs correlativos que no se reutilizan
create table if not exists public.contadores_id (
  tabla text primary key,
  ultimo integer not null default 0
);
alter table public.contadores_id enable row level security;
revoke all on public.contadores_id from anon, authenticated;

insert into public.contadores_id (tabla, ultimo)
select 'camiones', coalesce(max(substring(id_camion from 5)::int), 0) from public.camiones where id_camion ~ '^CAM-[0-9]+$'
union all select 'seguros', coalesce(max(substring(id_seguro from 5)::int), 0) from public.seguros where id_seguro ~ '^SEG-[0-9]+$'
union all select 'estaciones', coalesce(max(substring(id_empresa from 5)::int), 0) from public.estaciones where id_empresa ~ '^EMP-[0-9]+$'
union all select 'choferes', coalesce(max(substring(id_chofer from 5)::int), 0) from public.choferes where id_chofer ~ '^CHF-[0-9]+$'
union all select 'viajes', coalesce(max(substring(id_viaje from 5)::int), 0) from public.viajes where id_viaje ~ '^VIA-[0-9]+$'
union all select 'gasolina', coalesce(max(substring(id_registro from 5)::int), 0) from public.gasolina where id_registro ~ '^GAS-[0-9]+$'
on conflict (tabla) do nothing;

create or replace function public.siguiente_id(p_tabla text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  pref text;
  n integer;
begin
  if not privado.es_perfil_activo() then
    raise exception 'No tiene permiso para esta acción.' using errcode = '42501';
  end if;
  pref := case p_tabla when 'camiones' then 'CAM' when 'seguros' then 'SEG' when 'estaciones' then 'EMP'
                       when 'choferes' then 'CHF' when 'viajes' then 'VIA' when 'gasolina' then 'GAS' end;
  if pref is null then
    raise exception 'Tabla desconocida: %', p_tabla using errcode = '22023';
  end if;
  insert into public.contadores_id as c (tabla, ultimo) values (p_tabla, 1)
    on conflict (tabla) do update set ultimo = c.ultimo + 1
    returning c.ultimo into n;
  return pref || '-' || lpad(n::text, 3, '0');
end $$;
revoke execute on function public.siguiente_id(text) from public, anon;
grant execute on function public.siguiente_id(text) to authenticated;

-- ------------------------------------------------------------------ 2. Referencias: lo elegido debe existir
create or replace function privado.exigir_existe(p_tabla text, p_columna text, p_valor text, p_nombre text) returns void
language plpgsql security definer set search_path = '' as $$
declare hallado integer;
begin
  if p_valor is null or p_valor = '' then return; end if;
  execute format('select 1 from public.%I where %I = $1', p_tabla, p_columna) into hallado using p_valor;
  if hallado is null then
    raise exception 'El % «%» no existe.', p_nombre, p_valor using errcode = '23503';
  end if;
end $$;

create or replace function privado.verificar_referencias() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'viajes' then
    perform privado.exigir_existe('camiones', 'id_camion', new.id_camion, 'camión');
    perform privado.exigir_existe('choferes', 'id_chofer', new.id_chofer, 'chofer');
    perform privado.exigir_existe('estaciones', 'id_empresa', new.id_salida, 'estación de salida');
    perform privado.exigir_existe('estaciones', 'id_empresa', new.id_llegada, 'estación de llegada');
  elsif tg_table_name = 'gasolina' then
    perform privado.exigir_existe('camiones', 'id_camion', new.id_camion, 'camión');
    perform privado.exigir_existe('choferes', 'id_chofer', new.id_chofer, 'chofer');
  elsif tg_table_name = 'seguros' then
    perform privado.exigir_existe('camiones', 'id_camion', new.id_camion, 'camión');
  elsif tg_table_name = 'camiones' then
    perform privado.exigir_existe('choferes', 'id_chofer', new.id_choferpredeterminado, 'chofer habitual');
  end if;
  return new;
end $$;

create or replace function privado.impedir_borrado_en_uso() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'camiones' then
    if exists (select 1 from public.viajes where id_camion = old.id_camion) or exists (select 1 from public.gasolina where id_camion = old.id_camion)
       or exists (select 1 from public.seguros where id_camion = old.id_camion) then
      raise exception 'No se puede eliminar el camión %: tiene viajes, facturas o pólizas. Archívelo en su lugar.', old.placa using errcode = '23503';
    end if;
  elsif tg_table_name = 'choferes' then
    if exists (select 1 from public.viajes where id_chofer = old.id_chofer) or exists (select 1 from public.gasolina where id_chofer = old.id_chofer)
       or exists (select 1 from public.camiones where id_choferpredeterminado = old.id_chofer) then
      raise exception 'No se puede eliminar al chofer %: tiene viajes, facturas o camiones asignados. Archívelo en su lugar.', old.nombre using errcode = '23503';
    end if;
  elsif tg_table_name = 'estaciones' then
    if exists (select 1 from public.viajes where id_salida = old.id_empresa or id_llegada = old.id_empresa) then
      raise exception 'No se puede eliminar la estación %: tiene viajes. Archívela en su lugar.', old.nombreempresa using errcode = '23503';
    end if;
  end if;
  return old;
end $$;

create trigger verificar_referencias before insert or update on public.viajes for each row execute function privado.verificar_referencias();
create trigger verificar_referencias before insert or update on public.gasolina for each row execute function privado.verificar_referencias();
create trigger verificar_referencias before insert or update on public.seguros for each row execute function privado.verificar_referencias();
create trigger verificar_referencias before insert or update on public.camiones for each row execute function privado.verificar_referencias();
create trigger impedir_borrado before delete on public.camiones for each row execute function privado.impedir_borrado_en_uso();
create trigger impedir_borrado before delete on public.choferes for each row execute function privado.impedir_borrado_en_uso();
create trigger impedir_borrado before delete on public.estaciones for each row execute function privado.impedir_borrado_en_uso();

-- ------------------------------------------------------------------ 3. Reglas de los datos
alter table public.camiones add constraint camiones_estado_valido check (estado in ('Activo', 'Inactivo'));
alter table public.camiones add constraint camiones_anio_valido check (anio is null or anio between 1900 and 2100);
alter table public.choferes add constraint choferes_estado_valido check (estado in ('Activo', 'Inactivo'));
alter table public.estaciones add constraint estaciones_estado_valido check (estado in ('Activo', 'Inactivo'));
alter table public.seguros add constraint seguros_estado_valido check (estado in ('Activo', 'Renovado', 'Cancelado'));
alter table public.seguros add constraint seguros_moneda_valida check (moneda in ('', 'CRC', 'USD'));
alter table public.seguros add constraint seguros_prima_no_negativa check (montoprima is null or montoprima >= 0);
alter table public.seguros add constraint seguros_fechas_en_orden check (fechainicio is null or fechafin is null or fechafin >= fechainicio);
alter table public.viajes add constraint viajes_estado_valido check (estado in ('', 'Pendiente', 'Enviado a contadora'));
alter table public.viajes add constraint viajes_moneda_valida check (moneda in ('', 'CRC', 'USD'));
alter table public.viajes add constraint viajes_precio_no_negativo check (precio is null or precio >= 0);
alter table public.gasolina add constraint gasolina_moneda_valida check (moneda in ('', 'CRC', 'USD'));
alter table public.gasolina add constraint gasolina_montos_no_negativos check (coalesce(montototal, 0) >= 0 and coalesce(cantidadcomprada, 0) >= 0 and coalesce(precioporlitro, 0) >= 0);

-- ------------------------------------------------------------------ 4. Registro de las tareas programadas (avisos)
create table if not exists public.registro_tareas (
  id bigint generated always as identity primary key,
  tarea text not null,
  ejecutado_en timestamptz not null default now(),
  ok boolean not null,
  detalle jsonb not null default '{}'::jsonb
);
alter table public.registro_tareas enable row level security;
revoke all on public.registro_tareas from anon;
grant select on public.registro_tareas to authenticated;
create policy registro_tareas_admin on public.registro_tareas for select to authenticated using (privado.es_admin());
create index if not exists registro_tareas_fecha_idx on public.registro_tareas (ejecutado_en desc);
