-- =====================================================================
-- 020 · Fichaje: salida automática y corrección de salidas olvidadas
-- NO APLICADO: revisar y ejecutar a mano en el SQL Editor solo con el visto bueno del dueño.
-- Requiere haber ejecutado antes el 010 y el 019 (usa es_encargado). Se puede ejecutar más de una vez.
-- No modifica ni borra ningún fichaje existente: el registro sigue siendo inalterable.
--
-- Qué hace
--   1. Nueva columna fichajes.salida_auto (la rellena un trigger: verdadera cuando el apunte es del cierre
--      automático) y nuevo medio de fichaje «auto».
--   2. fichaje_autocierre(): si alguien sigue fichado cuando su turno (planificación de Horarios) terminó
--      hace más de 30 minutos, se apunta una SALIDA automática. Si estaba en pausa, la salida cierra también
--      la pausa. La hora registrada es la del FIN DEL TURNO (no la del momento en que corre el proceso), para no
--      darle a nadie minutos de más. Sin turno asignado no se cierra nada (se corrige a mano).
--   3. pg_cron la ejecuta cada 5 minutos (si el proyecto no tiene pg_cron, ese paso se salta con un aviso).
--   4. fichaje_corregir_salida(): dirección y encargados fijan la hora de salida real de una jornada abierta
--      o cerrada automáticamente. Es una CORRECCIÓN del registro (apunte nuevo con autor y motivo): la persona
--      afectada la acepta o la discute (responder_correccion), igual que ya exigía el 010.
--
-- Deshacer: select cron.unschedule('bbc-fichaje-autocierre'); drop function public.fichaje_corregir_salida(uuid, bigint, date, time, text),
--   public.fichaje_autocierre(interval), public.fichaje_turno_de(uuid, uuid, timestamptz, interval);
--   drop trigger fichaje_marca_auto on public.fichajes; drop function public.fichaje_marca_auto();
--   (la columna y el medio «auto» pueden quedarse: los apuntes automáticos ya hechos no se pueden borrar).
-- =====================================================================
do $$ begin
  if to_regprocedure('public.es_encargado(uuid)') is null then
    raise exception 'Falta ejecutar antes el script 019 (función es_encargado).';
  end if;
end $$;

-- 1. Columna y medio nuevos ------------------------------------------------
alter table public.fichajes add column if not exists salida_auto boolean not null default false;

do $$ declare k record;
begin
  for k in select conname from pg_constraint
           where conrelid = 'public.fichajes'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%medio%' loop
    execute format('alter table public.fichajes drop constraint %I', k.conname);
  end loop;
  alter table public.fichajes add constraint fichajes_medio_check
    check (medio in ('qr', 'codigo', 'pin', 'boton', 'correccion', 'auto'));
end $$;

-- salida_auto sigue siempre al medio (el medio sí entra en la huella del registro; la columna es solo comodidad)
create or replace function public.fichaje_marca_auto() returns trigger
language plpgsql set search_path = public as $$
begin
  new.salida_auto := (new.medio = 'auto');
  return new;
end $$;
drop trigger if exists fichaje_marca_auto on public.fichajes;
create trigger fichaje_marca_auto before insert on public.fichajes for each row execute function public.fichaje_marca_auto();

-- 2. Turno que corresponde a una entrada -------------------------------------
-- Entre los turnos de ese día (y el anterior y el siguiente) el primero que termina después de la entrada
-- (contando la tolerancia) y que empezaba como mucho 3 horas después de ella. Un turno que acaba pasada la
-- medianoche (fin <= inicio) termina al día siguiente. Horas en Europe/Madrid.
create or replace function public.fichaje_turno_de(p_rid uuid, p_user uuid, p_desde timestamptz,
  p_tolerancia interval default interval '30 minutes') returns table(inicio timestamptz, fin timestamptz, plan_id uuid)
