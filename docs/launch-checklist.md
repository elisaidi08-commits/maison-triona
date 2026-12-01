# Checklist de lancement — Maison Triona

> **Statut** : créée en phase 0 (15/10/2026), story **E5-S9**. À cocher avant l'ouverture, **preuve à l'appui** pour chaque case (commande, capture, lien, date).
> **Sources** : `docs/trust-contact-launch.md` §6.3 (socle), complétée par les autres documents de cadrage (cases marquées « + »).
> **Règle** : une case non cochée bloque l'ouverture générale. Les cases « + » ont le même poids que le socle.

---

## 1. Domaine, redirections, indexation
- [ ] Redirections : `www` ↔ domaine nu, `/` → `/fr` (stratégie retenue : `/fr` en `x-default`), anciennes URL éventuelles.
- [ ] `robots.txt` et `sitemap.xml` de **production** (multilingue, alternances FR/EN).
- [ ] Variables de production : `SITE_URL=https://maisontriona.com` (le build échoue sans elle) puis `SITE_INDEXABLE=true` ; vérifier que `maison-triona.vercel.app` redirige en 308 vers le domaine (story 4.3) et que `check:content` passe (il bloque ce build).
- [ ] `noindex` retiré **uniquement** à l'ouverture ; toujours présent sur `/fr/demo`, `/contact/merci`, la 404 et le coffre.
- [ ] + Search Console : domaine vérifié, sitemap soumis (`docs/seo-strategy.md`).
- [ ] + Métadonnées, `canonical`, `hreflang` + `x-default` contrôlés sur chaque page ; données structurées valides (Organization, Service, FAQPage), sans le nom de Cat.

## 2. Sécurité
- [ ] HTTPS forcé, HSTS, CSP, en-têtes de sécurité vérifiés (`curl -sI`, aucune violation dans la console).
- [ ] + Aucun secret dans le dépôt ni l'historique ; variables d'environnement de production complètes.
- [ ] + Coffre : comptes nominatifs, A2F active pour chaque compte, journal d'accès opérationnel, aucun accès partagé.
- [ ] + Préproduction toujours protégée et `noindex` après l'ouverture.

