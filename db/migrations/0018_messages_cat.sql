-- Messages à Cat autour des appels (options de la story 3.13, D84 ; docs/reservation-appel.md §3.3) :
--   - `cat_call_email` : « Nouvel appel », « Appel déplacé », « Appel annulé », avec l'invitation
--     d'agenda de Cat (UID `<id>-host@`), à chaque réservation, déplacement et annulation ;
--   - `cat_call_sms` : SMS à Cat à chaque nouvel appel (si son numéro est configuré) ;
--   - `cat_morning_recap` : les heures des appels du jour, les jours ouvrés à 8 h (Bruxelles).
-- Numéro 0017 réservé à une autre story (gardes `bookings_insert_guard` et `bookings_move_guard`) :
-- elle ne touche ni la boîte d'envoi ni `enqueue_booking_message`, l'ordre d'application est indifférent.
-- Toujours sans nom (D06) : un jour, une heure, un lien vers le coffre. Ces messages ne lisent aucune
-- coordonnée de la personne : ils ne dépendent pas de la clé serveur.

alter table outbox add column recap_day date;

-- Liste complète des gabarits, reprise de 0016 : une migration ne retire jamais une valeur.
alter table outbox drop constraint outbox_template_check;
alter table outbox add constraint outbox_template_check check (template in (
  'request_notification', 'technical_alert', 'booking_access',
  'booking_reminder_email', 'booking_sms_confirmation', 'booking_sms_reminder',
  'booking_confirmation_email', 'booking_moved_email', 'booking_cancelled_email',
  'cat_call_email', 'cat_call_sms', 'cat_morning_recap'
));

alter table outbox drop constraint outbox_booking_shape;
alter table outbox add constraint outbox_booking_shape check (
  (template in (
    'booking_reminder_email', 'booking_sms_confirmation', 'booking_sms_reminder',
    'booking_confirmation_email', 'booking_moved_email', 'booking_cancelled_email',
    'cat_call_email', 'cat_call_sms'
  )) = (booking_id is not null and booking_sequence is not null)
  and (booking_id is null or (request_id is null and priority = false))
);

-- Le récapitulatif porte son jour (Bruxelles), et lui seul ; un seul par jour.
alter table outbox add constraint outbox_recap_shape check (
  (template = 'cat_morning_recap') = (recap_day is not null)
  and (template <> 'cat_morning_recap' or (request_id is null and booking_id is null))
);
create unique index outbox_recap_once on outbox (recap_day) where template = 'cat_morning_recap';

-- Programmation (0016) étendue aux messages à Cat ; l'appelant ne donne toujours que le gabarit :
--   - `cat_call_email` : à la réservation (séquence 0, appel créé il y a moins de 10 minutes), au
--     déplacement (appel confirmé, séquence > 0) et à l'annulation (appel annulé), tout de suite ;
--   - `cat_call_sms` : à la réservation seulement ;
--   - messages à la personne : comme en 0016 (coordonnées chiffrées exigées).
create or replace function enqueue_booking_message(
  p_id uuid, p_template text, p_booking uuid, p_sequence integer
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  appel record;
  heure timestamptz;
  ajoute integer;
  annule boolean;
  pour_cat boolean;
  vient_de_naitre boolean;
begin
  if p_template not in (
    'booking_reminder_email', 'booking_sms_confirmation', 'booking_sms_reminder',
    'booking_confirmation_email', 'booking_moved_email', 'booking_cancelled_email',
    'cat_call_email', 'cat_call_sms'
  ) then
    raise exception 'Gabarit d’appel inconnu' using errcode = 'check_violation';
  end if;
  select b.status, b.sequence, b.starts_at, b.created_at, b.contact_kms is not null as joignable
    into appel
    from public.bookings as b
   where b.id = p_booking;
  if not found or appel.sequence <> p_sequence then
    raise exception 'Message d’appel refusé' using errcode = 'check_violation';
  end if;
  annule := appel.status in ('cancelled_by_guest', 'cancelled_by_house');
  pour_cat := p_template in ('cat_call_email', 'cat_call_sms');
  vient_de_naitre := appel.sequence = 0 and appel.created_at >= now() - interval '10 minutes';
  -- Statut attendu : annulé pour l'e-mail d'annulation, annulé ou confirmé pour l'e-mail à Cat,
  -- confirmé pour tous les autres.
  if p_template = 'booking_cancelled_email' then
    if not annule then
      raise exception 'Message d’appel refusé' using errcode = 'check_violation';
    end if;
  elsif p_template = 'cat_call_email' then
    if not annule and appel.status <> 'confirmed' then
      raise exception 'Message d’appel refusé' using errcode = 'check_violation';
    end if;
  elsif appel.status <> 'confirmed' then
    raise exception 'Message d’appel refusé' using errcode = 'check_violation';
  end if;
  if not pour_cat and not appel.joignable then
    return false;
  end if;
  if p_template = 'booking_reminder_email' then
    heure := ((date(appel.starts_at at time zone 'Europe/Brussels') - 1) + time '17:00')
             at time zone 'Europe/Brussels';
  elsif p_template = 'booking_sms_reminder' then
    heure := appel.starts_at - interval '2 hours';
  elsif p_template in ('booking_sms_confirmation', 'booking_confirmation_email', 'cat_call_sms') then
    if not vient_de_naitre then
      return false;
    end if;
    heure := now();
  elsif p_template = 'booking_moved_email' then
    if appel.sequence = 0 then
      return false;
    end if;
    heure := now();
  elsif p_template = 'cat_call_email' then
    -- Réservation (qui vient de naître), déplacement (séquence > 0) ou annulation.
    if not annule and appel.sequence = 0 and not vient_de_naitre then
      return false;
    end if;
    heure := now();
  else
    heure := now();
  end if;
  if heure < now() - interval '1 minute' or heure >= appel.starts_at then
    return false;
  end if;
  insert into public.outbox (id, template, booking_id, booking_sequence, next_attempt_at)
  values (p_id, p_template, p_booking, p_sequence, heure)
  on conflict (booking_id, booking_sequence, template) where booking_id is not null do nothing;
  get diagnostics ajoute = row_count;
  return ajoute = 1;
end;
$$;
revoke all on function enqueue_booking_message(uuid, text, uuid, integer) from public;
