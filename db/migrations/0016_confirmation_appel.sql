-- E-mails à la personne autour d'un appel (story 3.12 C, D81) : confirmation à la réservation,
-- déplacement, annulation, avec l'invitation d'agenda jointe par l'envoi. Les coordonnées et le lien
-- de gestion restent chiffrés dans `contact_kms` (0015) ; la boîte d'envoi ne porte que l'appel et sa
-- séquence. D81 : à l'annulation, les coordonnées sont gardées le temps d'envoyer l'e-mail
-- d'annulation (retrait de l'invitation, message courtois quand la maison annule), puis effacées par
-- l'envoi lui-même ; au plus tard à la fin du créneau d'origine (`erase_expired_contacts`, D78).

-- Liste complète des gabarits, reprise de 0015 : une migration ne retire jamais une valeur.
alter table outbox drop constraint outbox_template_check;
alter table outbox add constraint outbox_template_check check (template in (
  'request_notification', 'technical_alert', 'booking_access',
  'booking_reminder_email', 'booking_sms_confirmation', 'booking_sms_reminder',
  'booking_confirmation_email', 'booking_moved_email', 'booking_cancelled_email'
));

alter table outbox drop constraint outbox_booking_shape;
alter table outbox add constraint outbox_booking_shape check (
  (template in (
    'booking_reminder_email', 'booking_sms_confirmation', 'booking_sms_reminder',
    'booking_confirmation_email', 'booking_moved_email', 'booking_cancelled_email'
  )) = (booking_id is not null and booking_sequence is not null)
  and (booking_id is null or (request_id is null and priority = false))
);

-- D81 : plus d'effacement à l'instant de l'annulation (0015) ; l'envoi de l'e-mail d'annulation
-- efface les coordonnées, la conservation le fait sinon à la fin du créneau d'origine.
drop trigger bookings_cancel_erases_contact on bookings;
drop function bookings_cancel_erases_contact();

-- Programmation (0015) étendue aux trois e-mails ; l'appelant ne donne toujours que le gabarit :
--   - confirmation : à la réservation seulement (séquence 0, appel créé il y a moins de 10 minutes) ;
--   - déplacement : un appel confirmé déjà déplacé (séquence > 0), tout de suite ;
--   - annulation : un appel annulé (par la personne ou par la maison), tout de suite ;
--   - rappels : comme en 0015 (la veille à 17 h, deux heures avant), appel confirmé.
-- Un message dont l'heure est passée n'est pas programmé ; un même message (appel, séquence,
-- gabarit) ne l'est qu'une fois ; un appel sans coordonnées chiffrées : rien.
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
begin
  if p_template not in (
    'booking_reminder_email', 'booking_sms_confirmation', 'booking_sms_reminder',
    'booking_confirmation_email', 'booking_moved_email', 'booking_cancelled_email'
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
  if (p_template = 'booking_cancelled_email') <> annule
     or (not annule and appel.status <> 'confirmed') then
    raise exception 'Message d’appel refusé' using errcode = 'check_violation';
  end if;
  if not appel.joignable then
    return false;
  end if;
  if p_template = 'booking_reminder_email' then
    heure := ((date(appel.starts_at at time zone 'Europe/Brussels') - 1) + time '17:00')
             at time zone 'Europe/Brussels';
  elsif p_template = 'booking_sms_reminder' then
    heure := appel.starts_at - interval '2 hours';
  elsif p_template in ('booking_sms_confirmation', 'booking_confirmation_email') then
    if appel.sequence <> 0 or appel.created_at < now() - interval '10 minutes' then
      return false;
    end if;
    heure := now();
  elsif p_template = 'booking_moved_email' then
    if appel.sequence = 0 then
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

-- Effacement par l'envoi, après l'e-mail d'annulation (rôle `envoi`) : seulement les coordonnées
-- d'un appel annulé ; rend vrai si elles étaient là. Plus étroit qu'un droit d'écriture sur la
-- colonne.
create function erase_cancelled_contact(p_booking uuid) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  efface integer;
begin
  update public.bookings
     set contact_kms = null
   where id = p_booking
     and status in ('cancelled_by_guest', 'cancelled_by_house')
     and contact_kms is not null;
  get diagnostics efface = row_count;
  return efface = 1;
end;
$$;
revoke all on function erase_cancelled_contact(uuid) from public;