language sql stable security definer set search_path = public as $$
  select t.ini, t.fin, t.id from (
    select p.id,
      (p.fecha + p.inicio) at time zone 'Europe/Madrid' as ini,
      ((p.fecha + p.fin) + case when p.fin <= p.inicio then interval '1 day' else interval '0 day' end) at time zone 'Europe/Madrid' as fin
    from public.jornadas_plan p
    where p.restaurante_id = p_rid and p.user_id = p_user
      and p.fecha between ((p_desde at time zone 'Europe/Madrid')::date - 1) and ((p_desde at time zone 'Europe/Madrid')::date + 1)
  ) t
  where t.fin + p_tolerancia > p_desde and t.ini <= p_desde + interval '3 hours'
  order by t.fin
  limit 1
$$;

-- 3. Cierre automático ---------------------------------------------------------
create or replace function public.fichaje_autocierre(p_tolerancia interval default interval '30 minutes') returns integer
language plpgsql security definer set search_path = public as $$
declare
  c record; u public.fichajes; e public.fichajes; t record; v_mom timestamptz; v_n integer := 0;
  v_sistema constant uuid := '00000000-0000-0000-0000-000000000000';
begin
  for c in select distinct restaurante_id, user_id from public.fichajes
           where momento > now() - interval '3 days' and tipo in ('entrada', 'pausa', 'vuelta') loop
    -- Mismo candado que fichar(); si la persona está fichando justo ahora, se deja para la vuelta siguiente
    continue when not pg_try_advisory_xact_lock(hashtextextended(c.restaurante_id::text || c.user_id::text, 78));
    select * into u from public.fichajes_efectivos(c.restaurante_id, c.user_id) order by momento desc, id desc limit 1;
    continue when u.id is null or u.tipo not in ('entrada', 'pausa', 'vuelta') or u.momento > now();
    select * into e from public.fichajes_efectivos(c.restaurante_id, c.user_id)
      where tipo = 'entrada' and (momento, id) <= (u.momento, u.id) order by momento desc, id desc limit 1;
    continue when e.id is null;
    select * into t from public.fichaje_turno_de(c.restaurante_id, c.user_id, e.momento, p_tolerancia);
    continue when t.fin is null or now() < t.fin + p_tolerancia;
    -- Si dirección ya ha propuesto la salida real y la persona no ha respondido, no se pisa
    continue when exists (select 1 from public.fichajes f
      where f.restaurante_id = c.restaurante_id and f.user_id = c.user_id and f.medio = 'correccion' and f.tipo = 'salida'
        and (f.momento, f.id) > (e.momento, e.id)
        and not exists (select 1 from public.fichajes_respuestas r where r.fichaje_id = f.id));
    v_mom := greatest(t.fin, u.momento);
    perform public.fichaje_apuntar(c.restaurante_id, c.user_id, 'salida', v_mom, e.modo, 'auto', null, null, null,
      left('Salida automática: no se fichó la salida al terminar el turno (' || to_char(t.fin at time zone 'Europe/Madrid', 'HH24:MI')
        || ')' || case when u.tipo = 'pausa' then '; estaba en pausa' else '' end, 300), v_sistema);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- 4. Corregir una salida olvidada ----------------------------------------------
-- p_entrada: el apunte de ENTRADA de esa jornada. p_dia y p_hora: salida real, en hora de Madrid.
-- Devuelve el id del apunte de corrección. Hasta que la persona la acepta, sigue valiendo lo que había.
create or replace function public.fichaje_corregir_salida(p_rid uuid, p_entrada bigint, p_dia date, p_hora time, p_motivo text) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  e public.fichajes; sig public.fichajes; u public.fichajes;
  v_mom timestamptz; v_ult timestamptz; v_corrige bigint;