## 3. Contact, coffre, e-mails
- [ ] Soumission de test de bout en bout, **formulaire et rappel** : demande présente et chiffrée dans le coffre, notification minimale reçue par Cat (date et lien vers le coffre, rien d'autre, D06), **aucune donnée dans les logs**. Confirmation au visiteur : seulement si la partie B de la 3.3 est faite (D69), alors reçue sans écho du contenu.
- [ ] + Test sans JavaScript : formulaire envoyé, confirmation affichée.
- [ ] + Simulation de panne d'e-mail : la demande reste dans le coffre, la reprise fonctionne, Sady reçoit l'alerte.
- [ ] + **TEM** (story 3.3) : domaine d'envoi `mail.maisontriona.com` à l'état **`checked`**, enregistrements publiés (SPF `v=spf1 include:_spf.tem.scaleway.com -all`, DKIM de la console, DMARC `p=none` avec une adresse de rapports, MX le nôtre ou `blackhole.tem.scaleway.com.`) ; suivi des ouvertures et des clics **coupé** dans la console (`docs/email-deliverability.md` §2 et §6).
- [ ] + **Clé d'API TEM** (IAM) limitée aux jeux de permissions `TransactionalEmailEmailApiCreate` et `TransactionalEmailEmailReadOnly`, sur le projet de la maison seulement ; pas de restriction par IP (les IP de Vercel ne sont pas fixes).
- [ ] + **Variables de production** de l'envoi posées puis redéploiement : `TEM_SECRET_KEY`, `TEM_PROJECT_ID`, `EMAIL_FROM`, `EMAIL_NOTIFY_TO`, `EMAIL_ALERT_TO`, `ENVOI_DATABASE_URL` (différente des deux autres comptes) et `CRON_SECRET` (32 caractères au moins, sans espace : `openssl rand -hex 32` ; figé au build ; sans lui, le build de production échoue) ; `/api/cron/envoi` répond 200 dans les journaux de Vercel Cron, et pas 204 (envoi coupé) ni 503 (configuration).
- [ ] + **Rôles de la base** appliqués après `npm run db:migrate` : `db/roles/site_public.sql` rejoué (sinon `failed:outbox` à chaque demande), `db/roles/coffre.sql` rejoué (lecture de l'état de la boîte d'envoi, sinon « État de l'envoi indisponible. » sur l'accueil du coffre), `db/roles/envoi.sql`, compte de l'envoi créé (`docs/coffre-cles.md` §3.3).
- [ ] + **Pannes que personne ne voit** (story 3.3) : il n'existe **aucune alerte automatique sur les journaux**, car aucun export des journaux n'est fait (interdit : pas de « log drain », `docs/privacy.md` §1). `[demande] failed:outbox` (Cat n'est pas prévenue de cette demande), `[envoi] failed:db`, `[envoi] failed:config`, `[envoi] failed:run` et une clé de TEM révoquée (chaque envoi refusé, l'alerte à Sady comprise) ne préviennent personne par e-mail. **Signal livré** (3.3, suites C, décision de Sady du 19/11/2026) : l'accueil du coffre affiche, juste après la conservation, l'**état de l'envoi des e-mails**, en comptes seulement : envoi coupé (sans alerte avant l'ouverture) ou configuration incomplète ou invalide (alerte) ; messages en attente depuis plus de 15 minutes (la tâche planifiée ne passe peut-être plus : secret, base de l'envoi, configuration) ; messages en échec ou non délivrés ces 7 derniers jours, notifications et alertes (une clé de TEM révoquée s'y voit) ; demandes de ces 7 derniers jours sans notification (`failed:outbox`, envoi coupé ou mal configuré, plafond du jour). Le bloc ne donne ni la cause ni le code d'erreur : pour le détail, **Sady lit toujours les journaux de Vercel** (filtre `failed:`), à une fréquence à fixer, et à chaque test de bout en bout. À l'ouverture, le bloc doit afficher « Envoi des e-mails : rien à signaler. ».
- [ ] + **Risque accepté, plafond de notifications** (D70, `docs/privacy.md` §8 n° 9) : une seule IP (3 envois valides par 10 minutes, adresses différentes) épuise les 20 notifications du jour en une heure environ ; ensuite, aucune demande n'est notifiée à Cat jusqu'au lendemain (UTC), **urgentes comprises** ; le compte « sans notification » de l'état de l'envoi, sur l'accueil du coffre, le montre, et **une alerte technique part à Sady au premier dépassement du jour** (ajoutée le 19/11/2026, date seulement ; aucune si Upstash ne répond pas comme prévu). À relire avec Cat avant l'ouverture : regarder le coffre chaque jour, même sans e-mail.
- [ ] + **Plafond des demandes de lien** (D72, `docs/privacy.md` §8 n° 10) : `db/migrations/0012` appliquée ; au-delà de 100 demandes par jour UTC, plus aucun lien ne part jusqu'au lendemain, pour personne, et **une alerte technique part à Sady au premier dépassement du jour** (date seulement ; aucune si Upstash ne répond pas comme prévu). Seules les demandes admises par les limites par IP et par adresse comptent dans le plafond (D72, point 6) ; un envoyeur patient (une IP, plus de 33 adresses, environ 5 h 30) ou disposant de plusieurs IP peut encore l'épuiser. Alerte reçue lors des tests de réception (`docs/email-deliverability.md` §5).
- [ ] + **Clé serveur (3.12 B)** : quand le Key Manager chiffrera l'adresse et le numéro d'un appel le temps des envois, remettre dans la politique (FR et EN, section des limites) la phrase sur ces coordonnées lisibles par le serveur jusqu'à 24 heures après l'appel, retirée le 20/11/2026 tant qu'elle ne décrit rien d'installé (D72).
- [ ] SPF / DKIM / DMARC validés ; tests de réception réalisés et consignés avec des **demandes factices**, notification et alerte comprises (`docs/email-deliverability.md` §5).
- [ ] + **Tâche planifiée de l'envoi** (`/api/cron/envoi`, toutes les 5 minutes) : **absente du déploiement actuel** (compte Vercel Hobby, qui refuse cette fréquence) : sans elle, ni reprise, ni rappel de la veille, ni SMS de rappel ne partent. Passer en Vercel Pro (prévu, `docs/architecture.md`) avant l'ouverture.
- [ ] + **E-mails de l'appel** (story 3.12 C, D81) : au premier envoi réel, vérifier que TEM accepte l'invitation jointe (`text/calendar`) et qu'elle s'ouvre comme invitation dans Gmail, Apple Calendrier et Outlook (ajout, mise à jour au déplacement, retrait à l'annulation) ; adresse de l'organisateur (`contact@maisontriona.com`, D47) confirmée ; textes validés par Cat.
- [ ] + **Messages à Cat** (story 3.13, D84) : `0018` appliquée (aucun rôle à rejouer) ; `CAT_SMS_TO` (numéro de Cat, E.164) et `BOOKING_CAT_RECAP=true` posés si Cat les veut ; une réservation de test : e-mail « Nouvel appel » reçu avec l'invitation, qui s'ajoute à l'agenda de Cat sans nom ; déplacement : invitation mise à jour ; annulation : invitation retirée ; SMS reçu ; le lendemain matin, un jour ouvré, un seul récapitulatif. Suppose la tâche `/api/cron/envoi` en place
- [ ] + **Rappels et clé serveur** (story 3.12, D77) : **ordre de mise en production** : migration `0015` appliquée, puis `db/roles/site_public.sql`, `coffre.sql` et `envoi.sql` rejoués **aussitôt** (0015 recrée `book_slot_as_guest` : sans `site_public.sql`, la réservation échoue ; sans `coffre.sql`, le coffre lit encore `contact_kms` par son ancien droit sur toute la table), vérifier `has_column_privilege('coffre', 'bookings', 'contact_kms', 'select') = false`, **avant** de poser `KMS_*` ; clé Scaleway Key Manager en `fr-par` (`aes_256_gcm`, protégée contre la suppression), clé IAM dédiée limitée à cette clé ; **politique de confidentialité complétée avant** de poser `KMS_KEY_ID` et `KMS_SECRET_KEY` (rappel la veille, SMS, coordonnées gardées jusqu'à 24 h après l'appel, `docs/privacy.md` §8 n° 14) ; premier appel réel au Key Manager vérifié (encodage base64 des champs, plan `2026-11-20-rappels-et-sms.md`) ; textes de l'e-mail de la veille validés par Cat ; `BOOKING_SMS_OPT_IN=true` seulement après le DPA de seven, sa réponse sur le STOP et la fusion de la 3.12 C (l'e-mail de confirmation, auquel le SMS renvoie, est désormais codé) ; prévenir aussi dans le formulaire qu'un numéro sans indicatif international ne reçoit pas de SMS.
- [ ] + **SMS** (story 3.12, D71) : compte seven et DPA **au nom de la société** ; journal réglé sur l'effacement immédiat, aucun suivi des liens (`performance_tracking` jamais passé), double authentification imposée, petites recharges (frais d'inactivité après 6 mois sans envoi) ; expéditeur « Triona » enregistré pour la France ; réponses de seven aux questions de `docs/sms-fournisseur.md` §9 consignées ; réception testée dans les cinq pays (nom affiché, numéro court en Belgique, STOP).
- [ ] + Suppression d'une demande testée (y compris la politique de sauvegarde documentée).
- [ ] + **Réservation d'appel** (story 3.10) : `db/migrations/0008` et `0010` appliquées, `db/roles/site_public.sql` et `coffre.sql` rejoués ; réservation de test de bout en bout sur la production (lien créé dans le coffre, réservation, confirmation, fichier .ics ouvert dans Google Agenda, Apple Calendrier et Outlook) ; `BOOKING_SMS_OPT_IN` **absente** tant que le fournisseur SMS n'est pas choisi (case masquée) ; la conservation planifiée inscrit `purged_bookings` et `purged_tokens` au journal.
- [ ] + **Déplacer et annuler un appel** (story 3.11, D78) : `0014` appliquée, rôles rejoués ; essais **à la main par Sady** dans Google Agenda, Apple Calendrier et Outlook : fichier .ics ajouté, puis celui d'un appel déplacé (même UID, `SEQUENCE` plus grande : l'événement est-il remplacé ou dupliqué ?), puis celui d'un appel annulé (`METHOD:CANCEL` : l'événement est-il retiré ?) ; adresse de l'`ORGANIZER` confirmée (D47) ; la conservation planifiée inscrit `purged_cancelled_calls`.
- [ ] + Lien « Situation urgente » : présent **seulement** si Cat l'a validé ; numéros d'urgence vérifiés.

