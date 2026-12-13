-- Verificación en dos pasos opcional, exigida también por la base de datos:
-- quien activó TOTP solo puede leer o escribir datos con una sesión que ya escribió el código (aal2).
-- Quien no la activó no nota ninguna diferencia.
create or replace function privado.segundo_paso_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;
revoke execute on function privado.segundo_paso_ok() from public, anon;
grant execute on function privado.segundo_paso_ok() to authenticated;

create or replace function privado.es_perfil_activo() returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.segundo_paso_ok() and exists (select 1 from public.perfiles p where p.activo and p.correo = privado.correo_actual())
$$;
create or replace function privado.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.segundo_paso_ok() and exists (select 1 from public.perfiles p where p.activo and p.rol = 'admin' and p.correo = privado.correo_actual())
$$;
