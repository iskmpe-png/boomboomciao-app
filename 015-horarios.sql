-- =====================================================================
-- 015 · Cambiar horarios de una vez (panel «Horarios» y lectura de la hoja)
-- Se puede ejecutar más de una vez sin perder datos.
-- Sustituye, en una sola operación, los turnos de los huecos indicados (persona y día) por los
-- nuevos: o se guarda todo o no cambia nada. Solo el usuario maestro. No toca los fichajes.
--   p_huecos: [{"u": persona, "f": "AAAA-MM-DD"}]
--   p_filas:  [{"u": persona, "f": fecha, "i": "HH:MM", "z": "HH:MM", "m": "presencial"|"distancia"}]
-- =====================================================================
create or replace function public.plan_fijar(p_rid uuid, p_huecos jsonb, p_filas jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if not coalesce(public.es_maestro(p_rid), false) then
    raise exception 'Solo el usuario maestro asigna horarios.' using errcode = '42501';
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
