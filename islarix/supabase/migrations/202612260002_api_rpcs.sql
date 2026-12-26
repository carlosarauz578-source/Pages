-- ISLARYX second-stage RPCs and durable login throttling.
-- Additive migration: no tables or data are dropped.
begin;

create table if not exists public.login_attempts (
  attempt_key text not null,
  attempted_at bigint not null
);
create index if not exists login_attempts_key_time_idx
  on public.login_attempts (attempt_key, attempted_at);
alter table public.login_attempts enable row level security;
revoke all on table public.login_attempts from anon, authenticated;
grant all on table public.login_attempts to service_role;

create or replace function public.islaryx_login_allowed(p_key text)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  delete from public.login_attempts where attempted_at <= v_now - 900000;
  select count(*) into v_count from public.login_attempts
    where attempt_key = p_key and attempted_at > v_now - 900000;
  if v_count >= 5 then return false; end if;
  insert into public.login_attempts(attempt_key, attempted_at) values (p_key, v_now);
  return true;
end;
$$;

create or replace function public.islaryx_login_failure(p_key text)
returns void
language plpgsql
security invoker
set search_path = public
as $
declare v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000);
begin
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  delete from public.login_attempts where attempted_at <= v_now - 900000;
  insert into public.login_attempts(attempt_key, attempted_at) values (p_key, v_now);
end;
$;

create or replace function public.islaryx_login_success(p_key text)
returns void
language sql
security invoker
set search_path = public
as $$ delete from public.login_attempts where attempt_key = p_key; $$;

create or replace function public.islaryx_create_clan(p_user bigint, p_name text, p_side text)
returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare v_clan bigint;
begin
  if p_side not in ('offensive','defensive') then raise exception 'Bando no válido' using errcode='P0001'; end if;
  if exists(select 1 from public.members where "user"=p_user) then raise exception 'Ya pertenece a un clan' using errcode='P0001'; end if;
  insert into public.clans(name,side) values(p_name,p_side) returning id into v_clan;
  insert into public.members("user",clan,role) values(p_user,v_clan,'leader');
  insert into public.events(clan,"user",what,at) values(v_clan,p_user,'clan creado',floor(extract(epoch from clock_timestamp())*1000)::bigint);
  return v_clan;
exception when unique_violation then raise exception 'Nombre en uso' using errcode='P0001';
end;
$$;

create or replace function public.islaryx_join(p_user bigint, p_clan bigint)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not exists(select 1 from public.clans where id=p_clan) then raise exception 'Clan inexistente' using errcode='P0001'; end if;
  if exists(select 1 from public.members where "user"=p_user) then raise exception 'Ya pertenece a un clan' using errcode='P0001'; end if;
  insert into public.requests("user",clan,kind) values(p_user,p_clan,'join')
  on conflict ("user",clan) do nothing;
end;
$$;

