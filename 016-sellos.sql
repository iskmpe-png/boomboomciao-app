-- =====================================================================
-- 016 · Sellos y ventajas del club (después del 013)
-- Reglas:
--   · La tarjeta enseña un código que cambia cada minuto: una captura de pantalla caduca.
--   · Sella una persona del equipo (no «consulta»). Como mucho un sello por socio y día.
--   · Las ventajas solo se entregan a quien tiene el sello de hoy, y cada una una sola vez.
--   · El equipo ve el nombre de pila, el número y los sellos; nunca el correo ni el móvil.
--   · Al darse de baja el socio, sus sellos y ventajas se borran con él.
-- =====================================================================
create table if not exists public.club_sellos (
  socio_id uuid not null references public.club_socios(id) on delete cascade,
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  dia date not null,
  creado timestamptz not null default now(),
  por uuid not null,
  primary key (socio_id, dia)
);
create table if not exists public.club_canjes (
  socio_id uuid not null references public.club_socios(id) on delete cascade,
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  tipo text not null check (tipo in ('bienvenida', 'sellos', 'cumple')),
  n integer not null,
  creado timestamptz not null default now(),
  por uuid not null,
  primary key (socio_id, tipo, n)
);
create table if not exists public.club_fallos (
  user_id uuid not null,
  t timestamptz not null default now()
);
create index if not exists club_fallos_quien on public.club_fallos (user_id, t);
alter table public.club_sellos enable row level security;
alter table public.club_canjes enable row level security;
alter table public.club_fallos enable row level security;
revoke all on public.club_sellos, public.club_canjes, public.club_fallos from anon, authenticated;

create or replace function public.club_hoy() returns date
language sql stable set search_path = public as $$ select (now() at time zone 'Europe/Madrid')::date $$;

create or replace function public.club_mac(s public.club_socios, p_franja bigint) returns text
language sql stable set search_path = public as $$
  select encode(extensions.hmac(s.id::text || '|' || p_franja, s.clave_hash, 'sha256'), 'hex')
$$;
create or replace function public.club_cifras(p_mac text) returns text
language sql immutable set search_path = public as $$
  select lpad(((('x' || substr(p_mac, 1, 7))::bit(28)::integer) % 1000000)::text, 6, '0')
$$;

-- Sellos y ventajas disponibles de un socio
create or replace function public.club_estado(s public.club_socios) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_vis integer; v_gast integer; v_hoy date := public.club_hoy(); v_p jsonb := '[]'::jsonb;
begin
  select count(*) into v_vis from public.club_sellos where socio_id = s.id;
  select count(*) into v_gast from public.club_canjes where socio_id = s.id and tipo = 'sellos';
  if not exists (select 1 from public.club_canjes where socio_id = s.id and tipo = 'bienvenida') then
    v_p := v_p || jsonb_build_object('tipo', 'bienvenida', 'texto', 'Café o postre de bienvenida'); end if;
  if v_vis / 8 > v_gast then
    v_p := v_p || jsonb_build_object('tipo', 'sellos', 'texto', 'Invitación por 8 visitas'); end if;
  if s.nacimiento is not null and extract(month from s.nacimiento) = extract(month from v_hoy)
     and not exists (select 1 from public.club_canjes where socio_id = s.id and tipo = 'cumple' and n = extract(year from v_hoy)::integer) then
    v_p := v_p || jsonb_build_object('tipo', 'cumple', 'texto', 'Detalle de cumpleaños'); end if;
  return jsonb_build_object('numero', s.numero, 'nombre', split_part(trim(s.nombre), ' ', 1), 'visitas', v_vis,
    'progreso', case when v_vis / 8 > v_gast then 8 else v_vis % 8 end, 'premios', v_p,
    'hoy', exists (select 1 from public.club_sellos where socio_id = s.id and dia = v_hoy));
end $$;