begin
  if auth.uid() is null or not coalesce(public.es_encargado(p_rid), false) then
    raise exception 'Solo dirección y encargados corrigen salidas.' using errcode = '42501';
  end if;
  select * into e from public.fichajes where id = p_entrada and restaurante_id = p_rid and tipo = 'entrada';
  if e.id is null then raise exception 'No encuentro esa entrada.'; end if;
  if not public.ve_jornada(p_rid, e.user_id) then
    raise exception 'No puedes corregir la jornada de esa persona.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_rid::text || e.user_id::text, 78));
  if not exists (select 1 from public.fichajes_efectivos(p_rid, e.user_id) where id = e.id) then
    raise exception 'Esa entrada ya no cuenta (está anulada o sustituida).';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'Explica el motivo de la corrección.'; end if;
  if p_dia is null or p_hora is null then raise exception 'Indica el día y la hora de salida.'; end if;
  -- Siguiente entrada de esa persona y último apunte de esta jornada
  select * into sig from public.fichajes_efectivos(p_rid, e.user_id)
    where tipo = 'entrada' and (momento, id) > (e.momento, e.id) order by momento, id limit 1;
  select * into u from public.fichajes_efectivos(p_rid, e.user_id)
    where (momento, id) >= (e.momento, e.id) and (sig.id is null or (momento, id) < (sig.momento, sig.id))
    order by momento desc, id desc limit 1;
  if u.tipo = 'salida' and u.medio = 'auto' then v_corrige := u.id;           -- sustituye a la salida automática
  elsif u.tipo in ('entrada', 'pausa', 'vuelta') then v_corrige := null;      -- jornada abierta
  else raise exception 'Esa jornada ya tiene su salida. Si está mal, propón una corrección normal.';
  end if;
  if exists (select 1 from public.fichajes f
    where f.restaurante_id = p_rid and f.user_id = e.user_id and f.medio = 'correccion' and f.tipo = 'salida'
      and (f.momento, f.id) > (e.momento, e.id) and (sig.id is null or f.momento <= sig.momento)
      and f.corrige is not distinct from v_corrige
      and not exists (select 1 from public.fichajes_respuestas r where r.fichaje_id = f.id)) then
    raise exception 'Ya hay una corrección de esa salida esperando respuesta.';
  end if;
  v_mom := (p_dia + p_hora) at time zone 'Europe/Madrid';
  select max(momento) into v_ult from public.fichajes_efectivos(p_rid, e.user_id)
    where (momento, id) >= (e.momento, e.id) and (sig.id is null or (momento, id) < (sig.momento, sig.id)) and medio <> 'auto';
  if v_mom < v_ult or v_mom <= e.momento or v_mom > e.momento + interval '16 hours'
     or v_mom > now() + interval '5 minutes' or (sig.id is not null and v_mom > sig.momento) then
    raise exception 'La hora de salida no vale: tiene que ser posterior al último apunte, dentro de las 16 horas de la entrada y no futura.';
  end if;
  return public.fichaje_apuntar(p_rid, e.user_id, 'salida', v_mom, e.modo, 'correccion', null, null, v_corrige,
    left(trim(p_motivo), 300), auth.uid());
end $$;

-- 5. Permisos ----------------------------------------------------------------------
revoke execute on function public.fichaje_marca_auto(), public.fichaje_turno_de(uuid, uuid, timestamptz, interval),
  public.fichaje_autocierre(interval), public.fichaje_corregir_salida(uuid, bigint, date, time, text)
  from public, anon, authenticated;
grant execute on function public.fichaje_corregir_salida(uuid, bigint, date, time, text) to authenticated;

-- 6. Tarea programada: cada 5 minutos ----------------------------------------------
-- Si tu proyecto no tiene disponible el programador (pg_cron), este paso se salta solo; entonces habría que
-- lanzar select public.fichaje_autocierre(); desde otro sitio o corregir las salidas a mano.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.unschedule('bbc-fichaje-autocierre') where exists (select 1 from cron.job where jobname = 'bbc-fichaje-autocierre');
  perform cron.schedule('bbc-fichaje-autocierre', '*/5 * * * *', 'select public.fichaje_autocierre()');
exception when others then
  raise notice 'Programador no disponible: el cierre automático no correrá solo. Detalle: %', sqlerrm;
end $$;
