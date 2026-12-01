# Analyse d'impact relative à la protection des données (AIPD, article 35 du RGPD)

> **Statut** : brouillon du 06/11/2026, à compléter et valider par Cat **avant l'ouverture**. À revoir à chaque changement important (nouveau traitement, nouvel outil, incident).
> **Périmètre** : les demandes de contact et la réservation d'appel (T1, T2), les échanges qui suivent et la présentation au professionnel choisi (T3, T4). La sélection des professionnels (T5) est à réévaluer avant la première sélection. Les autres traitements du registre présentent un risque faible ; ils sont couverts par les mesures du §5.

## 1. Pourquoi une AIPD

Les lignes directrices européennes sur l'AIPD (WP248 rév. 01) considèrent qu'une analyse est en général nécessaire quand **deux critères** au moins sont réunis. Ici :

| Critère | Ici | Retenu |
|---|---|---|
| Données sensibles (santé) | Le choix « grand âge », le message libre et les échanges de vive voix peuvent révéler l'état de santé d'un parent | **Oui** |
| Personnes vulnérables | Parents âgés, enfants ; demandes souvent faites par un proche | **Oui** |
| Grande échelle | Une maison, une interlocutrice : volume faible `[À ESTIMER : demandes par mois]` | Non |
| Croisement de données, surveillance, décision automatisée, technologie nouvelle | Aucun | Non |

**Conclusion** : deux critères sont réunis ; selon ces lignes directrices, une AIPD est en principe requise. Elle est réalisée avant l'ouverture. Si un risque élevé subsistait après les mesures, l'APD serait consultée avant la mise en œuvre (article 36).

## 2. Description

**Ce que fait la maison** : une famille confie une situation ; la maison trouve la bonne personne, la présente, et veille à ce que tout reste à la hauteur. Le contrat est signé entre la famille et le professionnel ; la maison n'est jamais l'employeur (D40).

**Parcours des données**

1. Le visiteur remplit le formulaire (ou demande un appel). Rien de sensible n'est gardé dans son navigateur.
2. La fonction du site (Netlify, **Ohio, États-Unis**, D83) reçoit la demande, la **chiffre aussitôt avec la clé publique du coffre** (sealed box) et l'enregistre dans la base du coffre (Scaleway, France). Seules les colonnes de tri restent en clair : service, pays, langue, urgence, source, dates, statut. **Aucune adresse de visiteur n'est chiffrée à part ni envoyée** en story 3.3 : la confirmation au visiteur est reportée (D69). Si elle est faite un jour (partie B, seulement si Cat la veut), son adresse serait aussi chiffrée avec une clé serveur le temps des envois, puis effacée après le dernier essai.
3. Un e-mail **sans contenu** prévient Cat (date et lien vers le coffre ; « Prioritaire » dans l'objet si la demande est urgente, D06), par Scaleway TEM (Paris). **Le visiteur ne reçoit aucun e-mail** (confirmation reportée, D69) : la page `/contact/merci` confirme à l'écran, la réponse de Cat sert de confirmation écrite. TEM efface le contenu des messages dès l'acceptation, mais **garde leurs métadonnées tant que le domaine est actif** (expéditeur, destinataire, sujet, IP, statut : l'adresse de Cat, celle de Sady et les sujets, jamais une adresse de visiteur).
4. Cat se connecte au coffre (mot de passe et double authentification) ; la demande est déchiffrée **dans son navigateur**, avec sa clé privée protégée par phrase de passe. Chaque lecture est journalisée.
5. Pour un appel (D57, D77, D81) : l'e-mail, le numéro (si SMS choisi), la langue et le lien de gestion sont aussi chiffrés avec une clé serveur, le temps d'envoyer la confirmation, les rappels (veille, SMS) et, en cas d'annulation, l'e-mail d'annulation ; puis effacés après l'e-mail d'annulation (sinon à la conservation quotidienne qui suit la fin du créneau d'origine) ou 24 à 48 h après l'appel ; risque résiduel : la page de réservation publique utilise la même clé (`docs/privacy.md` §8 n° 14 d).
6. Échanges avec la famille (téléphone, e-mail, rendez-vous), puis présentation d'une ou plusieurs personnes : la maison transmet au professionnel choisi, avec l'accord de la famille, ce qui lui est utile.
7. Au plafond retenu `[À DÉFINIR]`, la demande est effacée automatiquement ; elle subsiste 7 jours dans les sauvegardes, chiffrée.

**Volume, personnes, durée** : `[À ESTIMER avec Cat]` ; voir le registre (T1 à T4).

## 3. Nécessité et proportionnalité

