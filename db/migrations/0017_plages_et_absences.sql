-- Semaine type et absences revérifiées par la base (risque résiduel n° 13, docs/privacy.md §8 ;
-- docs/reservation-appel.md §3.1, §4.3). Jusqu'ici, `bookings_insert_guard` et `bookings_move_guard`
-- (0014) imposaient la durée, la pause, le délai minimal, l'horizon et le plafond du jour, mais pas
-- les plages de Cat : un site public compromis, muni d'un vrai lien, pouvait poser un appel à 3 h ou
-- un jour d'absence. Les deux fonctions sont redéfinies à l'identique (aucune redéfinition depuis
-- 0014), avec deux contrôles de plus, sous tout rôle (coffre et propriétaire compris) :
-- 1. Semaine type : le début est l'un des créneaux que `computeSlots` (src/lib/booking/slots.ts)
--    tire d'une plage de `availability_rules` du jour ISO local (Bruxelles, 1 = lundi … 7 =
--    dimanche) : début de plage + k × pas, où pas = durée + pause des réglages du moment (`step`), et
--    début + durée des réglages ≤ fin de plage (`minute + durationMinutes <= ruleEnd`). Le créneau est
--    reconstruit en heure locale puis converti par PostgreSQL : une heure qui n'existe pas (passage à
--    l'heure d'été) est décalée d'une heure plus tard et une heure qui existe deux fois (retour à
--    l'heure d'hiver) donne la seconde, comme `zonedTimeToUtc` (src/lib/booking/zoned-time.ts).
-- 2. Absences : aucune absence active (`active`, comme `toSlotConfig`, src/lib/booking/config.ts :
--    un jour férié décoché ne bloque pas ; congé et journée bloquée sont toujours actifs) ne couvre la
--    date locale du début (dates incluses).
-- Pour un déplacement, comme les autres bornes, seulement si le créneau change : qualifier, annuler
-- ou effacer le contenu d'un appel ne revérifie rien, et une semaine type ou une absence modifiée
-- après coup ne touche pas les appels déjà posés (bloquer une journée ne les annule pas, §3.1).
-- Pour un déplacement, la durée comptée est celle des réglages, comme `computeSlots` dans
-- `moveBookingLocked` (l'appel garde la sienne, imposée plus haut).
-- Hors périmètre : les heures occupées des agendas externes (Google, story 3.14) ne sont pas en base.
-- Messages sobres, sans aucune valeur (ni date, ni heure).

create or replace function bookings_move_guard() returns trigger
language plpgsql
set search_path = pg_catalog
as $$
declare
  duree integer;
  pause integer;
  horizon integer;
  delai integer;
  plafond integer;
  jour text;
  jour_local date;
  pris integer;
begin
  if new.starts_at = old.starts_at and new.ends_at = old.ends_at and new.slot = old.slot then
    return new;
  end if;
  if old.status <> 'confirmed' or new.status <> 'confirmed' then
    raise exception 'Seul un appel confirmé se déplace' using errcode = 'check_violation';
  end if;
  if old.starts_at <= now() then
    raise exception 'Appel commencé : il ne se déplace plus' using errcode = 'check_violation';
  end if;
  if new.ends_at - new.starts_at <> old.ends_at - old.starts_at then
    raise exception 'La durée d’un appel ne change pas' using errcode = 'check_violation';
  end if;
  select duration_minutes, buffer_minutes, horizon_days, min_notice_minutes, daily_cap
    into duree, pause, horizon, delai, plafond
    from public.booking_settings;
  if not found then
    raise exception 'Réglages des appels absents' using errcode = 'check_violation';
  end if;
  -- Délai minimal, à l'heure de la base (relecture sécurité, troisième passage).
  if new.starts_at < now() + make_interval(mins => delai) then
    raise exception 'Nouveau créneau dans le délai minimal' using errcode = 'check_violation';
  end if;
  if upper(new.slot) - new.ends_at > make_interval(mins => pause) then
    raise exception 'Pause plus longue que celle des réglages' using errcode = 'check_violation';
  end if;
  if new.starts_at > now() + make_interval(days => horizon + 1, hours => 1) then
    raise exception 'Créneau hors de l’horizon de réservation' using errcode = 'check_violation';
  end if;
  -- Semaine type et absences (0017), comme `computeSlots`.
  jour_local := (new.starts_at at time zone 'Europe/Brussels')::date;
  if not exists (
    select 1
      from public.availability_rules as r
     cross join lateral generate_series(
       0, (extract(epoch from (r.end_time - r.start_time))::integer / 60) / (duree + pause)
     ) as k
     where r.weekday = extract(isodow from jour_local)
       and k * (duree + pause) + duree <= extract(epoch from (r.end_time - r.start_time))::integer / 60
       and ((jour_local + r.start_time + make_interval(mins => k * (duree + pause)))
             at time zone 'Europe/Brussels') = new.starts_at
  ) then
    raise exception 'Créneau hors de la semaine type' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.availability_exceptions as a
     where a.active and a.start_date <= jour_local and jour_local <= a.end_date
  ) then
    raise exception 'Créneau pendant une absence' using errcode = 'check_violation';
  end if;
  -- Changement de jour : plafond du nouveau jour, sous le verrou de l'application (même clé que
  -- `bookings_insert_guard`). Le même jour, l'appel garde sa place.
  jour := to_char(new.starts_at at time zone 'Europe/Brussels', 'YYYY-MM-DD');
  if jour <> to_char(old.starts_at at time zone 'Europe/Brussels', 'YYYY-MM-DD') then
    perform pg_advisory_xact_lock(hashtext('maison-triona:appels:' || jour));
    select count(*) into pris from public.bookings as b
     where b.id <> new.id
       and b.status in ('confirmed', 'done', 'no_answer')
       and to_char(b.starts_at at time zone 'Europe/Brussels', 'YYYY-MM-DD') = jour;
    if pris >= plafond then
      raise exception 'Plafond du jour atteint' using errcode = 'check_violation';
    end if;
  end if;
  new.retention_until := ((new.starts_at at time zone 'UTC') + interval '12 months') at time zone 'UTC';
  new.sequence := old.sequence + 1;
  return new;
