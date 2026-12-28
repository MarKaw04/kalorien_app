-- Essen: vier Tabellen für die Kalorien-App.
-- Einmal im SQL Editor von Supabase ausführen. Vorhandene Tabellen bleiben unverändert, geht etwas schief, wird nichts angelegt.
-- Voraussetzung ist die Funktion mein_athlet() aus der Kraft-App. Sie sagt, wer angemeldet ist.

begin;

-- 1. Eigene und später gescannte Lebensmittel, Werte je 100 g. Leer heißt: steht nicht auf der Packung.
create table public.essen_lebensmittel (
  id             uuid primary key default gen_random_uuid(),
  athlet_id      bigint not null default public.mein_athlet() references public.athleten (id),
  name           text not null check (name <> ''),
  kcal           numeric not null check (kcal between 0 and 900),
  eiweiss        numeric check (eiweiss between 0 and 100),
  kohlenhydrate  numeric check (kohlenhydrate between 0 and 100),
  fett           numeric check (fett between 0 and 100),
  ballaststoffe  numeric check (ballaststoffe between 0 and 100),
  portion_g      numeric check (portion_g > 0),       -- zum Beispiel ein Riegel
  quelle         text not null default 'eigen' check (quelle in ('eigen', 'open food facts')),
  barcode        text,
  unique (athlet_id, barcode)
);

-- 2. Gerichte
create table public.essen_gerichte (
  id         uuid primary key default gen_random_uuid(),
  athlet_id  bigint not null default public.mein_athlet() references public.athleten (id),
  name       text not null check (name <> ''),
  gewicht_g  numeric check (gewicht_g > 0)            -- nach dem Kochen gewogen, leer heißt Summe der Zutaten
);

-- 3. Zutaten: entweder aus dem Bundeslebensmittelschlüssel (bls) oder ein eigenes Lebensmittel
create table public.essen_zutaten (
  id               uuid primary key default gen_random_uuid(),
  gericht_id       uuid not null references public.essen_gerichte (id) on delete cascade,
  reihenfolge      smallint not null,
  bls              text,
  lebensmittel_id  uuid references public.essen_lebensmittel (id),
  gramm            numeric not null check (gramm > 0),
  check (num_nonnulls(bls, lebensmittel_id) = 1)
);
create index on public.essen_zutaten (gericht_id);
create index on public.essen_zutaten (lebensmittel_id);

-- 4. Einträge mit den Nährwerten der gegessenen Menge. Ändert sich ein Lebensmittel, bleiben alte Tage richtig.
create table public.essen_eintraege (
  id               uuid primary key default gen_random_uuid(),
  athlet_id        bigint not null default public.mein_athlet() references public.athleten (id),
  angelegt         timestamptz not null default now(),
  tag              date not null,
  mahlzeit         text not null check (mahlzeit in ('fruehstueck', 'mittag', 'abend', 'snack')),
  name             text not null check (name <> ''),
  gramm            numeric not null check (gramm > 0),
  kcal             numeric,
  eiweiss          numeric,
  kohlenhydrate    numeric,
  fett             numeric,
  ballaststoffe    numeric,
  -- Woher der Eintrag kommt, nur für „Zuletzt gegessen“
  bls              text,
  lebensmittel_id  uuid references public.essen_lebensmittel (id) on delete set null,
  gericht_id       uuid references public.essen_gerichte (id) on delete set null
);
create index on public.essen_eintraege (athlet_id, tag);
create index on public.essen_eintraege (athlet_id, angelegt);
create index on public.essen_eintraege (lebensmittel_id);
create index on public.essen_eintraege (gericht_id);

-- 5. Ein Gericht mit allen Zutaten speichern: ganz oder gar nicht, auch wenn unterwegs die Verbindung abreißt.
create function public.essen_gericht_speichern(g_id uuid, g_name text, g_gewicht numeric, g_zutaten jsonb) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  insert into public.essen_gerichte (id, name, gewicht_g) values (g_id, g_name, g_gewicht)
    on conflict (id) do update set name = excluded.name, gewicht_g = excluded.gewicht_g;
  delete from public.essen_zutaten where gericht_id = g_id;
  insert into public.essen_zutaten (gericht_id, reihenfolge, bls, lebensmittel_id, gramm)
    select g_id, nr, z ->> 'bls', (z ->> 'lebensmittel_id')::uuid, (z ->> 'gramm')::numeric
    from jsonb_array_elements(g_zutaten) with ordinality as liste (z, nr);
end $$;
revoke all on function public.essen_gericht_speichern(uuid, text, numeric, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.essen_gericht_speichern(uuid, text, numeric, jsonb) to authenticated;

-- 6. Zugriff: Die App darf nach der Anmeldung alles mit den eigenen Zeilen. Claude und die Sicherung dürfen nur lesen.
alter table public.essen_lebensmittel enable row level security;
alter table public.essen_gerichte     enable row level security;
alter table public.essen_zutaten      enable row level security;
alter table public.essen_eintraege    enable row level security;
revoke all on public.essen_lebensmittel, public.essen_gerichte, public.essen_zutaten, public.essen_eintraege
  from anon, authenticated, service_role;
grant select, insert, update, delete on public.essen_lebensmittel, public.essen_gerichte, public.essen_zutaten, public.essen_eintraege
  to authenticated;
grant select on public.essen_lebensmittel, public.essen_gerichte, public.essen_zutaten, public.essen_eintraege to service_role;

create policy eigene on public.essen_lebensmittel for all to authenticated
  using (athlet_id = (select public.mein_athlet())) with check (athlet_id = (select public.mein_athlet()));
create policy eigene on public.essen_gerichte for all to authenticated
  using (athlet_id = (select public.mein_athlet())) with check (athlet_id = (select public.mein_athlet()));
create policy eigene on public.essen_eintraege for all to authenticated
  using (athlet_id = (select public.mein_athlet())) with check (athlet_id = (select public.mein_athlet()));
create policy eigene on public.essen_zutaten for all to authenticated
  using (gericht_id in (select id from public.essen_gerichte))
  with check (gericht_id in (select id from public.essen_gerichte)
    and (lebensmittel_id is null or lebensmittel_id in (select id from public.essen_lebensmittel)));

commit;

-- Kontrolle: Hier müssen vier Zeilen stehen, jede mit geschuetzt = true und DELETE, INSERT, SELECT, UPDATE.
select c.relname as tabelle, c.relrowsecurity as geschuetzt,
  (select string_agg(privilege_type, ', ' order by privilege_type) from information_schema.role_table_grants g
   where g.table_schema = 'public' and g.table_name = c.relname and g.grantee in ('anon', 'authenticated')) as rechte
from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like 'essen\_%'
order by c.relname;