## 4. Contenu et langues
- [ ] FR/EN relus par un humain ; parité des clés vérifiée (`check:i18n`) ; `hreflang` correct.
- [ ] + `check:content` vert : aucun `[CONTENU À FOURNIR PAR CAT]`, aucun brouillon, aucun chiffre ni critère non vérifié.
- [ ] + Aucune promesse médicale ; aucun délai de réponse affiché que Cat ne puisse tenir.
- [ ] + Section partenaires : absente tant qu'aucun accord écrit (phase 2).

## 5. Légal et confidentialité
- [ ] Pages légales **par pays** (mentions légales avec données réelles), politique de confidentialité FR/EN, **déclaration d'accessibilité**.
- [ ] Mention sur les images générées par IA (décision de Cat ; recommandation : pied de page + mentions légales).
- [ ] + DPA signés avec chaque sous-traitant listé dans `docs/privacy.md`.
- [ ] + Avis juridique obtenu : base légale, absence de bandeau, mention IA, « Notre indépendance », vocabulaire réglementé des services.

## 6. Mesure
- [ ] Analytics sans traceurs actif (événements transmis par notre serveur, story 5.2) : compte Plausible, **huit objectifs** créés, `PLAUSIBLE_DOMAIN` posée puis redéploiement (`docs/mesure.md`) ; **pas de bandeau** si aucun traceur.
- [ ] + Événement `Entrée` agrégé, sans identifiant ; pages vues sans paramètres de requête.
- [ ] + **Liens de réservation exclus de la mesure** (story 3.10) : `/<langue>/contact/appel/<jeton>…` n'est jamais compté. Filtre posé par la story 5.2 dans le navigateur et sur le serveur (`src/lib/mesure/evenements.ts`) ; à vérifier dans le tableau de bord après l'ouverture : aucune page de ce type dans « Pages ».

