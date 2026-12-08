-- =====================================================================
-- 021 · Fichaje: avisos al móvil (Web Push)
-- NO APLICADO: revisar y ejecutar a mano en el SQL Editor solo con el visto bueno del dueño.
-- Requiere 010, 019 y 020. Se puede ejecutar más de una vez. No toca fichajes ni horarios.
--
-- Qué hace
--   1. push_suscripciones: un móvil por fila (dirección de envío y claves públicas del navegador).
--      Cada persona solo ve y borra las suyas (RLS). Se guardan con fichaje_push_guardar().
--   2. fichaje_avisos_pendientes(): decide qué avisos tocan ahora, y los apunta como enviados para no repetirlos:
--        · entrada   10 min antes del turno (y hasta 15 min después) si aún no ha fichado la entrada
--        · descanso  tras 4 h seguidas fichado sin pausa (si al turno le quedan más de 45 min)
--        · pausa     la pausa ya pasó de 15 min: toca fichar la vuelta
--        · exceso    el turno terminó hace 10 min y sigue fichado
--   3. fichaje_avisos_lanzar(): la llama pg_cron cada minuto. Si hay avisos, llama a la Edge Function
--      «fichaje-avisos» (que es quien firma y envía los Web Push). Sin avisos no se invoca nada.
--
-- La URL de la función y su secreto compartido se guardan en Vault (NO en este archivo): ver LEEME-fichaje-avisos.md.
-- Deshacer: select cron.unschedule('bbc-fichaje-avisos'); drop function public.fichaje_avisos_lanzar(),
--   public.fichaje_avisos_pendientes(int, int, int, int), public.fichaje_push_guardar(uuid, text, text, text, text);
--   drop table public.fichaje_avisos_enviados, public.push_suscripciones;
-- =====================================================================
do $$ begin
  if to_regprocedure('public.fichaje_turno_de(uuid, uuid, timestamptz, interval)') is null then
    raise exception 'Falta ejecutar antes el script 020.';
  end if;
  -- Por si el proyecto ya tuviera otra tabla con este nombre (de otro sistema de avisos): no se toca
  if to_regclass('public.push_suscripciones') is not null
     and coalesce(obj_description(to_regclass('public.push_suscripciones'), 'pg_class'), '') <> 'fichaje-avisos v1' then
    raise exception 'Ya existe public.push_suscripciones y no es la de este script. No se ha cambiado nada: revísalo antes de seguir.';
  end if;
end $$;

-- 1. Suscripciones --------------------------------------------------------------
create table if not exists public.push_suscripciones (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and length(endpoint) <= 2000),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 10 and 100),
  user_agent text,
  creado timestamptz not null default now()
);
comment on table public.push_suscripciones is 'fichaje-avisos v1';
create index if not exists push_suscripciones_persona on public.push_suscripciones (restaurante_id, user_id);

create table if not exists public.fichaje_avisos_enviados (
  clave text primary key,
  restaurante_id uuid not null,
  user_id uuid not null,
  enviado timestamptz not null default now()
);

alter table public.push_suscripciones enable row level security;
alter table public.fichaje_avisos_enviados enable row level security;
revoke all on public.push_suscripciones, public.fichaje_avisos_enviados from anon, authenticated;
-- Cada persona lee y borra solo las suyas. Guardar se hace por fichaje_push_guardar() (comprueba el restaurante).
-- fichaje_avisos_enviados no tiene ninguna política: solo la usa el servidor.
grant select, delete on public.push_suscripciones to authenticated;
drop policy if exists push_ver on public.push_suscripciones;
create policy push_ver on public.push_suscripciones for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists push_borrar on public.push_suscripciones;
create policy push_borrar on public.push_suscripciones for delete to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.fichaje_push_guardar(p_rid uuid, p_endpoint text, p_p256dh text, p_auth text, p_ua text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.rol_en(p_rid) is null then
    raise exception 'No tienes acceso a este restaurante.' using errcode = '42501';
  end if;
  -- Si el móvil ya estaba apuntado por otra cuenta, pasa a la que acaba de entrar
  insert into public.push_suscripciones (restaurante_id, user_id, endpoint, p256dh, auth, user_agent)
  values (p_rid, auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_ua, 200))
  on conflict (endpoint) do update
    set restaurante_id = excluded.restaurante_id, user_id = excluded.user_id,
        p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
end $$;
revoke execute on function public.fichaje_push_guardar(uuid, text, text, text, text) from public, anon;
grant execute on function public.fichaje_push_guardar(uuid, text, text, text, text) to authenticated;