create or replace function public.islaryx_accept_request(p_actor bigint, p_target bigint, p_clan bigint, p_kind text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare v_actor_role text;
begin
  select role into v_actor_role from public.members where "user"=p_actor and clan=p_clan;
  if v_actor_role is null or v_actor_role not in ('commander','leader') then raise exception 'Sin permiso' using errcode='P0001'; end if;
  if not exists(select 1 from public.requests where "user"=p_target and clan=p_clan and kind=p_kind) then
    if p_kind='invite' then raise exception 'No hay invitación' using errcode='P0001';
    else raise exception 'No hay solicitud' using errcode='P0001'; end if;
  end if;
  if exists(select 1 from public.members where "user"=p_target) then raise exception 'Ya pertenece a un clan' using errcode='P0001'; end if;
  insert into public.members("user",clan,role) values(p_target,p_clan,'member');
  delete from public.requests where "user"=p_target;
  insert into public.events(clan,"user",what,at) values(p_clan,p_target,'ingreso',floor(extract(epoch from clock_timestamp())*1000)::bigint);
end;
$$;

create or replace function public.islaryx_expel(p_actor bigint, p_target bigint)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare v_clan bigint; v_actor_role text; v_target_role text;
begin
  select clan,role into v_clan,v_actor_role from public.members where "user"=p_actor;
  if v_actor_role is null or v_actor_role not in ('commander','leader') then raise exception 'Sin permiso' using errcode='P0001'; end if;
  select role into v_target_role from public.members where "user"=p_target and clan=v_clan;
  if v_target_role is null or (case v_actor_role when 'leader' then 4 else 3 end) <=
    (case v_target_role when 'leader' then 4 when 'commander' then 3 when 'specialist' then 2 else 1 end)
    then raise exception 'Sin permiso' using errcode='P0001'; end if;
  delete from public.members where "user"=p_target and clan=v_clan;
  insert into public.events(clan,"user",what,at) values(v_clan,p_target,'expulsado',floor(extract(epoch from clock_timestamp())*1000)::bigint);
end;
$$;

create or replace function public.islaryx_leave(p_user bigint)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare v_clan bigint; v_role text;
begin
  select clan,role into v_clan,v_role from public.members where "user"=p_user;
  if v_role is null then raise exception 'Sin permiso' using errcode='P0001'; end if;
  if v_role='leader' then raise exception 'Transfiere el liderazgo primero' using errcode='P0001'; end if;
  delete from public.members where "user"=p_user and clan=v_clan;
  insert into public.events(clan,"user",what,at) values(v_clan,p_user,'salida',floor(extract(epoch from clock_timestamp())*1000)::bigint);
end;
$$;

create or replace function public.islaryx_set_role(p_actor bigint, p_target bigint, p_role text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare v_clan bigint; v_xp bigint;
begin
  select clan into v_clan from public.members where "user"=p_actor and role='leader';
  if v_clan is null or p_role not in ('member','specialist','commander','leader') or p_target=p_actor
    or not exists(select 1 from public.members where "user"=p_target and clan=v_clan)
    then raise exception 'Cambio no válido' using errcode='P0001'; end if;
  select coalesce(sum(xp),0) into v_xp from public.evidence where "user"=p_target and status='approved';
  if (p_role='specialist' and v_xp<=0) or (p_role in ('commander','leader') and v_xp<300)
    then raise exception 'Faltan méritos verificados' using errcode='P0001'; end if;
  if p_role='leader' then update public.members set role='commander' where "user"=p_actor and clan=v_clan; end if;
  update public.members set role=p_role where "user"=p_target and clan=v_clan;
  insert into public.events(clan,"user",what,at) values(v_clan,p_target,'rol: '||p_role,floor(extract(epoch from clock_timestamp())*1000)::bigint);
end;
$$;

create or replace function public.islaryx_review(p_reviewer bigint, p_evidence bigint, p_approve boolean)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare e public.evidence%rowtype; v_clan bigint;
begin
  if not exists(select 1 from public.users where id=p_reviewer and reviewer=true) then raise exception 'Sin permiso' using errcode='P0001'; end if;
  select * into e from public.evidence where id=p_evidence and status='pending' for update;
  if not found then raise exception 'No encontrada' using errcode='P0001'; end if;
  select clan into v_clan from public.members where "user"=p_reviewer;
  if e."user"=p_reviewer or v_clan=e.clan then raise exception 'Conflicto de interés' using errcode='P0001'; end if;
  update public.evidence set status=case when p_approve then 'approved' else 'rejected' end,
    xp=case when p_approve then case e.type when 'github' then 100 when 'lab' then 50 when 'certification' then 200 when 'challenge' then 75 when 'contribution' then 80 when 'assessment' then 150 else 0 end else 0 end,
    reviewer=p_reviewer,
    season=to_char(now() at time zone 'UTC','YYYY')||'-T'||extract(quarter from now() at time zone 'UTC')::int,
    reviewed_at=floor(extract(epoch from clock_timestamp())*1000)::bigint
    where id=e.id;
  insert into public.events(clan,"user",what,at) values(e.clan,e."user",case when p_approve then 'evidencia aprobada' else 'evidencia rechazada' end,floor(extract(epoch from clock_timestamp())*1000)::bigint);
end;
$$;

create or replace function public.islaryx_rankings(
  p_by text default 'users',
  p_side text default null,
  p_specialty text default null,
  p_season text default null
)
returns table(name text, xp bigint)
language sql
security invoker
set search_path = public
as $
  select case when p_by='clans' then c.name else u.name end::text as name,
         sum(e.xp)::bigint as xp
  from public.evidence e
  join public.clans c on c.id=e.clan
  join public.users u on u.id=e."user"
  where e.status='approved'
    and (p_side is null or c.side=p_side)
    and (p_specialty is null or e.specialty=p_specialty)
    and (p_season is null or e.season=p_season)
  group by case when p_by='clans' then c.id else u.id end,
           case when p_by='clans' then c.name else u.name end
  order by sum(e.xp) desc
  limit 100;
$;

revoke all on function public.islaryx_rankings(text,text,text,text) from public, anon, authenticated;
revoke all on function public.islaryx_login_allowed(text) from public, anon, authenticated;
revoke all on function public.islaryx_login_success(text) from public, anon, authenticated;
revoke all on function public.islaryx_create_clan(bigint,text,text) from public, anon, authenticated;
revoke all on function public.islaryx_join(bigint,bigint) from public, anon, authenticated;
revoke all on function public.islaryx_accept_request(bigint,bigint,bigint,text) from public, anon, authenticated;
revoke all on function public.islaryx_expel(bigint,bigint) from public, anon, authenticated;
revoke all on function public.islaryx_leave(bigint) from public, anon, authenticated;
revoke all on function public.islaryx_set_role(bigint,bigint,text) from public, anon, authenticated;
revoke all on function public.islaryx_review(bigint,bigint,boolean) from public, anon, authenticated;

grant execute on function public.islaryx_rankings(text,text,text,text) to service_role;
grant execute on function public.islaryx_login_allowed(text) to service_role;
grant execute on function public.islaryx_login_success(text) to service_role;
grant execute on function public.islaryx_create_clan(bigint,text,text) to service_role;
grant execute on function public.islaryx_join(bigint,bigint) to service_role;
grant execute on function public.islaryx_accept_request(bigint,bigint,bigint,text) to service_role;
grant execute on function public.islaryx_expel(bigint,bigint) to service_role;
grant execute on function public.islaryx_leave(bigint) to service_role;
grant execute on function public.islaryx_set_role(bigint,bigint,text) to service_role;
grant execute on function public.islaryx_review(bigint,bigint,boolean) to service_role;

commit;
