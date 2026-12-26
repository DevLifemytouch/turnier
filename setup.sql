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

-- Turnier gelöscht: Spiele und Anmeldungen mitlöschen
create or replace function public.turnier_drop_matches() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.turnier_spiele where tid = old.id;
  delete from public.turnier_anmeldungen where tid = old.id;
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
revoke all on public.turnier_liste, public.turnier_spiele, public.turnier_admins, public.turnier_anmeldungen, public.turnier_codes from anon, authenticated;
grant select on public.turnier_liste, public.turnier_spiele, public.turnier_anmeldungen to anon, authenticated;
grant insert, update, delete on public.turnier_liste, public.turnier_spiele, public.turnier_anmeldungen to authenticated;
do $$
declare t text;
begin
  foreach t in array array['turnier_liste', 'turnier_spiele', 'turnier_anmeldungen'] loop
    execute format('drop policy if exists lesen on public.%I', t);
    execute format('drop policy if exists anlegen on public.%I', t);
    execute format('drop policy if exists aendern on public.%I', t);
    execute format('drop policy if exists loeschen on public.%I', t);
    execute format('create policy lesen on public.%I for select to anon, authenticated using (true)', t);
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
drop function if exists public.turnier_anmelden(text, text, text[], boolean);
create or replace function public.turnier_anmelden(p_tid text, p_team text, p_spieler text[], p_solo boolean, p_modi text[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t jsonb; sz int; mx int; nt int; np int; names text[]; low text[]; tm text; d jsonb; md jsonb := '[]';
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
  select array_agg(n order by o) into names from (
    select btrim(left(btrim(regexp_replace(x, '[[:space:][:cntrl:]]+', ' ', 'g')), 40)) as n, o from unnest(p_spieler) with ordinality as u(x, o)
  ) s where n <> '';
  if names is null then raise exception 'Trag deinen Namen ein.'; end if;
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
  if tm is not null and exists (select 1 from public.turnier_anmeldungen where tid = p_tid and lower(data->>'team') = lower(tm)) then
    raise exception 'Diesen Teamnamen gibt es schon.';
  end if;
  select count(*) filter (where data->>'solo' = 'false'), coalesce(sum(jsonb_array_length(data->'players')), 0) into nt, np
    from public.turnier_anmeldungen where tid = p_tid and data ? 'players';
  if not solo and nt >= mx then raise exception 'Für neue Teams ist kein Platz mehr.'; end if;
  if np + cardinality(names) > mx * sz then raise exception 'Dafür sind nicht mehr genug Plätze frei.'; end if;
  d := jsonb_build_object('team', tm, 'players', to_jsonb(names), 'solo', solo, 'modes', md, 'at', floor(extract(epoch from clock_timestamp()) * 1000));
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
revoke execute on function public.turnier_anmelden(text, text, text[], boolean, text[]), public.turnier_abmelden(text, text, text) from public;
grant execute on function public.turnier_anmelden(text, text, text[], boolean, text[]), public.turnier_abmelden(text, text, text) to anon, authenticated;

-- Supabase die neuen Tabellen und Funktionen sofort bekannt machen
notify pgrst, 'reload schema';

select 'Fertig! Tabellen und Anmeldung sind eingerichtet.' as ergebnis;
