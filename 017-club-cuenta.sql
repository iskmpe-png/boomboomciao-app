-- =====================================================================
-- 017 · Club: una sola cuenta por correo y recuperar la tarjeta (después del 013 y 016)
--   · Un correo solo puede tener una tarjeta por restaurante. «ana+1@…» cuenta como «ana@…».
--   · Quien pierde su enlace pide en el restaurante que se la recuperen: el usuario maestro genera
--     un enlace nuevo (el anterior deja de valer) y queda anotado quién y cuándo.
-- Si ya hubiera correos repetidos, el índice no se crea: hay que resolverlos antes.
-- =====================================================================
alter table public.club_socios add column if not exists recuperada timestamptz;
alter table public.club_socios add column if not exists recuperada_por uuid;

create or replace function public.club_correo_base(p text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(lower(trim(coalesce(p, ''))), '\+[^@]*@', '@')
$$;
create unique index if not exists club_socios_correo on public.club_socios (restaurante_id, public.club_correo_base(correo));

create table if not exists public.club_repetidos (
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  t timestamptz not null default now()
);
alter table public.club_repetidos enable row level security;
revoke all on public.club_repetidos from anon, authenticated;

create or replace function public.club_alta(p_rid uuid, p_nombre text, p_correo text, p_movil text, p_nacimiento date,
  p_mayor boolean, p_condiciones boolean, p_acepta_correo boolean, p_acepta_movil boolean, p_acepta_perfil boolean, p_version text, p_origen text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_clave text; v_num integer; v_correo text := lower(trim(coalesce(p_correo, ''))); v_movil text := nullif(regexp_replace(coalesce(p_movil, ''), '[^0-9+]', '', 'g'), '');
begin
  if not exists (select 1 from public.club_config where restaurante_id = p_rid and abierto) then
    return jsonb_build_object('ok', false, 'error', 'El club todavía no está abierto.'); end if;
  if length(trim(coalesce(p_nombre, ''))) not between 2 and 80 then return jsonb_build_object('ok', false, 'error', 'Escribe tu nombre.'); end if;
  if v_correo !~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' or length(v_correo) > 120 then return jsonb_build_object('ok', false, 'error', 'Revisa el correo.'); end if;
  if v_movil is not null and v_movil !~ '^\+?[0-9]{9,15}$' then return jsonb_build_object('ok', false, 'error', 'Revisa el móvil.'); end if;
  if coalesce(p_acepta_movil, false) and v_movil is null then return jsonb_build_object('ok', false, 'error', 'Para recibir mensajes, escribe tu móvil.'); end if;
  if not coalesce(p_mayor, false) or (p_nacimiento is not null and p_nacimiento > (current_date - interval '18 years')) then
    return jsonb_build_object('ok', false, 'error', 'El club es para mayores de 18 años.'); end if;
  if not coalesce(p_condiciones, false) then return jsonb_build_object('ok', false, 'error', 'Hay que aceptar las condiciones.'); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_rid::text, 79));
  delete from public.club_repetidos where t < now() - interval '1 day';
  -- El tope por hora cuenta también los intentos repetidos: así no se puede ir probando correos sin fin
  if (select count(*) from public.club_socios where restaurante_id = p_rid and creado > now() - interval '1 hour')
     + (select count(*) from public.club_repetidos where restaurante_id = p_rid and t > now() - interval '1 hour') >= 40 then
    return jsonb_build_object('ok', false, 'error', 'Hay muchas altas ahora mismo. Prueba dentro de un rato.'); end if;
  if exists (select 1 from public.club_socios where restaurante_id = p_rid and public.club_correo_base(correo) = public.club_correo_base(v_correo)) then
    insert into public.club_repetidos (restaurante_id) values (p_rid);
    return jsonb_build_object('ok', false, 'repetido', true, 'error', 'Ese correo ya tiene tarjeta. Ábrela con el enlace que guardaste o pide en el restaurante que te la recuperen.');
  end if;
  select coalesce(max(numero), 0) + 1 into v_num from public.club_socios where restaurante_id = p_rid;
  v_clave := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.club_socios (restaurante_id, numero, nombre, correo, movil, nacimiento, condiciones, acepta_correo, acepta_movil, acepta_perfil, version_textos, origen, clave_hash)
  values (p_rid, v_num, trim(p_nombre), v_correo, v_movil, p_nacimiento, now(),
    case when p_acepta_correo then now() end, case when p_acepta_movil then now() end, case when p_acepta_perfil then now() end,
    left(coalesce(p_version, ''), 20), case when p_origen in ('mesa','redes','caja','web') then p_origen else 'web' end,
    encode(extensions.digest(convert_to(v_clave, 'UTF8'), 'sha256'), 'hex'));
  return jsonb_build_object('ok', true, 'clave', v_clave, 'numero', v_num);
end $$;

create or replace function public.club_recuperar(p_rid uuid, p_numero integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_clave text := encode(extensions.gen_random_bytes(24), 'hex'); v_nombre text;
begin
  if not coalesce(public.es_maestro(p_rid), false) then
    raise exception 'Solo el usuario maestro recupera tarjetas.' using errcode = '42501'; end if;
  update public.club_socios set clave_hash = encode(extensions.digest(convert_to(v_clave, 'UTF8'), 'sha256'), 'hex'),
      recuperada = now(), recuperada_por = auth.uid()
    where restaurante_id = p_rid and numero = p_numero returning nombre into v_nombre;
  if v_nombre is null then return jsonb_build_object('ok', false, 'error', 'Ese socio ya no existe.'); end if;
  return jsonb_build_object('ok', true, 'clave', v_clave, 'nombre', v_nombre);
end $$;

revoke all on function public.club_recuperar(uuid, integer) from public, anon;
grant execute on function public.club_recuperar(uuid, integer) to authenticated;