## 7. Qualité
- [ ] Pages 404 et 500 soignées (FR/EN), favicon, image de partage (FR/EN).
- [ ] + Lighthouse ≥ 95 (Perf, A11y, SEO) mobile et desktop, **vidéo comprise** ; INP ≤ 200 ms (données de terrain, dès qu'elles existent).
- [ ] + `docs/a11y-report.md` complet (axe, clavier, VoiceOver, NVDA, zoom 200 %, mobile réel).
- [ ] + Tests utilisateurs réalisés, aucun problème **bloquant** ouvert (`docs/usability-report.md`).
- [ ] + Tous les médias publiés ont le statut « validé Cat » dans `docs/assets-manifest.md`, et aucune référence au moodboard ne subsiste.

## 8. Exploitation
- [ ] Surveillance de disponibilité, alertes (site, coffre, e-mails), sauvegardes, **procédure de restauration testée**.
- [ ] + Personne de garde désignée pour la première semaine (Sady) et procédure en cas de fuite de données (qui prévenir, sous quel délai).

## 9. Lancement en douceur
- [ ] Ouverture à un **cercle restreint** (date, liste, canal de retour).
- [ ] Retours traités ; corrections bloquantes faites.
- [ ] Ouverture générale : `noindex` retiré, sitemap soumis, annonce de bouche-à-oreille.
