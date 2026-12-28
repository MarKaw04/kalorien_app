-- Tagesziel: Tempo in kg pro Woche und Dauer des Krafttrainings statt Zielgewicht, Termin und Prozent.
-- Einmal im SQL Editor von Supabase ausführen, nach ziele.sql. Schon gespeicherte Ziele werden umgerechnet.
-- Geht etwas schief, wird nichts geändert.

begin;

alter table public.essen_ziele
  add column kg_je_woche   numeric check (kg_je_woche between 0 and 2),                     -- nur Abnehmen und Muskelaufbau
  add column kraft_minuten numeric not null default 60 check (kraft_minuten between 0 and 300);

update public.essen_ziele z set kg_je_woche = case art
  when 'abnehmen' then round(tempo_prozent / 100 * (select g.gewicht_kg from public.gewicht g where g.athlet_id = z.athlet_id order by g.datum desc limit 1), 2)
  when 'aufbau' then round(kcal_plus * 7 / 7700, 2) end;

-- Mit den Spalten verschwinden auch die Prüfregeln, die sie nutzen.
alter table public.essen_ziele
  drop column tempo_prozent, drop column kcal_plus, drop column kraft_kcal, drop column zielgewicht_kg, drop column bis,
  add check (art not in ('abnehmen', 'aufbau') or kg_je_woche is not null);

commit;

-- Kontrolle: Hier müssen zwei Zeilen stehen, kg_je_woche und kraft_minuten.
select column_name as neue_spalte from information_schema.columns
where table_schema = 'public' and table_name = 'essen_ziele' and column_name in ('kg_je_woche', 'kraft_minuten') order by 1;