-- La tarjeta del socio: su estado y el código del momento
create or replace function public.club_tarjeta(p_clave text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.club_socios; v_f bigint := floor(extract(epoch from now()) / 60); v_m text;
begin
  select * into s from public.club_socios where clave_hash = encode(extensions.digest(convert_to(coalesce(p_clave, ''), 'UTF8'), 'sha256'), 'hex');
  if s.id is null then return null; end if;
  v_m := public.club_mac(s, v_f);
  return public.club_estado(s) || jsonb_build_object('qr', 'BBCS1.' || s.numero || '.' || v_f || '.' || substr(v_m, 1, 24), 'codigo', public.club_cifras(v_m));
end $$;

create or replace function public.club_puede_sellar(p_rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.rol_en(p_rid) in ('dueno', 'encargado', 'cocina'), false)
$$;

-- Con el QR (BBCS1…) o con el número de socio y los 6 dígitos
create or replace function public.club_sellar(p_rid uuid, p_numero integer, p_codigo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.club_socios; v_f bigint := floor(extract(epoch from now()) / 60); v_ok boolean := false; v_trozos text[]; v_num integer := p_numero; v_n integer;
begin
  if not public.club_puede_sellar(p_rid) then raise exception 'No tienes permiso para sellar tarjetas.' using errcode = '42501'; end if;
  delete from public.club_fallos where t < now() - interval '1 day';
  if (select count(*) from public.club_fallos where user_id = auth.uid() and t > now() - interval '10 minutes') >= 15 then
    return jsonb_build_object('ok', false, 'error', 'Demasiados intentos fallidos. Espera unos minutos.'); end if;
  if p_codigo ~ '^BBCS1\.[0-9]{1,9}\.[0-9]{1,12}\.[0-9a-f]{24}$' then
    v_trozos := string_to_array(p_codigo, '.');
    v_num := v_trozos[2]::integer;
  end if;
  select * into s from public.club_socios where restaurante_id = p_rid and numero = v_num for update;
  if s.id is not null then
    if v_trozos is not null then
      v_ok := v_trozos[3]::bigint between v_f - 2 and v_f and substr(public.club_mac(s, v_trozos[3]::bigint), 1, 24) = v_trozos[4];
    elsif p_codigo ~ '^[0-9]{6}$' then
      v_ok := exists (select 1 from generate_series(v_f - 2, v_f) g where public.club_cifras(public.club_mac(s, g)) = p_codigo);
    end if;
  end if;
  if not v_ok then
    insert into public.club_fallos (user_id) values (auth.uid());
    return jsonb_build_object('ok', false, 'error', 'El código no vale o ha caducado. Que el socio abra de nuevo su tarjeta.');
  end if;
  insert into public.club_sellos (socio_id, restaurante_id, dia, por) values (s.id, p_rid, public.club_hoy(), auth.uid()) on conflict do nothing;
  get diagnostics v_n = row_count;
  return public.club_estado(s) || jsonb_build_object('ok', true, 'nuevo', v_n = 1);
end $$;

create or replace function public.club_canjear(p_rid uuid, p_numero integer, p_tipo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.club_socios; e jsonb; v_n integer;
begin
  if not public.club_puede_sellar(p_rid) then raise exception 'No tienes permiso para entregar ventajas.' using errcode = '42501'; end if;
  select * into s from public.club_socios where restaurante_id = p_rid and numero = p_numero for update;
  if s.id is null then return jsonb_build_object('ok', false, 'error', 'Ese socio ya no existe.'); end if;
  e := public.club_estado(s);
  if not (e ->> 'hoy')::boolean then return jsonb_build_object('ok', false, 'error', 'Primero hay que sellar la visita de hoy.'); end if;
  if not exists (select 1 from jsonb_array_elements(e -> 'premios') x where x ->> 'tipo' = p_tipo) then
    return e || jsonb_build_object('ok', false, 'error', 'Esa ventaja ya está entregada.'); end if;
  v_n := case p_tipo when 'bienvenida' then 0 when 'cumple' then extract(year from public.club_hoy())::integer
    else (select count(*) + 1 from public.club_canjes where socio_id = s.id and tipo = 'sellos') end;
  insert into public.club_canjes (socio_id, restaurante_id, tipo, n, por) values (s.id, p_rid, p_tipo, v_n, auth.uid());
  return public.club_estado(s) || jsonb_build_object('ok', true);
end $$;

-- Quitar un sello puesto por error: quien lo puso, en 15 minutos (o el maestro, ese día), si no se entregó nada
create or replace function public.club_deshacer(p_rid uuid, p_numero integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.club_socios;
begin
  if not public.club_puede_sellar(p_rid) then raise exception 'No tienes permiso.' using errcode = '42501'; end if;
  select * into s from public.club_socios where restaurante_id = p_rid and numero = p_numero for update;
  if s.id is null then return jsonb_build_object('ok', false, 'error', 'Ese socio ya no existe.'); end if;
  if exists (select 1 from public.club_canjes where socio_id = s.id and (creado at time zone 'Europe/Madrid')::date = public.club_hoy()) then
    return jsonb_build_object('ok', false, 'error', 'Hoy ya se le ha entregado una ventaja: el sello se queda.'); end if;
  delete from public.club_sellos where socio_id = s.id and dia = public.club_hoy()
    and ((por = auth.uid() and creado > now() - interval '15 minutes') or public.es_maestro(p_rid));
  if not found then return jsonb_build_object('ok', false, 'error', 'Ya no se puede quitar. Pídeselo al usuario maestro.'); end if;
  return public.club_estado(s) || jsonb_build_object('ok', true);
end $$;

revoke all on function public.club_mac(public.club_socios, bigint), public.club_cifras(text), public.club_estado(public.club_socios), public.club_hoy() from public, anon, authenticated;
revoke all on function public.club_tarjeta(text), public.club_puede_sellar(uuid), public.club_sellar(uuid, integer, text),
  public.club_canjear(uuid, integer, text), public.club_deshacer(uuid, integer) from public, anon, authenticated;
grant execute on function public.club_tarjeta(text) to anon, authenticated;
grant execute on function public.club_sellar(uuid, integer, text), public.club_canjear(uuid, integer, text), public.club_deshacer(uuid, integer) to authenticated;
