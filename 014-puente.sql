-- =====================================================================
-- 014 · Puente de impresión y retirada de las correcciones de fichaje
-- Se puede ejecutar más de una vez sin perder datos.
-- Reglas:
--   · El puente no es una cuenta: tiene una clave que solo sirve para coger e informar etiquetas
--     de su restaurante. Aquí se guarda su huella, nunca la clave.
--   · Solo el usuario maestro conecta o quita un puente.
-- =====================================================================

create table if not exists public.puentes (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  nombre text not null default 'Ordenador de la impresora',
  clave_hash text not null unique,
  creado_por uuid not null,
  creado timestamptz not null default now(),
  visto timestamptz,
  estado text
);
create index if not exists puentes_rest on public.puentes (restaurante_id);
alter table public.puentes enable row level security;
revoke all on public.puentes from anon, authenticated;

alter table public.impresiones add column if not exists tomado timestamptz;

create or replace function public.puente_de(p_clave text) returns public.puentes
language sql stable security definer set search_path = public as $$
  select * from public.puentes
  where length(coalesce(p_clave, '')) = 64
    and clave_hash = encode(extensions.digest(convert_to(p_clave, 'UTF8'), 'sha256'), 'hex')
$$;

create or replace function public.puente_crear(p_rid uuid, p_nombre text) returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if not coalesce(public.es_maestro(p_rid), false) then
    raise exception 'Solo el usuario maestro puede conectar el ordenador de la impresora.' using errcode = '42501';
  end if;
  if (select count(*) from public.puentes where restaurante_id = p_rid) >= 5 then
    raise exception 'Ya hay cinco ordenadores conectados. Quita alguno antes.';
  end if;
  v := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.puentes (restaurante_id, nombre, clave_hash, creado_por)
    values (p_rid, coalesce(nullif(left(trim(p_nombre), 40), ''), 'Ordenador de la impresora'),
      encode(extensions.digest(convert_to(v, 'UTF8'), 'sha256'), 'hex'), auth.uid());
  return v;
end $$;

create or replace function public.puentes_lista(p_rid uuid)
returns table (id uuid, nombre text, visto timestamptz, estado text, segundos integer)
language sql stable security definer set search_path = public as $$
  select p.id, p.nombre, p.visto, p.estado, floor(extract(epoch from now() - p.visto))::integer
  from public.puentes p
  where p.restaurante_id = p_rid and public.rol_en(p_rid) is not null
  order by p.creado
$$;

create or replace function public.puente_quitar(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.puentes p where p.id = p_id and coalesce(public.es_maestro(p.restaurante_id), false);
  if not found then raise exception 'No se ha podido quitar.' using errcode = '42501'; end if;
end $$;

-- El puente pide trabajo cada pocos segundos y de paso dice cómo está la impresora
create or replace function public.puente_tomar(p_clave text, p_estado text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.puentes; v_t jsonb;
begin
  v := public.puente_de(p_clave);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'clave'); end if;
  update public.puentes set visto = now(), estado = left(coalesce(p_estado, ''), 30) where id = v.id;
  -- Una etiqueta de hace horas ya no vale: no debe salir de golpe al encender el ordenador
  update public.impresiones set estado = 'error', error = 'Caducada: el puente estaba apagado'
    where restaurante_id = v.restaurante_id and estado = 'pendiente' and creado < now() - interval '2 hours';
  if p_estado is distinct from 'lista' then return jsonb_build_object('ok', true, 'trabajos', '[]'::jsonb); end if;
  with elegidos as (
    select i.id from public.impresiones i
    where i.restaurante_id = v.restaurante_id and i.estado = 'pendiente'
      and (i.tomado is null or i.tomado < now() - interval '2 minutes')
    order by i.id limit 10 for update skip locked
  ), tomados as (
    update public.impresiones i set tomado = now() from elegidos e where i.id = e.id returning i.id, i.datos
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'datos', t.datos) order by t.id), '[]'::jsonb) into v_t from tomados t;
  return jsonb_build_object('ok', true, 'trabajos', v_t);
end $$;

create or replace function public.puente_marcar(p_clave text, p_id bigint, p_ok boolean, p_error text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v public.puentes;
begin
  v := public.puente_de(p_clave);
  if v.id is null then return false; end if;
  update public.impresiones set estado = case when p_ok then 'impresa' else 'error' end,
      error = case when p_ok then null else left(coalesce(p_error, 'Error al imprimir'), 200) end, impreso = now()
    where id = p_id and restaurante_id = v.restaurante_id and estado = 'pendiente';
  return found;
end $$;

revoke all on function public.puente_de(text) from public, anon, authenticated;
revoke all on function public.puente_crear(uuid, text) from public, anon;
revoke all on function public.puentes_lista(uuid) from public, anon;
revoke all on function public.puente_quitar(uuid) from public, anon;
revoke all on function public.puente_tomar(text, text) from public;
revoke all on function public.puente_marcar(text, bigint, boolean, text) from public;
grant execute on function public.puente_crear(uuid, text), public.puentes_lista(uuid), public.puente_quitar(uuid) to authenticated;
grant execute on function public.puente_tomar(text, text), public.puente_marcar(text, bigint, boolean, text) to anon, authenticated;

-- Correcciones de fichaje: retiradas de la app. Se cierran también en la base de datos.
-- (Para recuperarlas basta con volver a dar permiso de ejecución a «authenticated».)
revoke execute on function public.proponer_correccion(uuid, uuid, text, timestamptz, text, bigint) from authenticated;
revoke execute on function public.responder_correccion(bigint, boolean, text) from authenticated;