| Principe | Comment il est tenu | Reste à faire |
|---|---|---|
| Finalités déterminées | Répondre, présenter, suivre (registre) | — |
| Minimisation | Aucun champ santé ; « pour qui » facultatif ; message facultatif avec l'aide « Inutile de nous donner des détails médicaux » ; aucune donnée de mineur demandée ; notification à Cat sans contenu ; agenda sans nom | Notes de Cat dans le coffre seulement, courtes, sans diagnostic (T3) `[À PRÉVOIR dans le coffre, story 3.2]` ; trace de l'accord de la famille à chaque présentation (T4) |
| Exactitude | La personne saisit ses données ; Cat les corrige à la demande | — |
| Durées | Effacement automatique au plafond retenu `[À DÉFINIR]` ; coordonnées d'envoi effacées 24 h après l'appel | Durées encore ouvertes (registre) |
| Information | Politique de confidentialité FR et EN, lien près de la case d'accord | — |
| Droits | Procédure et outils du coffre (lecture, export, suppression journalisés) | Exercice à blanc avant l'ouverture |
| Sous-traitants | Contrats de traitement à signer au nom de la société | `sous-traitants.md` |
| Transferts | Prestataires américains ; Google ne doit rien recevoir qui nomme la personne | Vérifier l'invitation d'agenda (story 3.10) |

## 4. Risques pour les personnes

Échelle (proposition à valider) : **négligeable, limitée, importante, maximale**.

### 4.1 Ce qui pourrait arriver

| Événement redouté | Impacts pour les personnes | Sources de risque |
|---|---|---|
| **Accès illégitime** aux demandes ou aux notes | Révélation de l'état de santé ou de la fin de vie d'un parent, d'une situation familiale, de la présence d'enfants ; **révélation de l'absence des propriétaires** (« préparer une résidence avant une arrivée », « un séjour sur la Riviera ») et de leur aisance : risque de cambriolage, de démarchage, d'escroquerie | Compromission d'un compte du coffre ou du poste de Cat ; compromission de l'hébergeur ou d'une fonction pendant le chiffrement ; e-mail ou note gardés hors du coffre ; erreur de destinataire lors d'une présentation ; journal ou lien exposé |
| **Modification non désirée** | Mauvaise personne présentée, mauvais horaire d'appel | Compte compromis ; erreur de saisie |
| **Disparition** | Une famille sans réponse, un appel manqué | Perte de la clé privée du coffre ; panne de la base ; suppression par erreur |
| **Divulgation à l'entourage** | Un proche apprend qu'une demande a été faite (santé d'un parent, garde d'enfants) | « Maison Triona » sur un écran verrouillé (début du SMS, dont l'expéditeur est « Triona », ou un numéro court en Belgique, D71 ; notification d'e-mail) ; invitation dans un agenda familial partagé |
| **Appel ou SMS vers un numéro donné par un tiers** | Le parent apprend la démarche d'un enfant, ou l'inverse | Seule l'adresse e-mail est vérifiée ; le numéro peut appartenir à quelqu'un d'autre |
| **Détournement par le professionnel présenté** | Abus de faiblesse auprès d'un parent âgé ; absence des propriétaires connue d'un tiers | Le professionnel reçoit l'adresse, les habitudes et les absences de la famille |
| **Recoupement** | Une demande « grand âge » rattachée à une personne | Colonnes de tri en clair (service, dates) recoupées avec les journaux de l'hébergeur (IP, heure de l'envoi) |
| **Données réelles dans un outil d'IA** | Demandes ou journaux envoyés à un service hors UE non prévu | Outils d'IA ou d'automatisation utilisés pour la maintenance sur le coffre, la base, les journaux de production ou un fichier de secrets |
| **Téléphone de Cat** | Numéros et historique d'appels des familles copiés ailleurs | Contacts et historique synchronisés dans un nuage personnel (iCloud, Google) |

### 4.2 Évaluation (proposition)

| Événement | Gravité | Vraisemblance avant mesures | Vraisemblance après mesures (§5) |
|---|---|---|---|
| Accès illégitime | **Importante** (santé, sécurité des biens) | Importante | **Limitée** |
| Modification non désirée | Limitée | Limitée | Négligeable |
| Disparition | Limitée | Limitée | Négligeable (copie de la clé hors ligne, sauvegardes) |
| Divulgation à l'entourage | Importante | Limitée | Négligeable (messages neutres) |
| Détournement par un professionnel | Importante | Limitée | Limitée (sélection, transmission au moment utile) |
| Recoupement, outils d'IA, téléphone de Cat | Importante | Limitée | Négligeable (§5) |

## 5. Mesures de sécurité (article 32)

### 5.1 Techniques (prévues par `docs/architecture.md` §6 et §9, `docs/reservation-appel.md`)

