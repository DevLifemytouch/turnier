-- Turnierleitung: einmal komplett im Supabase SQL Editor ausführen.
-- Mehrfaches Ausführen ist ungefährlich, vorhandene Turniere bleiben erhalten.
-- Alle Namen beginnen mit turnier_, damit nichts mit anderen Apps im selben Projekt kollidiert.

create table if not exists public.turnier_liste (
  id text primary key check (id ~ '^[a-z0-9]{1,40}$'),
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.turnier_spiele (
  tid text not null check (tid ~ '^[a-z0-9]{1,40}$'),
  id text not null check (id ~ '^[a-z0-9-]{1,40}$'),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (tid, id)
);
create index if not exists turnier_spiele_changed on public.turnier_spiele (tid, updated_at);
-- Anmeldungen der Spieler; der geheime Abmelde-Code liegt getrennt und ist für niemanden lesbar
create table if not exists public.turnier_anmeldungen (
  tid text not null check (tid ~ '^[a-z0-9]{1,40}$'),
  id text not null check (id ~ '^[a-z0-9]{1,40}$'),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (tid, id)
);
create table if not exists public.turnier_codes (
  tid text not null,
  id text not null,
  code text not null,
  primary key (tid, id),
  foreign key (tid, id) references public.turnier_anmeldungen (tid, id) on delete cascade
);
-- Öffentlich ist nur, wie viele Plätze belegt sind, nicht wer sich angemeldet hat
create table if not exists public.turnier_stand (
  tid text not null,
  id text not null default 'stand',
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (tid, id)
);
-- Tippspiel: niemand liest diese Tabellen direkt, alles läuft über geprüfte Funktionen
create table if not exists public.turnier_tipper (
  tid text not null,
  id text not null,
  discord text not null,
  code text not null,
  created_at timestamptz not null default now(),
  primary key (tid, id),
  unique (tid, discord)
);
create table if not exists public.turnier_tipps (
  tid text not null,
  tipper text not null,
  match text not null,
  pick text not null,
  ta text not null default '',
  tb text not null default '',
  primary key (tid, tipper, match),
  foreign key (tid, tipper) references public.turnier_tipper (tid, id) on delete cascade
);
create table if not exists public.turnier_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- Zeitstempel bei jeder Änderung
create or replace function public.turnier_touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists touch on public.turnier_liste;
create trigger touch before insert or update on public.turnier_liste for each row execute function public.turnier_touch();
drop trigger if exists touch on public.turnier_spiele;
create trigger touch before insert or update on public.turnier_spiele for each row execute function public.turnier_touch();

drop trigger if exists touch on public.turnier_anmeldungen;
create trigger touch before insert or update on public.turnier_anmeldungen for each row execute function public.turnier_touch();

drop trigger if exists touch on public.turnier_stand;
create trigger touch before insert or update on public.turnier_stand for each row execute function public.turnier_touch();

-- Plätze zählen, sobald sich an den Anmeldungen etwas ändert
create or replace function public.turnier_zaehlen(p_tid text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.turnier_liste where id = p_tid for update;
  if not found then return; end if;
  insert into public.turnier_stand (tid, id, data)
  select p_tid, 'stand', jsonb_build_object(
    'teams', count(*) filter (where data->>'solo' = 'false'),
    'players', coalesce(sum(jsonb_array_length(data->'players')), 0),
    'ok', coalesce(sum(jsonb_array_length(data->'players')) filter (where data->>'ok' = 'true'), 0))
  from public.turnier_anmeldungen where tid = p_tid and data ? 'players'
  on conflict (tid, id) do update set data = excluded.data;
end $$;
create or replace function public.turnier_zaehlen_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.turnier_zaehlen(case when tg_op = 'DELETE' then old.tid else new.tid end);
  return null;
end $$;
drop trigger if exists zaehlen on public.turnier_anmeldungen;
create trigger zaehlen after insert or update or delete on public.turnier_anmeldungen for each row execute function public.turnier_zaehlen_trigger();
revoke execute on function public.turnier_zaehlen(text), public.turnier_zaehlen_trigger() from public, anon, authenticated;

-- Turnier gelöscht: Spiele und Anmeldungen mitlöschen
create or replace function public.turnier_drop_matches() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.turnier_spiele where tid = old.id;
  delete from public.turnier_anmeldungen where tid = old.id;
  delete from public.turnier_stand where tid = old.id;
  delete from public.turnier_tipper where tid = old.id;
  return old;
end $$;
drop trigger if exists drop_matches on public.turnier_liste;
create trigger drop_matches after delete on public.turnier_liste for each row execute function public.turnier_drop_matches();

-- Wer ist Admin?
create or replace function public.turnier_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.turnier_admins where user_id = (select auth.uid()))
$$;
-- Nur hier im SQL Editor nutzbar: select public.turnier_make_admin('mail@beispiel.at');
create or replace function public.turnier_make_admin(mail text) returns text
language plpgsql set search_path = '' as $$
declare u uuid;
begin
  select id into u from auth.users where lower(email) = lower(trim(mail));
  if u is null then raise exception 'Kein Benutzer mit dieser E-Mail. Zuerst unter Authentication > Users anlegen.'; end if;
  insert into public.turnier_admins values (u) on conflict do nothing;
  return trim(mail) || ' ist jetzt Admin.';
end $$;
revoke execute on function public.turnier_make_admin(text) from public, anon, authenticated;
revoke execute on function public.turnier_is_admin() from public;
grant execute on function public.turnier_is_admin() to anon, authenticated;

-- Rechte: alle lesen, nur Admins schreiben
alter table public.turnier_liste enable row level security;
alter table public.turnier_spiele enable row level security;
alter table public.turnier_admins enable row level security;
alter table public.turnier_anmeldungen enable row level security;
alter table public.turnier_codes enable row level security;
alter table public.turnier_stand enable row level security;
alter table public.turnier_tipper enable row level security;
alter table public.turnier_tipps enable row level security;
revoke all on public.turnier_tipper, public.turnier_tipps from anon, authenticated;
revoke execute on function public.turnier_drop_matches() from public, anon, authenticated;
revoke all on public.turnier_liste, public.turnier_spiele, public.turnier_admins, public.turnier_anmeldungen, public.turnier_codes, public.turnier_stand from anon, authenticated;
grant select on public.turnier_liste, public.turnier_spiele, public.turnier_anmeldungen, public.turnier_stand to anon, authenticated;
grant insert, update, delete on public.turnier_liste, public.turnier_spiele, public.turnier_anmeldungen, public.turnier_stand to authenticated;
do $$
declare t text;
begin
  foreach t in array array['turnier_liste', 'turnier_spiele', 'turnier_anmeldungen', 'turnier_stand'] loop
    execute format('drop policy if exists lesen on public.%I', t);
    execute format('drop policy if exists anlegen on public.%I', t);
    execute format('drop policy if exists aendern on public.%I', t);
    execute format('drop policy if exists loeschen on public.%I', t);
    if t = 'turnier_anmeldungen' then
      -- Wer sich angemeldet hat, sehen nur Admins
      execute format('create policy lesen on public.%I for select to authenticated using ((select public.turnier_is_admin()))', t);
    else
      execute format('create policy lesen on public.%I for select to anon, authenticated using (true)', t);
    end if;
    execute format('create policy anlegen on public.%I for insert to authenticated with check ((select public.turnier_is_admin()))', t);
    execute format('create policy aendern on public.%I for update to authenticated using ((select public.turnier_is_admin())) with check ((select public.turnier_is_admin()))', t);
    execute format('create policy loeschen on public.%I for delete to authenticated using ((select public.turnier_is_admin()))', t);
    -- Live-Updates einschalten
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Anmelden: ohne Konto, die Datenbank prüft Plätze und doppelte Namen
create or replace function public.turnier_discord(x text) returns text
language sql immutable set search_path = '' as $$
  select case when d ~ '^[a-z0-9._]{2,32}$' and d not like '%..%' then d end from (select lower(ltrim(btrim(x), '@')) as d) s
$$;
drop function if exists public.turnier_anmelden(text, text, text[], boolean);
drop function if exists public.turnier_anmelden(text, text, text[], boolean, text[]);
create or replace function public.turnier_anmelden(p_tid text, p_team text, p_spieler text[], p_solo boolean, p_modi text[] default '{}', p_discord text[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t jsonb; sz int; mx int; nt int; np int; names text[]; low text[]; dc text[]; tm text; d jsonb; md jsonb := '[]';
  solo boolean := coalesce(p_solo, false);
  v_id text := replace(gen_random_uuid()::text, '-', '');
  v_code text := replace(gen_random_uuid()::text, '-', '');
begin
  select data into t from public.turnier_liste where id = p_tid for update;
  if t is null or t->>'phase' is distinct from 'signup' or t->'signup'->>'open' is distinct from 'true' then
    raise exception 'Die Anmeldung ist geschlossen.';
  end if;
  sz := (t->'signup'->>'size')::int; mx := (t->'signup'->>'max')::int;
  if coalesce(cardinality(p_spieler), 0) not between 1 and 10 then raise exception 'Trag deinen Namen ein.'; end if;
  select array_agg(n order by o), array_agg(public.turnier_discord(y) order by o) into names, dc from (
    select btrim(left(btrim(regexp_replace(x, '[[:space:][:cntrl:]]+', ' ', 'g')), 40)) as n, y, o from unnest(p_spieler, p_discord[1:10]) with ordinality as u(x, y, o)
  ) s where n <> '';
  if names is null then raise exception 'Trag deinen Namen ein.'; end if;
  if array_position(dc, null) is not null then raise exception 'Für jeden Spieler fehlt noch ein gültiger Discord-Name. Lade die Seite neu, falls du kein Feld dafür siehst.'; end if;
  if (select count(distinct x) from unnest(dc) x) < cardinality(dc) then raise exception 'Jeder Spieler braucht seinen eigenen Discord-Namen.'; end if;
  tm := btrim(left(btrim(regexp_replace(coalesce(p_team, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 40));
  if sz = 1 then
    solo := false; tm := names[1];
    if cardinality(names) <> 1 then raise exception 'Hier spielt jeder alleine.'; end if;
  elsif solo then
    tm := null;
    if cardinality(names) <> 1 then raise exception 'Alleine kannst du nur dich selbst anmelden.'; end if;
  else
    if tm = '' then raise exception 'Gebt eurem Team einen Namen.'; end if;
    if cardinality(names) < 2 then raise exception 'Trag deinen Teampartner ein oder kreuz an, dass du alleine spielst.'; end if;
    if cardinality(names) > sz then raise exception 'Ein Team hat höchstens % Spieler.', sz; end if;
  end if;
  -- Lieblingsmodi: nur solche, die der Admin freigegeben hat
  if jsonb_typeof(t->'modes') = 'array' and jsonb_array_length(t->'modes') > 1 then
    select coalesce(jsonb_agg(x order by o), '[]') into md from jsonb_array_elements_text(t->'modes') with ordinality as m(x, o) where x = any (coalesce(p_modi, '{}'));
    if jsonb_array_length(md) = 0 then raise exception 'Wähl mindestens einen Lieblingsmodus.'; end if;
  end if;
  select array_agg(lower(n)) into low from unnest(names) n;
  if (select count(distinct n) from unnest(low) n) < cardinality(low) then raise exception 'Ein Name steht doppelt im Team.'; end if;
  delete from public.turnier_anmeldungen where tid = p_tid and data ? 'gone' and updated_at < now() - interval '1 hour';
  if exists (select 1 from public.turnier_anmeldungen a, jsonb_array_elements_text(a.data->'players') p where a.tid = p_tid and lower(p) = any (low)) then
    raise exception 'Einer dieser Spieler ist schon angemeldet.';
  end if;
  if exists (select 1 from public.turnier_anmeldungen a, jsonb_array_elements_text(a.data->'dc') p where a.tid = p_tid and p = any (dc)) then
    raise exception 'Einer dieser Discord-Namen ist schon angemeldet.';
  end if;
  if tm is not null and exists (select 1 from public.turnier_anmeldungen where tid = p_tid and lower(data->>'team') = lower(tm)) then
    raise exception 'Diesen Teamnamen gibt es schon.';
  end if;
  select count(*) filter (where data->>'solo' = 'false'), coalesce(sum(jsonb_array_length(data->'players')), 0) into nt, np
    from public.turnier_anmeldungen where tid = p_tid and data ? 'players';
  if not solo and nt >= mx then raise exception 'Für neue Teams ist kein Platz mehr.'; end if;
  if np + cardinality(names) > mx * sz then raise exception 'Dafür sind nicht mehr genug Plätze frei.'; end if;
  d := jsonb_build_object('team', tm, 'players', to_jsonb(names), 'dc', to_jsonb(dc), 'solo', solo, 'modes', md, 'ok', false, 'at', floor(extract(epoch from clock_timestamp()) * 1000));
  insert into public.turnier_anmeldungen (tid, id, data) values (p_tid, v_id, d);
  insert into public.turnier_codes values (p_tid, v_id, v_code);
  return jsonb_build_object('id', v_id, 'code', v_code, 'data', d);
end $$;

create or replace function public.turnier_abmelden(p_tid text, p_id text, p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.turnier_liste where id = p_tid and data->>'phase' = 'signup' and data->'signup'->>'open' = 'true' for update) then
    raise exception 'Die Anmeldung ist geschlossen. Melde dich bei der Turnierleitung.';
  end if;
  if not exists (select 1 from public.turnier_codes where tid = p_tid and id = p_id and code = p_code) then
    raise exception 'Diese Anmeldung gehört nicht zu diesem Gerät.';
  end if;
  update public.turnier_anmeldungen set data = '{"gone": true}' where tid = p_tid and id = p_id;
end $$;
-- Eigene Anmeldung ansehen: nur mit dem geheimen Code, den das eigene Gerät gespeichert hat
create or replace function public.turnier_meine(p_tid text, p_ids text[], p_codes text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'data', a.data)), '[]')
  from unnest(p_ids[1:20], p_codes[1:20]) as m(id, code)
  join public.turnier_codes c on c.tid = p_tid and c.id = m.id and c.code = m.code
  join public.turnier_anmeldungen a on a.tid = c.tid and a.id = c.id
$$;
revoke execute on function public.turnier_meine(text, text[], text[]) from public;
grant execute on function public.turnier_meine(text, text[], text[]) to anon, authenticated;
revoke execute on function public.turnier_anmelden(text, text, text[], boolean, text[], text[]), public.turnier_abmelden(text, text, text) from public;
grant execute on function public.turnier_anmelden(text, text, text[], boolean, text[], text[]), public.turnier_abmelden(text, text, text) to anon, authenticated;

-- Tippspiel: mitmachen
create or replace function public.turnier_tipp_los(p_tid text, p_discord text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d text := public.turnier_discord(p_discord); t jsonb;
  v_id text := replace(gen_random_uuid()::text, '-', ''); v_code text := replace(gen_random_uuid()::text, '-', '');
begin
  select data into t from public.turnier_liste where id = p_tid;
  if t is null or t->>'tipp' is distinct from 'true' or t->>'phase' = 'signup' then raise exception 'Bei diesem Turnier gibt es gerade kein Tippspiel.'; end if;
  if d is null then raise exception 'Das ist kein gültiger Discord-Name.'; end if;
  if (select count(*) from public.turnier_tipper where tid = p_tid) >= 2000 then raise exception 'Das Tippspiel ist voll.'; end if;
  insert into public.turnier_tipper (tid, id, discord, code) values (p_tid, v_id, d, v_code) on conflict (tid, discord) do nothing;
  if not found then raise exception 'Dieser Discord-Name tippt schon mit. Warst das nicht du, melde dich bei der Turnierleitung.'; end if;
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;

-- Tipp abgeben: nur solange das Spiel nicht begonnen hat
create or replace function public.turnier_tippen(p_tid text, p_id text, p_code text, p_match text, p_pick text, p_ta text, p_tb text) returns void
language plpgsql security definer set search_path = '' as $$
declare t jsonb; m jsonb;
begin
  if not exists (select 1 from public.turnier_tipper where tid = p_tid and id = p_id and code = p_code) then raise exception 'Du bist nicht mehr beim Tippspiel dabei. Lade die Seite neu.'; end if;
  select data into t from public.turnier_liste where id = p_tid;
  if t->>'tipp' is distinct from 'true' then raise exception 'Das Tippspiel ist ausgeschaltet.'; end if;
  if p_match = '_sieger' then
    if exists (select 1 from public.turnier_spiele where tid = p_tid and (data->>'st' <> 'open' or data->>'tl' = 'true')) then raise exception 'Das Turnier hat schon begonnen.'; end if;
    if not exists (select 1 from jsonb_array_elements(t->'teams') x where x->>'id' = p_pick) then raise exception 'Dieses Team gibt es nicht.'; end if;
  else
    select data into m from public.turnier_spiele where tid = p_tid and id = p_match for share;
    if m is null then raise exception 'Dieses Spiel gibt es nicht.'; end if;
    if m->>'st' <> 'open' or m->>'tl' = 'true' then raise exception 'Das Spiel hat schon begonnen.'; end if;
    if p_pick !~ '^([ab][0-9]?|d)$' then raise exception 'Diesen Tipp gibt es nicht.'; end if;
  end if;
  insert into public.turnier_tipps (tid, tipper, match, pick, ta, tb) values (p_tid, p_id, p_match, p_pick, left(coalesce(p_ta, ''), 40), left(coalesce(p_tb, ''), 40))
    on conflict (tid, tipper, match) do nothing;
  -- Ein abgegebener Tipp ist endgültig
  if not found then raise exception 'Diesen Tipp hast du schon abgegeben. Er lässt sich nicht mehr ändern.'; end if;
end $$;

-- Punkte: richtiger Sieger 2, genaues Ergebnis +1, Turniersieger 5
create or replace function public.turnier_tipp_punkte(p_tid text) returns table (id text, discord text, punkte bigint, richtig bigint, tipps bigint, platz bigint)
language sql stable security definer set search_path = '' as $$
  with l as (select data as t from public.turnier_liste where turnier_liste.id = p_tid),
  s as (
    select sp.id, sp.data as m,
      case when l.t->>'kind' = 'sets' then (select count(*) from jsonb_array_elements(sp.data->'sets') x where (x->>0)::numeric > (x->>1)::numeric) else (sp.data->>'sa')::numeric end as a,
      case when l.t->>'kind' = 'sets' then (select count(*) from jsonb_array_elements(sp.data->'sets') x where (x->>1)::numeric > (x->>0)::numeric) else (sp.data->>'sb')::numeric end as b,
      (l.t->>'kind' = 'sets' or l.t->>'kindId' = 'mc') as genau,
      sp.id = 'k' || ((l.t->>'rounds')::int - 1) || '-0' as finale
    from public.turnier_spiele sp, l where sp.tid = p_tid and sp.data->>'st' = 'done'
  ),
  w as (select *, case when a > b then 'a' when b > a then 'b' else coalesce(m->>'win', 'd') end as seite from s),
  p as (
    select tp.tipper,
      case when tp.match = '_sieger' then (select case when tp.pick = (case w.seite when 'a' then w.m->>'ta' else w.m->>'tb' end) then 5 else 0 end from w where w.finale)
      else (select case when tp.ta <> '' and coalesce(w.m->>'ta', tp.ta) <> tp.ta or tp.tb <> '' and coalesce(w.m->>'tb', tp.tb) <> tp.tb then 0
        when left(tp.pick, 1) <> w.seite then 0 else 2 + case when w.genau and substr(tp.pick, 2) = least(w.a, w.b)::text then 1 else 0 end end from w where w.id = tp.match) end as pkt
    from public.turnier_tipps tp where tp.tid = p_tid
  ),
  g as (
    select t.id, t.discord, coalesce(sum(p.pkt), 0)::bigint as punkte, count(*) filter (where p.pkt > 0) as richtig, count(p.tipper) as tipps
    from public.turnier_tipper t left join p on p.tipper = t.id where t.tid = p_tid group by t.id, t.discord
  )
  select g.id, g.discord, g.punkte, g.richtig, g.tipps, rank() over (order by g.punkte desc, g.richtig desc) from g
$$;

-- Öffentliche Rangliste mit gekürzten Namen, dazu die eigenen Tipps
create or replace function public.turnier_tipp_stand(p_tid text, p_id text, p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with ich as (select * from public.turnier_tipper where tid = p_tid and id = p_id and code = p_code),
  r as materialized (select * from public.turnier_tipp_punkte(p_tid))
  select jsonb_build_object(
    'n', (select count(*) from r),
    'me', (select jsonb_build_object('discord', ich.discord, 'tips', coalesce((select jsonb_object_agg(match, jsonb_build_object('p', pick, 'ta', ta, 'tb', tb)) from public.turnier_tipps where tid = p_tid and tipper = ich.id), '{}')) from ich),
    'rang', (select coalesce(jsonb_agg(jsonb_build_object('platz', q.platz, 'punkte', q.punkte, 'richtig', q.richtig, 'ich', q.ich, 'name', case when q.ich then q.discord else left(q.discord, 2) || '•••' end) order by q.platz, q.ich desc, q.id), '[]')
      from (select r.*, r.id in (select id from ich) as ich, row_number() over (order by r.platz, r.id) as nr from r) q where q.nr <= 20 or q.ich))
$$;

create or replace function public.turnier_tipp_admin(p_tid text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.turnier_is_admin() then raise exception using errcode = '42501', message = 'Nur für Admins.'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(r) order by r.platz, r.discord), '[]') from public.turnier_tipp_punkte(p_tid) r);
end $$;
create or replace function public.turnier_tipp_weg(p_tid text, p_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.turnier_is_admin() then raise exception using errcode = '42501', message = 'Nur für Admins.'; end if;
  delete from public.turnier_tipper where tid = p_tid and id = p_id;
end $$;
revoke execute on function public.turnier_tipp_punkte(text), public.turnier_tipp_los(text, text), public.turnier_tippen(text, text, text, text, text, text, text), public.turnier_tipp_stand(text, text, text), public.turnier_tipp_admin(text), public.turnier_tipp_weg(text, text) from public, anon, authenticated;
grant execute on function public.turnier_tipp_los(text, text), public.turnier_tippen(text, text, text, text, text, text, text), public.turnier_tipp_stand(text, text, text) to anon, authenticated;
grant execute on function public.turnier_tipp_admin(text), public.turnier_tipp_weg(text, text) to authenticated;

-- Stand für schon vorhandene Turniere berechnen
select public.turnier_zaehlen(id) from public.turnier_liste where data->>'phase' = 'signup';

-- Supabase die neuen Tabellen und Funktionen sofort bekannt machen
notify pgrst, 'reload schema';

select 'Fertig! Tabellen und Anmeldung sind eingerichtet.' as ergebnis;
