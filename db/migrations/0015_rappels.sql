-- Rappels et SMS d'un appel (story 3.12, plan docs/superpowers/plans/2026-11-20-rappels-et-sms.md,
-- D77 ; mise à jour du 01/12/2026 après la 3.11). Coordonnées chiffrées par la clé serveur (Scaleway
-- Key Manager, texte lié à sa ligne par la donnée associée) :
--   - `booking_tokens.email_kms` : l'adresse saisie pour demander un lien (3.9), le temps de réserver ;
--   - `bookings.contact_kms` : l'adresse, le numéro si la personne a choisi le SMS, la langue.
-- Écrites par le site public sans jamais être relues par lui ; lues par le seul rôle `envoi` au
-- moment d'envoyer ; effacées par la conservation (fonction `erase_expired_contacts`) sans que le
-- rôle `coffre` puisse les lire. La boîte d'envoi ne porte que l'appel et sa séquence.

alter table booking_tokens
  add column email_kms text
  check (email_kms ~ '^[A-Za-z0-9+/]+={0,2}$' and length(email_kms) <= 2000);

alter table bookings
  add column contact_kms text
  check (contact_kms ~ '^[A-Za-z0-9+/]+={0,2}$' and length(contact_kms) <= 2000);

-- Messages d'un appel : l'appel et sa séquence au moment de la programmation (0014 : +1 à chaque
-- déplacement et à l'annulation). L'envoi abandonne un message dont la séquence n'est plus celle de
-- l'appel. Pas de clé étrangère : l'appel peut être effacé avant l'envoi (message abandonné).
alter table outbox add column booking_id uuid;
alter table outbox add column booking_sequence integer check (booking_sequence >= 0);

-- Liste complète des gabarits, reprise de 0011 : une migration ne retire jamais une valeur.
alter table outbox drop constraint outbox_template_check;
alter table outbox add constraint outbox_template_check check (template in (
  'request_notification', 'technical_alert', 'booking_access',
  'booking_reminder_email', 'booking_sms_confirmation', 'booking_sms_reminder'
));

alter table outbox add constraint outbox_booking_shape check (
  (template in ('booking_reminder_email', 'booking_sms_confirmation', 'booking_sms_reminder'))
    = (booking_id is not null and booking_sequence is not null)
  and (booking_id is null or (request_id is null and priority = false))
);
create index outbox_booking_idx on outbox (booking_id) where booking_id is not null;

-- Réservation (0014) remplacée : l'identifiant de l'appel vient de l'application, qui a chiffré
-- `contact_kms` en le liant à cet identifiant avant l'appel à la fonction (aucun appel réseau dans la
-- transaction). Même contrôle du lien d'accès, même insertion, même consommation, même lien de
-- gestion ; `contact_kms` peut être nul (Key Manager absent ou en panne : aucun rappel).
drop function book_slot_as_guest(bytea, timestamptz, timestamptz, timestamptz, text, bytea, bytea);
create function book_slot_as_guest(
  p_id uuid, p_access_hash bytea, p_start timestamptz, p_end timestamptz,
  p_occupied_until timestamptz, p_privacy_version text, p_sealed bytea, p_manage_hash bytea,
  p_contact_kms text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  lien record;
begin
  if p_id is null then
    raise exception 'Identifiant d’appel absent' using errcode = 'check_violation';
  end if;
  select t.id, t.purpose, t.used_at, t.revoked_at, t.expires_at into lien
    from public.booking_tokens as t
   where t.token_hash = p_access_hash
     for update of t;
  if not found or lien.purpose <> 'access' or lien.used_at is not null
     or lien.revoked_at is not null or lien.expires_at <= now() then
    return null;
  end if;
  -- `retention_until` : posée par `bookings_insert_guard` (valeur provisoire ici).
  insert into public.bookings
    (id, access_token_id, starts_at, ends_at, slot, privacy_version, retention_until, sealed,
     contact_kms)
  values
    (p_id, lien.id, p_start, p_end, tstzrange(p_start, p_occupied_until, '[)'),
     p_privacy_version, p_start, p_sealed, p_contact_kms);
  -- Le lien est consommé : l'adresse gardée pour réserver n'a plus d'usage.
  update public.booking_tokens
     set used_at = now(), email_kms = null
   where id = lien.id;
  if not public.issue_manage_token(gen_random_uuid(), p_manage_hash, lien.id) then
    raise exception 'Lien de gestion non créé' using errcode = 'check_violation';
  end if;
  return p_id;
end;
$$;
revoke all on function
  book_slot_as_guest(uuid, bytea, timestamptz, timestamptz, timestamptz, text, bytea, bytea, text)
  from public;

-- Effacement des coordonnées (conservation, rôle `coffre`, qui ne lit jamais ces colonnes ; la date
-- passée est bornée par l'heure de la base : rien ne s'efface en avance) :
--   - appel tenu ou confirmé : 24 heures après sa fin (dernier message passé) ;
--   - appel annulé : à la fin du créneau d'origine, comme son contenu scellé (D78) ;
--   - adresse d'un lien : dès qu'il est consommé, annulé ou expiré.
-- Rend les deux compteurs, sans aucune valeur.
create function erase_expired_contacts(p_now timestamptz)
returns table (contacts integer, link_emails integer)
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  update public.bookings
     set contact_kms = null
   where contact_kms is not null
     and (
       (status in ('cancelled_by_guest', 'cancelled_by_house') and ends_at <= least(p_now, now()))
       or ends_at + interval '24 hours' <= least(p_now, now())
     );
  get diagnostics contacts = row_count;
  update public.booking_tokens
     set email_kms = null
   where email_kms is not null
     and (used_at is not null or revoked_at is not null or expires_at <= least(p_now, now()));
  get diagnostics link_emails = row_count;
  return next;
end;
$$;
revoke all on function erase_expired_contacts(timestamptz) from public;

-- Adresse gardée d'un lien d'accès vivant, chiffrée (rôle `envoi` seulement) : l'identifiant du lien
-- (donnée associée du chiffrement) et le texte chiffré, rien d'autre ; le serveur la déchiffre pour
-- la recopier, liée à l'appel, dans `contact_kms`. Vide si le lien ne vaut plus.
create function link_email_kms(p_hash bytea)
returns table (id uuid, email_kms text)
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select t.id, t.email_kms
    from public.booking_tokens as t
   where t.token_hash = p_hash
     and t.purpose = 'access'
     and t.used_at is null
     and t.revoked_at is null
     and t.expires_at > now()
     and t.email_kms is not null;
$$;
revoke all on function link_email_kms(bytea) from public;

-- Programmation d'un message d'appel (site public à la réservation, coffre au déplacement par Cat).
-- L'appelant ne choisit QUE le gabarit (relecture sécurité du 01/12/2026) : l'heure est calculée ici
-- depuis l'appel (D77 : e-mail la veille à 17 h, heure de Bruxelles ; SMS de rappel deux heures
-- avant ; SMS de confirmation tout de suite, seulement pour un appel qui vient d'être réservé), un
-- message dont l'heure est passée n'est pas programmé, et un même message (appel, séquence,
-- gabarit) ne l'est qu'une fois (index unique). Un appel sans coordonnées chiffrées : rien. Rend
-- vrai si le message est programmé. Ni le site public ni le coffre n'écrivent l'heure d'un message.
create unique index outbox_booking_message_once
  on outbox (booking_id, booking_sequence, template) where booking_id is not null;

create function enqueue_booking_message(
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
begin
  if p_template not in ('booking_reminder_email', 'booking_sms_confirmation', 'booking_sms_reminder') then
    raise exception 'Gabarit d’appel inconnu' using errcode = 'check_violation';
  end if;
  select b.status, b.sequence, b.starts_at, b.created_at, b.contact_kms is not null as joignable
    into appel
    from public.bookings as b
   where b.id = p_booking;
  if not found or appel.status <> 'confirmed' or appel.sequence <> p_sequence then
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
  else
    -- Confirmation : seulement à la réservation (séquence 0, appel créé il y a moins de 10 minutes).
    if appel.sequence <> 0 or appel.created_at < now() - interval '10 minutes' then
      return false;
    end if;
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

-- Annulation (relecture sécurité du 01/12/2026) : les coordonnées n'ont plus d'usage, aucun message
-- ne part après une annulation ; elles s'effacent dans la même instruction, sous tout rôle. Le
-- contenu scellé, que Cat lit encore, suit D78 (fin du créneau d'origine). Un déplacement les garde
-- (même appel, nouveaux rappels).
create function bookings_cancel_erases_contact() returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if new.status in ('cancelled_by_guest', 'cancelled_by_house') then
    new.contact_kms := null;
  end if;
  return new;
end;
$$;
create trigger bookings_cancel_erases_contact
  before update of status on bookings
  for each row execute function bookings_cancel_erases_contact();

-- Lien annulé par une nouvelle demande (3.9, 0011) : son adresse gardée s'efface en même temps.
create or replace function revoke_live_access_links(cible bytea) returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update booking_tokens set revoked_at = now(), email_kms = null
   where email_hmac = cible and purpose = 'access' and used_at is null and revoked_at is null;
$$;