- **Chiffrement** : TLS partout (HSTS) ; contenu des demandes chiffré dès réception avec la clé publique du coffre (sealed box), déchiffré seulement dans le navigateur de Cat ; base chiffrée au repos ; clé serveur (Key Manager) limitée à l'e-mail et au numéro des appels (et, si la confirmation au visiteur est faite un jour, D69, à son adresse), effacés après le dernier message ; en story 3.3, aucune adresse de visiteur n'est chiffrée à part ni confiée au fournisseur d'e-mail ; clé privée du coffre jamais côté serveur.
- **Base** : le site public n'a que le droit d'insérer dans la base (la demande, et les quatre colonnes de sa notification dans la boîte d'envoi) ; il ne peut ni lire ni effacer une demande. Pour le premier essai d'envoi, sa fonction emprunte le compte de l'envoi, limité à la boîte d'envoi (`docs/coffre-cles.md` §3.4).
- **Accès** : deux comptes nominatifs (Cat, Sady), créés à la main, inscriptions fermées ; mot de passe et **double authentification obligatoire** (TOTP ; passkey plus tard, avec vérification de l'utilisateur, D67) ; verrouillage après échecs ; sessions courtes ; aucun compte partagé. Mis en place en story 3.2 C (`docs/architecture.md` §6.5) : connexion à la base par un compte distinct de celui du site (rôle `coffre`) ; mots de passe générés (35 caractères) ; 5 essais de mot de passe par 15 minutes et par IP, verrou souple par compte (10 échecs en 15 minutes) et disjoncteur global ; compte verrouillé 15 minutes après 5 codes erronés ; TOTP à enrôler dans les 24 heures ; une seule session par compte, sans IP ni navigateur, 8 heures au plus et 15 minutes d'inactivité.
- **Traçabilité** : journal d'accès au coffre (connexion, lecture, export, gel, suppression, effacements de la conservation et résumé chiffré de chaque passage ; jamais le contenu). Lecture déchiffrée dans le navigateur seulement : ni la clé privée, ni la phrase, ni le texte ne passent par le serveur (story 3.2 D).
- **Minimisation technique** : rien de la demande dans les journaux (identifiant et statut seulement) ; notification sans contenu ; agenda sans nom ; jetons de lien gardés sous forme d'empreinte ; aucun cookie ni traceur sur le site public ; aucun script ni ressource tiers dans le navigateur (`check:third-party`) ; outils de mesure de l'hébergeur (Vercel Web Analytics, Speed Insights) désactivés ; pages du coffre jamais mises en cache ni indexées, avec une politique de sécurité de contenu stricte.
- **Protection des envois** : validation stricte côté serveur, champ piège, limitation de débit par empreinte d'IP et par adresse, taille des envois limitée.
- **Conservation** : effacement quotidien automatique au plafond (tâche planifiée protégée par un secret, story 3.2 D), sauf demande gelée ; effacement à la demande journalisé ; sessions, compteurs de connexion et défis échus effacés par la même tâche ; sauvegardes 7 jours, contenu déjà chiffré ; après une restauration, les effacements intervenus depuis la sauvegarde sont rejoués (`docs/privacy.md` §5).
- **Environnements** : aucune donnée réelle en préproduction, dans le dépôt ni dans l'intégration continue.
- **Continuité** : copie de secours de la clé privée **hors ligne** chez Cat et chez Sady ; procédure de perte de clé (story 3.2) ; boîte d'envoi avec reprises, pour qu'une panne d'e-mail ne fasse perdre aucun contact.

### 5.2 Organisationnelles

- **Règles pour Cat** `[À VALIDER avec Cat]` : ne jamais transférer une demande par e-mail ni la copier hors du coffre ; notes courtes dans le coffre, sans diagnostic ; présentation au professionnel avec l'accord de la famille et seulement ce qui est utile, de préférence de vive voix ; ne jamais laisser de message vocal (D41).
- **Poste et téléphone de Cat** `[À DÉFINIR]` : disque chiffré, verrouillage automatique, système à jour, gestionnaire de mots de passe, application d'authentification sur un appareil personnel.
- **Engagement de confidentialité** écrit de Sady ; à la fin de sa mission : compte supprimé, copie de la clé restituée ou détruite, nouvelle paire de clés.
- **Revue du journal d'accès** par Cat `[À DÉFINIR : fréquence]`.
- **Aucune donnée réelle dans un outil d'IA** ni dans un outil d'automatisation connecté au coffre, à la base ou aux journaux de production.
- **Aucune messagerie grand public** (WhatsApp ou autre) pour parler de la situation d'une famille.
- **Copies hors ligne de la clé** protégées par la phrase de passe, rangée à part.
- **Messages neutres** : SMS et objets d'e-mail sans service ni détail ; SMS **sans lien** (D71 : le fournisseur garde leur texte dans ses journaux) ; première phrase d'un appel neutre, au cas où le numéro appartiendrait à quelqu'un d'autre.
- **Présentation au moment utile** : l'adresse, les habitudes et les absences de la famille ne vont qu'au professionnel retenu, quand il en a besoin.
- **Convention avec chaque professionnel** : confidentialité, usage limité des données transmises, suppression si la famille ne donne pas suite.
- **Contrats de traitement** signés avec chaque sous-traitant ; revue annuelle du dossier.
- **Procédures** : violation de données (Cat et Sady prévenus dans l'heure, D47), exercice des droits (`procedures.md`).

## 6. Risques résiduels connus (repris de `docs/privacy.md` §8 et D57)

1. **L'hébergeur (Netlify, D83) voit la demande en clair** dans la fonction, le temps de la chiffrer ; société américaine, et **fonctions exécutées aux États-Unis (Ohio)** sur l'offre gratuite : la région UE (Paris sur Vercel) est perdue avec le changement d'hébergeur. Chiffrer dans le navigateur casserait le fonctionnement sans JavaScript. Mitigations : aucun journal du contenu, contrat et garanties de transfert `[À CONFIRMER]` ; région UE si l'offre Pro de Netlify est prise un jour. **Risque accru, à revoir avec le juriste.**
2. **Fenêtre de sauvegarde** de 7 jours après un effacement (contenu chiffré).
3. **Confirmation envoyée à une adresse saisie par un inconnu** : sans objet tant que la confirmation au visiteur est reportée (D69). Si elle est faite : texte fixe sans contenu, limites par adresse et par IP.
4. **Clé serveur** : pendant la fenêtre d'envoi, un serveur compromis permettrait de lire l'e-mail et le numéro des appels à venir (et l'adresse de confirmation des demandes, si la confirmation au visiteur est faite un jour, D69).
5. **Liens de réservation dans les journaux** de l'hébergeur : validité de 48 h, annulés à la réservation, accès aux journaux restreint.
6. **Notes et échanges hors du site** (messagerie, téléphone de Cat) : le niveau de protection dépend de leur hébergement et de la discipline (§5.2).
7. **Métadonnées gardées par TEM** : l'adresse de Cat, celle de Sady et le sujet de chaque message restent chez TEM tant que le domaine est actif ; jamais une adresse de visiteur.
8. **Envois au nom du domaine depuis une fonction compromise** : la fonction du formulaire détient la clé de TEM (premier essai d'envoi). Mitigations : clé limitée à l'envoi et à la lecture des e-mails de ce projet, aucune adresse de visiteur dans la boîte d'envoi.
9. **Lien en clair entre un appel et une demande** (story 3.13, rattachement) : l'identifiant de la demande est en clair dans l'appel ; un lecteur de la base relie donc un créneau d'appel (date, heure, statut) au service de la demande, colonne déjà en clair (« Grand âge » laisse deviner une situation proche de la santé). Mis en balance : le service, le pays, la langue et les dates des demandes sont déjà en clair (colonnes de tri), et le créneau de l'appel aussi ; le rattachement n'ajoute ni nom, ni numéro, ni contenu, qui restent scellés. Mitigations : rattachement facultatif, fait par Cat seule (session TOTP, journalisé), remis à nul quand la demande est effacée ; accès à la base restreint. Base légale de T2 toujours `[À VALIDER JURIDIQUEMENT]`.

## 7. Plan d'action avant l'ouverture

| Action | Qui | Échéance |
|---|---|---|
| Choix et contrat de la messagerie de la maison ; règles de notes | Cat, Sady | Avant l'ouverture |
| Poste et téléphone de Cat sécurisés (§5.2) | Cat, Sady | Avant l'ouverture |
| Contrats de traitement signés (`sous-traitants.md`) | Cat | Après l'inscription, avant l'ouverture |
| Clause « données » de la convention avec les professionnels | Cat | Avant la première présentation |
| Notes et trace des présentations dans le coffre | Sady | Story 3.2 |
| Invitation d'agenda sans nom vérifiée | Sady | Story 3.10 |
| Exercice à blanc : violation et demande d'accès | Cat, Sady | Avant l'ouverture |
| Revue de cette AIPD | Cat | Chaque année et à chaque changement |

## 8. Validation

| | |
|---|---|
| Avis des personnes concernées (facultatif) | `[À COMPLÉTER]` : par exemple, l'avis des cinq testeurs (D47) sur la clarté de l'information |
| Décision de Cat (responsable du traitement) | `[À COMPLÉTER]` : traitement mis en œuvre, avec les mesures du §5 et le plan du §7 |
| Date et signature | `[À COMPLÉTER]` |
