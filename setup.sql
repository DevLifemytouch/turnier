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

-- Turnier gelöscht: Spiele mitlöschen
create or replace function public.turnier_drop_matches() returns trigger
language plpgsql set search_path = '' as $$
begin delete from public.turnier_spiele where tid = old.id; return old; end $$;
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
revoke all on public.turnier_liste, public.turnier_spiele, public.turnier_admins from anon, authenticated;
grant select on public.turnier_liste, public.turnier_spiele to anon, authenticated;
grant insert, update, delete on public.turnier_liste, public.turnier_spiele to authenticated;
do $$
declare t text;
begin
  foreach t in array array['turnier_liste', 'turnier_spiele'] loop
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