-- 2. Qué avisos tocan ahora ---------------------------------------------------------
create or replace function public.fichaje_avisos_pendientes(
  p_entrada_antes int default 10,   -- minutos antes del turno para avisar de la entrada
  p_pausa int default 15,           -- duración de la pausa, en minutos
  p_descanso int default 240,       -- minutos seguidos fichado antes de recordar el descanso
  p_exceso int default 10           -- minutos tras el fin del turno para avisar de que sigue fichado
) returns table(restaurante_id uuid, user_id uuid, clave text, titulo text, cuerpo text, url text)
language sql volatile security definer set search_path = public as $$
  with equipo as (
    select distinct s.restaurante_id, s.user_id from public.push_suscripciones s
    where exists (select 1 from public.miembros m
      where m.restaurante_id = s.restaurante_id and m.user_id = s.user_id and m.estado = 'activo')
  ),
  ultimo as (
    select q.restaurante_id, q.user_id, u.id, u.tipo, u.momento, en.id as e_id, en.momento as e_momento
    from equipo q
    cross join lateral (select f.* from public.fichajes_efectivos(q.restaurante_id, q.user_id) f
      where f.momento <= now() order by f.momento desc, f.id desc limit 1) u
    cross join lateral (select f.id, f.momento from public.fichajes_efectivos(q.restaurante_id, q.user_id) f
      where f.tipo = 'entrada' and (f.momento, f.id) <= (u.momento, u.id) order by f.momento desc, f.id desc limit 1) en
    where u.tipo in ('entrada', 'pausa', 'vuelta') and u.momento > now() - interval '3 days'
  ),
  cand as (
    -- Entrada: el turno empieza y aún no ha fichado
    select p.restaurante_id, p.user_id, 'entrada:' || p.id::text as clave,
      case when now() < t.ini then 'Tu turno empieza a las ' else 'Tu turno empezó a las ' end
        || to_char(t.ini at time zone 'Europe/Madrid', 'HH24:MI') as titulo,
      'Todavía no has fichado la entrada.' as cuerpo, '#fichar-marcar' as url
    from equipo q
    join public.jornadas_plan p on p.restaurante_id = q.restaurante_id and p.user_id = q.user_id
    cross join lateral (select (p.fecha + p.inicio) at time zone 'Europe/Madrid' as ini) t
    where p.fecha between ((now() at time zone 'Europe/Madrid')::date - 1) and ((now() at time zone 'Europe/Madrid')::date + 1)
      and now() >= t.ini - make_interval(mins => p_entrada_antes) and now() < t.ini + interval '15 minutes'
      and not exists (select 1 from public.fichajes_efectivos(p.restaurante_id, p.user_id) f
        where f.tipo = 'entrada' and f.momento >= t.ini - interval '2 hours' and f.momento <= now())
    union all
    -- Fin de pausa: se ha pasado de la duración
    select l.restaurante_id, l.user_id, 'pausa:' || l.id::text, 'Tu pausa ya ha terminado',
      'Han pasado más de ' || p_pausa || ' minutos. Ficha la vuelta cuando regreses.', '#fichar-marcar'
    from ultimo l
    where l.tipo = 'pausa' and now() >= l.momento + make_interval(mins => p_pausa) and now() < l.momento + make_interval(mins => p_pausa) + interval '3 hours'
    union all
    -- Descanso: muchas horas seguidas sin pausa
    select l.restaurante_id, l.user_id, 'descanso:' || l.id::text, 'Recuerda tu descanso',
      'Llevas ' || (p_descanso / 60) || ' horas seguidas fichado. Si te toca pausa, ficha «Empezar pausa».', '#fichar-marcar'
    from ultimo l
    left join lateral public.fichaje_turno_de(l.restaurante_id, l.user_id, l.e_momento) t on true
    where l.tipo in ('entrada', 'vuelta')
      and now() >= l.momento + make_interval(mins => p_descanso) and now() < l.momento + make_interval(mins => p_descanso) + interval '90 minutes'
      and (t.fin is null or t.fin > now() + interval '45 minutes')
    union all
    -- Turno excedido: terminó y sigue fichado
    select l.restaurante_id, l.user_id, 'exceso:' || l.e_id::text,
      'Tu turno terminó a las ' || to_char(t.fin at time zone 'Europe/Madrid', 'HH24:MI'),
      'Sigues fichado. Si ya has terminado, ficha la salida.', '#fichar-marcar'
    from ultimo l
    cross join lateral public.fichaje_turno_de(l.restaurante_id, l.user_id, l.e_momento) t
    where t.fin is not null and now() >= t.fin + make_interval(mins => p_exceso) and now() < t.fin + interval '6 hours'
  ),
  nuevos as (
    insert into public.fichaje_avisos_enviados (clave, restaurante_id, user_id)
    select distinct on (c.clave) c.clave, c.restaurante_id, c.user_id from cand c
    on conflict (clave) do nothing
    returning clave
  )
  select c.restaurante_id, c.user_id, c.clave, c.titulo, c.cuerpo, c.url
  from cand c join nuevos n on n.clave = c.clave
$$;

-- 3. Lanzador (pg_cron, cada minuto) -------------------------------------------------
create or replace function public.fichaje_avisos_lanzar() returns void
language plpgsql security definer set search_path = public as $$
declare v_url text; v_sec text; v_envios jsonb;
begin
  delete from public.fichaje_avisos_enviados where enviado < now() - interval '7 days';
  if not exists (select 1 from public.push_suscripciones) then return; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'fichaje_avisos_url';
  select decrypted_secret into v_sec from vault.decrypted_secrets where name = 'fichaje_avisos_secreto';
  if v_url is null or v_sec is null then return; end if;   -- sin configurar: no se marca nada como enviado
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
      'clave', a.clave, 'titulo', a.titulo, 'cuerpo', a.cuerpo, 'url', a.url)), '[]'::jsonb)
    into v_envios
  from public.fichaje_avisos_pendientes() a
  join public.push_suscripciones s on s.restaurante_id = a.restaurante_id and s.user_id = a.user_id;
  if jsonb_array_length(v_envios) = 0 then return; end if;
  perform net.http_post(url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_sec),
    body := jsonb_build_object('envios', v_envios), timeout_milliseconds := 20000);
end $$;

revoke execute on function public.fichaje_avisos_pendientes(int, int, int, int), public.fichaje_avisos_lanzar()
  from public, anon, authenticated;

-- 4. Tarea programada: cada minuto ------------------------------------------------------
-- Necesita las extensiones pg_cron, pg_net y Vault (Database → Extensions). Si no están, este paso se salta.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.unschedule('bbc-fichaje-avisos') where exists (select 1 from cron.job where jobname = 'bbc-fichaje-avisos');
  perform cron.schedule('bbc-fichaje-avisos', '* * * * *', 'select public.fichaje_avisos_lanzar()');
exception when others then
  raise notice 'Programador no disponible: los avisos no saldrán solos. Detalle: %', sqlerrm;
end $$;