end;
$$;

create or replace function bookings_insert_guard() returns trigger
language plpgsql
set search_path = pg_catalog
as $$
declare
  reglages record;
  jour text;
  jour_local date;
  pas integer;
  pris integer;
begin
  select duration_minutes, buffer_minutes, min_notice_minutes, horizon_days, daily_cap into reglages
    from public.booking_settings;
  if not found then
    raise exception 'Réglages des appels absents' using errcode = 'check_violation';
  end if;
  if new.status <> 'confirmed' or new.sequence <> 0 then
    raise exception 'Un appel naît confirmé' using errcode = 'check_violation';
  end if;
  if new.ends_at - new.starts_at <> make_interval(mins => reglages.duration_minutes) then
    raise exception 'Durée d’appel hors réglages' using errcode = 'check_violation';
  end if;
  if upper(new.slot) - new.ends_at > make_interval(mins => reglages.buffer_minutes) then
    raise exception 'Pause plus longue que celle des réglages' using errcode = 'check_violation';
  end if;
  if new.starts_at < now() + make_interval(mins => reglages.min_notice_minutes) then
    raise exception 'Créneau dans le délai minimal' using errcode = 'check_violation';
  end if;
  if new.starts_at > now() + make_interval(days => reglages.horizon_days + 1, hours => 1) then
    raise exception 'Créneau hors de l’horizon de réservation' using errcode = 'check_violation';
  end if;
  -- Semaine type et absences (0017), comme `computeSlots`.
  jour_local := (new.starts_at at time zone 'Europe/Brussels')::date;
  pas := reglages.duration_minutes + reglages.buffer_minutes;
  if not exists (
    select 1
      from public.availability_rules as r
     cross join lateral generate_series(
       0, (extract(epoch from (r.end_time - r.start_time))::integer / 60) / pas
     ) as k
     where r.weekday = extract(isodow from jour_local)
       and k * pas + reglages.duration_minutes
           <= extract(epoch from (r.end_time - r.start_time))::integer / 60
       and ((jour_local + r.start_time + make_interval(mins => k * pas))
             at time zone 'Europe/Brussels') = new.starts_at
  ) then
    raise exception 'Créneau hors de la semaine type' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.availability_exceptions as a
     where a.active and a.start_date <= jour_local and jour_local <= a.end_date
  ) then
    raise exception 'Créneau pendant une absence' using errcode = 'check_violation';
  end if;
  -- Plafond du jour à Bruxelles, sous le même verrou consultatif que l'application (même clé que
  -- `bookSlot` et `moveBookingLocked` : 'maison-triona:appels:' || date locale « YYYY-MM-DD » ;
  -- réentrant dans la même transaction).
  jour := to_char(new.starts_at at time zone 'Europe/Brussels', 'YYYY-MM-DD');
  perform pg_advisory_xact_lock(hashtext('maison-triona:appels:' || jour));
  select count(*) into pris from public.bookings as b
   where b.id <> new.id
     and b.status in ('confirmed', 'done', 'no_answer')
     and to_char(b.starts_at at time zone 'Europe/Brussels', 'YYYY-MM-DD') = jour;
  if pris >= reglages.daily_cap then
    raise exception 'Plafond du jour atteint' using errcode = 'check_violation';
  end if;
  new.retention_until := ((new.starts_at at time zone 'UTC') + interval '12 months') at time zone 'UTC';
  return new;
end;
$$;
