-- Tagesziel: drei Tabellen für die Kalorien-App und lesender Zugriff auf Läufe, Laufplan und Athletenprofil.
-- Einmal im SQL Editor von Supabase ausführen, nach tabellen.sql. Geht etwas schief, wird nichts geändert.

begin;

-- 1. Ziele. Jedes gilt ab einem Datum bis zum nächsten, deshalb ändern sich alte Tage nicht.
create table public.essen_ziele (
  id                 uuid primary key default gen_random_uuid(),
  athlet_id          bigint not null default public.mein_athlet() references public.athleten (id),
  ab                 date not null,
  art                text not null check (art in ('halten', 'abnehmen', 'aufbau', 'wettkampf')),
  beruf              numeric not null check (beruf between 1.2 and 2.4),          -- Aktivitätsstufe der DGE ohne Sport
  kraft_kcal         numeric not null default 250 check (kraft_kcal between 0 and 2000),   -- je Krafttraining
  tempo_prozent      numeric check (tempo_prozent between 0 and 3),               -- nur Abnehmen: % Körpergewicht je Woche
  kcal_plus          numeric check (kcal_plus between 0 and 2000),                -- nur Muskelaufbau: Überschuss am Tag
  eiweiss_je_kg      numeric not null check (eiweiss_je_kg between 0 and 5),
  fett_prozent       numeric not null check (fett_prozent between 0 and 100),
  fett_prozent_hart  numeric check (fett_prozent_hart between 0 and 100),         -- nur Wettkampf: an harten Lauftagen
  zielgewicht_kg     numeric check (zielgewicht_kg between 30 and 300),
  bis                date,
  unique (athlet_id, ab),
  check (art <> 'abnehmen' or tempo_prozent is not null),
  check (art <> 'aufbau' or kcal_plus is not null),
  check (art <> 'wettkampf' or fett_prozent_hart is not null)
);

-- 2. Sport, der weder als Lauf noch als Krafttraining in der Datenbank steht
create table public.essen_sport (
  id         uuid primary key default gen_random_uuid(),
  athlet_id  bigint not null default public.mein_athlet() references public.athleten (id),
  tag        date not null,
  name       text not null check (name <> ''),
  kcal       numeric not null check (kcal > 0)
);
create index on public.essen_sport (athlet_id, tag);

-- 3. Vorlieben, eine Zeile je Person. Der Generator für Mahlzeiten liest sie später.
create table public.essen_vorlieben (
  athlet_id     bigint primary key default public.mein_athlet() references public.athleten (id),
  nicht         text not null default '',             -- was nicht gegessen wird
  gern          text not null default '',
  kochzeit_min  smallint check (kochzeit_min > 0)      -- höchstens so viele Minuten am Herd
);

-- 4. Zugriff: Die App darf alles mit den eigenen Zeilen. Claude und die Sicherung dürfen nur lesen.
alter table public.essen_ziele     enable row level security;
alter table public.essen_sport     enable row level security;
alter table public.essen_vorlieben enable row level security;
revoke all on public.essen_ziele, public.essen_sport, public.essen_vorlieben from anon, authenticated, service_role;
grant select, insert, update, delete on public.essen_ziele, public.essen_sport, public.essen_vorlieben to authenticated;
grant select on public.essen_ziele, public.essen_sport, public.essen_vorlieben to service_role;
create policy eigene on public.essen_ziele for all to authenticated
  using (athlet_id = (select public.mein_athlet())) with check (athlet_id = (select public.mein_athlet()));
create policy eigene on public.essen_sport for all to authenticated
  using (athlet_id = (select public.mein_athlet())) with check (athlet_id = (select public.mein_athlet()));
create policy eigene on public.essen_vorlieben for all to authenticated
  using (athlet_id = (select public.mein_athlet())) with check (athlet_id = (select public.mein_athlet()));

-- 5. Nur lesen, nur die eigenen Zeilen und nur die Spalten, die das Tagesziel braucht.
-- Krafttraining und Gewicht darf die App schon seit der Kraft-App lesen.
grant select (id, geburtsdatum, geschlecht) on public.athleten to authenticated;
grant select (id, athlet_id, beginn, typ, strecke_m, strecke_gezaehlt_m) on public.laeufe to authenticated;
grant select (id, athlet_id, datum, typ, strecke_km, status) on public.einheiten to authenticated;
create policy essen_liest on public.athleten for select to authenticated using (id = (select public.mein_athlet()));
create policy essen_liest on public.laeufe for select to authenticated using (athlet_id = (select public.mein_athlet()));
create policy essen_liest on public.einheiten for select to authenticated using (athlet_id = (select public.mein_athlet()));

commit;

-- Kontrolle: Hier müssen sechs Zeilen stehen, jede mit geschuetzt = true.
-- Bei athleten, einheiten und laeufe steht nur SELECT, bei den drei neuen Tabellen INSERT, SELECT, UPDATE, DELETE.
select c.relname as tabelle, c.relrowsecurity as geschuetzt,
  (select string_agg(distinct privilege_type, ', ' order by privilege_type) from information_schema.column_privileges p
   where p.table_schema = 'public' and p.table_name = c.relname and p.grantee = 'authenticated')
  || case when has_table_privilege('authenticated', c.oid, 'DELETE') then ', DELETE' else '' end as rechte
from pg_class c where c.relnamespace = 'public'::regnamespace
  and c.relname in ('athleten', 'einheiten', 'laeufe', 'essen_ziele', 'essen_sport', 'essen_vorlieben')
order by c.relname;
