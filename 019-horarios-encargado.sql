-- =====================================================================
-- 019 · Horarios para fichar: solo dirección y encargados
-- NO APLICADO: revisar y ejecutar a mano en el SQL Editor solo con el visto bueno del dueño.
-- Se puede ejecutar más de una vez sin perder datos. No toca fichajes ni el cajón «albaranes».
-- Hasta ahora asignaba horarios el usuario maestro (es_maestro). Ahora los asigna quien tenga
-- rol dueño o encargado, igual que puede(2) en la app. Lo demás del maestro no cambia.
-- Deshacer: volver a poner es_maestro en plan_fijar y en las políticas plan_crear y plan_borrar
-- (texto en 015-horarios.sql y 010-fichaje.sql) y ejecutarlo.
-- =====================================================================
create or replace function public.es_encargado(p_rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.miembros
    where restaurante_id = p_rid and user_id = auth.uid() and estado = 'activo' and rol in ('dueno', 'encargado'))
$$;
revoke all on function public.es_encargado(uuid) from public, anon;
grant execute on function public.es_encargado(uuid) to authenticated;

create or replace function public.plan_fijar(p_rid uuid, p_huecos jsonb, p_filas jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if not coalesce(public.es_encargado(p_rid), false) then
    raise exception 'Solo dirección y encargados asignan horarios.' using errcode = '42501';
  end if;
  if jsonb_array_length(p_huecos) > 200 or jsonb_array_length(p_filas) > 600 then
    raise exception 'Son demasiados turnos de una vez.';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_huecos) as h(u uuid, f date)
             where not exists (select 1 from public.miembros m where m.restaurante_id = p_rid and m.user_id = h.u and m.estado = 'activo')) then
    raise exception 'Alguna persona ya no está en el equipo.';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_filas) as x(u uuid, f date, i time, z time, m text)
             where x.i is null or x.z is null or x.i = x.z
               or not exists (select 1 from jsonb_to_recordset(p_huecos) as h(u uuid, f date) where h.u = x.u and h.f = x.f)) then
    raise exception 'Hay un turno con horas o días que no cuadran.';
  end if;
  delete from public.jornadas_plan p using jsonb_to_recordset(p_huecos) as h(u uuid, f date)
    where p.restaurante_id = p_rid and p.user_id = h.u and p.fecha = h.f;
  insert into public.jornadas_plan (restaurante_id, user_id, fecha, inicio, fin, modo, creado_por)
    select p_rid, x.u, x.f, x.i, x.z, x.m, auth.uid()
    from jsonb_to_recordset(p_filas) as x(u uuid, f date, i time, z time, m text);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.plan_fijar(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.plan_fijar(uuid, jsonb, jsonb) to authenticated;

drop policy if exists plan_crear on public.jornadas_plan;
create policy plan_crear on public.jornadas_plan for insert to authenticated
  with check (public.es_encargado(restaurante_id) and creado_por = (select auth.uid()));
drop policy if exists plan_borrar on public.jornadas_plan;
create policy plan_borrar on public.jornadas_plan for delete to authenticated
  using (public.es_encargado(restaurante_id));
