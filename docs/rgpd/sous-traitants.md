# Sous-traitants, destinataires et transferts (articles 28 et 44 à 49 du RGPD)

> **Statut** : brouillon du 06/11/2026. Aucun contrat n'est encore signé : ils le seront **au nom de la société, après son inscription** (janvier 2027, D38, D47), avant l'ouverture. Choix des prestataires : D07 (Scaleway), D47 (Vercel Pro, Plausible), D57 (réservation d'appel), D71 (SMS : seven). Détail des options : `docs/trust-contact-launch.md` annexe D, `docs/privacy.md` §7.

## 1. Sous-traitants (ils traitent des données pour le compte de la maison)

| Prestataire | Rôle | Données | Où | Transfert hors UE | Contrat de traitement | Statut |
|---|---|---|---|---|---|---|
| **Netlify, Inc.** (États-Unis) | Hébergement du site, fonctions, tâches planifiées (D83, remplace Vercel) | Demandes en transit le temps du chiffrement ; journaux techniques (24 h au moins, docs Netlify du 01/12/2026) ; liens de réservation dans les journaux | **Fonctions dans l'Ohio (États-Unis)** : le choix d'une région UE est réservé à l'offre Pro (doc consultée le 01/12/2026) ; société américaine | Certification au cadre UE–États-Unis et contrat de traitement pour l'offre gratuite : `[À CONFIRMER]` (pages juridiques de Netlify non lues le 01/12/2026) ; sinon clauses contractuelles types | À signer | Retenu (D83) |
| ~~Vercel Inc.~~ (États-Unis) | Ancien hébergeur (fonctions à Paris, `cdg1`) | — | — | — | Aucun | Écarté le 01/12/2026 (D83 : offre Pro refusée, Hobby interdit l'usage commercial) |
| **Scaleway SAS** (France) | Base du coffre (PostgreSQL gérée), Key Manager, e-mails transactionnels (TEM : ligne suivante) | Demandes et appels chiffrés, colonnes de tri, journal d'accès, boîte d'envoi (sans adresse ni contenu) ; depuis la story 3.12 (actif quand la clé serveur est posée), l'e-mail, le numéro (si SMS choisi) et la langue d'un appel, et l'adresse d'une demande de lien, chiffrés par Key Manager | France | Non | À signer | Retenu (D07) |
| **Scaleway SAS** · Transactional Email (TEM) | Envoi de la notification à Cat et des alertes techniques à Sady (story 3.3 A) ; depuis la story 3.9, e-mail d'accès au visiteur qui demande un lien de réservation ; plus tard, autres messages de la réservation d'appel (D57) | Adresse de Cat et de Sady ; sujet (« Nouvelle demande · Maison Triona », « · Prioritaire » si urgent, « Alerte technique · Maison Triona ») ; texte (date, lien vers le coffre, identifiant technique) ; IP d'envoi ; statut. **Aucune adresse de visiteur** en 3.3 A (confirmation reportée, D69) ; depuis la story 3.9, l'adresse du visiteur qui demande un lien de réservation, avec le sujet « Votre lien personnel · Maison Triona » et un texte qui porte le lien (48 h). Depuis la story 3.13 (options, D84), à Cat : « Nouvel appel », « Appel déplacé », « Appel annulé » (jour, heure, lien `/coffre/appels/<identifiant>`, invitation .ics jointe sans nom), « Vos appels du jour · Maison Triona » (heures seulement). Conservation : contenu effacé dès l'acceptation par le serveur destinataire, ou après 36 h d'échecs temporaires ; **métadonnées (expéditeur, destinataire, sujet, IP, statut) gardées tant que le domaine est actif**, sans réglage possible (annoncé pour 2027) ; aucun pixel, aucune réécriture des liens (page de confidentialité de TEM, publiée le 19/10/2026) | Paris (France) | Non | DPA de Scaleway (`https://www.scaleway.com/en/contracts/`), à signer | Retenu (D07) |
| **Upstash Inc.** (États-Unis) | Limitation de débit des formulaires | Empreinte d'IP (clé changée chaque jour), empreinte de l'adresse e-mail saisie (formulaire, demande de lien), compteurs (24 h au plus) | Région UE ; société américaine | Possible : cadre UE–États-Unis ou clauses types `[À VÉRIFIER à la signature]` | À signer | Proposé |
| **Plausible Insights OÜ** (Estonie) | Mesure d'audience sans cookie | Empreinte quotidienne (IP et navigateur, clé effacée en 24 h), totaux | UE (données en Allemagne `[À VÉRIFIER à la signature]`) | Non | À signer | Retenu (D47) |
| **seven communications GmbH & Co. KG** (Allemagne) · SMS | Confirmation et rappel des appels, seulement si la personne le demande (D57, D71) ; en option (3.13, codé le 01/12/2026, D84, `CAT_SMS_TO`), SMS à Cat à chaque appel réservé : numéro de Cat, jour et heure, **sans nom ni numéro de la personne** | Numéro ; texte du message (« Maison Triona », jour, heure, **ni lien ni service**) ; statut de livraison ; identifiant technique du message de la boîte d'envoi (`foreign_id`, aucune donnée de la personne). Journal réglé sur l'effacement immédiat ; journaux de trafic (expéditeur, destinataire, heure) disponibles 60 jours selon ses conditions (§8) `[À VÉRIFIER : question 1 à seven]` ; opérateurs d'acheminement et fournisseur HLR non publiés `[À DEMANDER]` (`docs/sms-fournisseur.md` §9) | Allemagne (Hetzner) | Non, hors livraison au réseau du destinataire en Suisse et à Monaco (§3) | DPA signé en ligne dans le compte, au nom de la société ; versions 2.1 et 2.3 citées par seven `[À VÉRIFIER]` | Retenu (D71) |
| **Google** (agenda de Cat) | Reçoit les invitations des appels | Titre neutre, heure, lien vers le coffre ; **aucun nom ni coordonnée** (codé le 01/12/2026, D84 : prouvé par les tests d'intégration de l'envoi) `[À REVOIR si la messagerie est chez Google]` | Société américaine | Oui | Seulement avec un **compte professionnel** (Google Workspace et son avenant de traitement) ; un compte personnel n'en offre pas | Proposé (D57) |
| **Messagerie de la maison** (`contact@`, `confidentialite@`) | Échanges avec les familles et les professionnels | Tout ce qui s'écrit par e-mail | `[À DÉFINIR]` (préférer un hébergeur européen) | Selon le choix | À signer | `[À TRANCHER]` |
| **Comptable** | Tenue de la comptabilité | Factures de commissions, données des professionnels | Belgique `[À DÉFINIR]` | Non | Contrat de sous-traitance ou responsable distinct, selon sa mission `[À VALIDER avec le comptable]` | `[À DÉFINIR]` |
| **CMS** (Sanity, après l'ouverture, D45) | Textes publics du site | **Aucune donnée personnelle** | Backend UE (Belgique) | À vérifier au branchement | À signer s'il y a des comptes d'édition | Plus tard |

**Sady (maintenance technique)** : accès au coffre et à une copie de la clé ; engagement de confidentialité écrit.

## 2. Ce que chaque contrat de traitement doit contenir (article 28.3)

À vérifier sur chaque contrat avant la signature, et à noter dans la colonne « Contrat » ci-dessus (date, version, lien vers la copie).

- [ ] L'**objet**, la **durée**, la **nature** et la **finalité** du traitement, les **types de données** et les **catégories de personnes** sont décrits.
- [ ] Le prestataire n'agit **que sur instructions documentées** de la maison, y compris pour les transferts hors UE, et la prévient si une instruction lui paraît contraire au RGPD.
- [ ] Ses personnes sont tenues à la **confidentialité**.
- [ ] Les **mesures de sécurité** sont décrites (article 32).
- [ ] La liste de ses **propres sous-traitants** est fournie, la maison est prévenue de tout changement, avec la possibilité de s'y opposer, et ils sont tenus aux mêmes obligations (article 28.4).
- [ ] Il **aide la maison** à répondre aux demandes des personnes, à assurer la sécurité, à gérer une violation et à réaliser l'AIPD (articles 32 à 36).
- [ ] Il **notifie les violations** sans délai, avec un délai chiffré (24 à 48 h souhaitées).
- [ ] Il **supprime ou restitue** les données à la fin du contrat.
- [ ] Il permet les **audits** ; à défaut, ses rapports ISO 27001 ou SOC 2 sont acceptés comme éléments de preuve.
- [ ] Le **lieu de stockage** et les **transferts** hors UE sont indiqués, avec leur garantie.

## 3. Transferts hors de l'Union européenne

| Vers | Qui | Garantie | À faire |
|---|---|---|---|
| États-Unis | Netlify, Upstash, Google | Cadre de protection des données UE–États-Unis pour les sociétés certifiées ; sinon clauses contractuelles types | Vérifier la certification de chaque société sur la liste officielle du cadre **le jour de la signature** ; noter la date |
| Suisse | Professionnel établi en Suisse (T4) ; opérateur qui livre un SMS à un numéro suisse (D71) | Décision d'adéquation de l'UE pour la Suisse | — |
| Monaco | Opérateur qui livre un SMS à un numéro monégasque (D71) | **Aucune décision d'adéquation** (liste de la Commission à revérifier) ; proposé : article 49.1.b, mesures précontractuelles prises à la demande de la personne | `[À VALIDER par le juriste]` |

La politique de confidentialité le dit aux visiteurs (section « Hors de l'Union européenne »).

## 4. Destinataires qui ne sont pas des sous-traitants

| Destinataire | Rôle | Ce qu'il reçoit | Encadrement |
|---|---|---|---|
| **Professionnel choisi** (indépendant ou maison partenaire) | Responsable distinct de sa relation avec la famille | Ce qui est utile pour rencontrer la famille, avec son accord (T4) | Clause de confidentialité et de protection des données dans la convention `[À RÉDIGER]` |
| **Administration fiscale** | Contrôle | Pièces comptables, sur demande | Obligation légale |
| **Banque** | Paiements des commissions | Coordonnées bancaires des professionnels | Obligation contractuelle et légale |
| **APD** | Autorité de contrôle | Notifications de violation, réponses aux demandes | Obligation légale |
