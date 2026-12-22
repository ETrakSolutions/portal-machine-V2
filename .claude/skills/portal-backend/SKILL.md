---
name: portal-backend
description: "Backend Apps Script du Portal Machine V2 (apps-script/Code.gs, fichier API.gs dans l'éditeur Google) — modèle de sécurité, actions serveur, redéploiement pas à pas, propriétés du script et secrets. Utiliser dès qu'on touche au serveur du portail — modifier ou redéployer le script, nouvelle version, Code.gs, API.gs, doPost, Script Properties, NIP, clé ou jeton, super admin, compte protégé, authorized_users_v2, prix servis par le serveur (getprices, publier_prix), inventaire Epicor, cédule des techniciens ProgressionLive (getcedule), clé ProgressionLive à changer, rôle qui voit ou ne voit pas quelque chose, fuite de données, sécurité du portail. Aussi quand une page du portail n'affiche plus les prix ou la cédule, ou quand il faut ajouter une action serveur. Couvre les bancs de test Node du backend et l'ordre de mise en ligne serveur → données → pages."
---

# Portal Machine V2 — Backend Apps Script

Le portail est un site statique public (GitHub Pages, dépôt **public**). Tout ce qui doit
rester privé — comptes, prix, inventaire, cédule — passe par le script Google
**« Portal Machine API »**, propriété de `etrak.portail@gmail.com`, exécuté « en tant que
moi ». Ce skill décrit ce script et la façon de le changer sans casser le portail en
ligne. Pour les données machines et le kit, voir `portal-machine-db` ; pour pousser les
pages, `portal-deploy`.

- Source : `apps-script/Code.gs` (CRLF). **Dans l'éditeur Google, le même code s'appelle `API.gs`.**
- URL du Web App : dans `js/config.js` (`PORTAL_API_URL`). Elle ne change jamais.
- Éditeur : `https://script.google.com/u/1/home/projects/18fXdjPV2m2P6oaKJ_05iOkPPKuGRmilDyzMrpk72rcOwgmz48IG4uuki/edit?authuser=etrak.portail@gmail.com`
- Seul Jacquot colle et redéploie (console Google). Claude prépare, teste, guide.

## Le principe qui gouverne tout

**Le serveur fait foi ; la page n'est jamais une barrière.** Le code des pages est public
et un appel direct à l'API contourne n'importe quel bouton masqué. Chaque action vérifie
elle-même la session, relit le rôle dans `authorized_users_v2` **à chaque appel** (un
compte rétrogradé perd l'accès tout de suite) et ne renvoie que les champs nécessaires.
Un masquage côté page n'est qu'un confort d'affichage — toujours le doubler côté serveur,
et le tester par un appel direct.

## Modèle d'authentification

- `_authCheck(body)` : **PIN** (Script Property `PIN`, fichier `PIN Portail.txt` gitignoré)
  = admin **sans identité** (scripts d'automatisation) ; sinon **jeton de session**
  (`session_<token>`, 90 jours glissants) → `{ ok, admin, role, perms, user }`.
- `_isAdminRole` lit `roles_permissions` (modifiable par un admin dans l'UI), **sauf**
  `super_admin`, toujours admin — sinon un simple administrateur pourrait lui retirer ses droits.
- `SENSITIVE_KEYS` : jamais lisibles par le GET public ni listées. `ADMIN_WRITE_KEYS` :
  lisibles, écriture admin seulement. Les clés `price_list_*` sont en plus intouchables par
  `save`/`delete` génériques (`_isPriceKey`).
- ⚠️ `?action=get&key=…` répond **sans authentification** pour toute clé hors liste
  sensible. **Correctif du 2026-10-06** (branche `securite/lecture-publique`, analyse
  SharePoint `_Portail e-Trak/Correctif - lecture publique du serveur.md`) :
  - `getprivate { key, token|pin }` lit une clé avec une session ; `user_active_*` et
    `inactivity_notice_*` (courriel dans le nom) réservées aux admins ;
  - `listkeys { prefix, pin|token }` : la liste, admin ou PIN (sauvegarde hebdo) ;
  - interrupteur `LECTURE_PUBLIQUE_FERMEE` : à `true`, le GET public ne rend plus
    `PRIVATE_READ_KEYS` / `ADMIN_READ_PREFIXES` et les listes publiques sont vides ;
  - côté pages : `portalFetchKey(clé)` (`js/config.js`) choisit la voie — **miroir** de
    `PRIVATE_READ_KEYS` / `ADMIN_READ_PREFIXES`, les deux listes doivent rester identiques ;
  - `sales_emails` et `vendeurs_list` restent publiques : l'invité n'a pas de jeton serveur.
  - côté **scripts Python** : `getprivate` / `listkeys` en POST avec le NIP (ex. `retirer_destinataire.py`, `sauvegarde_hebdo_portail.py`) ; le GET public rend une valeur **vide** sans erreur, donc un script resté sur l'ancienne voie échoue en silence. Après tout ajout à `PRIVATE_READ_KEYS`, chercher `action=get&key=` dans `scripts/` **et** les pages.
  Une nouvelle donnée privée va dans `SENSITIVE_KEYS` (jamais lisible), ou dans
  `PRIVATE_READ_KEYS` **et** `PORTAL_PRIVATE_KEYS` (lisible connecté), ou derrière sa
  propre action. Bancs : `banc_lecture.js` ; pages : `scripts/selenium_lecture_privee_test.py`.

## Les actions protégées (état au 2026-09-29, version 33)

| Action | Qui | Ce qui sort | Décision |
|---|---|---|---|
| `save` sur `authorized_users_v2` | admin / PIN, filtré par `_guardUsersSave` | — | 2026-09-25 |
| `getinventory` | rôles avec `inventoryAccess` (défaut : admin, vente int./ext.) | quantités en main | Steve 2026-09-23 |
| `getprices` | vraie session, rôle avec `soumissionAccess` ; **pas le PIN, pas l'invité** | `{PN:{item,install,installCode}}` + journal par compte | Jacquot 2026-09-25 |
| `setprices` / `getpriceslog` | admin / PIN | — / qui a obtenu les prix, quand | idem |
| `getcedule` | case **Cédule techs** du tableau des permissions (`ceduleAccess`) ; défaut `CEDULE_ROLES` ; **jamais** dealer, distributeur, invité | noms, jours, booléens AM/PM | Jacquot 2026-09-25, réglable 2026-09-30 |
| `getsav` | case **SAV** (`savAccess`) ; défaut `SAV_ROLES` (= `CEDULE_ROLES`) ; **jamais** dealer, distributeur ; pas le PIN, pas l'invité | clients `[nom, ville, prov, type]`, pièces `[pn, desc]`, produits, routage (courriels), cc | Jacquot 2026-09-29 |
| `getprepjobs` | **quatre personnes nommées**, pas un rôle : `PREP_JOBS_DEFAUT` (jcaron, dluna, k.berube, steve@gryb.ca), remplaçable sans redéploiement par la Script Property `PREP_JOBS_USERS` (courriels séparés par des virgules, sensible) ; jamais dealer/distributeur ; pas le PIN | Installations + SAV non terminées (logicId < 600, pas annulées) des 30 prochains jours : code, type, date, technicien, client, emplacement + ville, état, verdicts `commande` (≥ 1 PDF joint), `contactNom` + `telOk` (« Contact sur place » = nom + téléphone de 10 chiffres — le champ « Numéro contact » n'est **pas** un téléphone, il porte « 43854 - 12539 »), `noCommande` (# de commande e-Trak = 2e numéro de « Numéro contact », 12539 ; pas le bon de commande du client), `emplacement` (champ Emplacement rempli). `aCorriger` (codes seulement : `bc_tel`, `bc_texte`, `nc_texte`, `nc_absent` pour une Installation ; jamais le contenu des champs). Un SAV n'exige pas de PDF (règle côté page, `estSav`) ; une job sur ressource « _… » (_A Planifier, _HOLD, _Pas prêt) n'est jamais urgente (`enAttente`). Jamais téléphone, adresse ni GPS. Cache 10 min (`prepjobs_v2`). Récap du matin à Luna : `scripts/recap_prep_jobs.py` (Outlook COM de Jacquot, tâche « Recap preparation des jobs Portail e-Trak » 8 h + 13 h lun-ven (portable de Jacquot allumé ; 13 h = rappel des jobs du lendemain dont la case « Confirmer client » n'est pas cochée, vendredi = sam-dim-lun ; champ `confirme` de `_calculPrepJobs`, colonne « Confirmé client » de la page depuis la v45) + rattrapage session avant midi, journal `CLAUDE_CODE/recap_prep_jobs.log`), calcul = `_calculPrepJobs` de Code.gs via `scripts/prep_jobs_local.js`. ⚠️ pas de `onlyFieldsToInclude` : il retire `logicId` et le type des pièces jointes | Jacquot 2026-10-15 (aide à Luna) |
| `setsav` | admin / PIN — `scripts/publier_sav.py` (Master Booking + `sav-reglages.json` de SharePoint) | — | idem |
| `quota` | admin / PIN — `scripts/mesurer_quota.py` | total, libre, poids **par famille** de clés (préfixes connus regroupés : jamais une valeur, jamais un courriel ni un jeton dans un nom) | Jacquot 2026-10-07 |
| `syncroutes` / `getroutesequipe` | comptes **internes** avec session (jamais `ROLES_EXTERNES`, pas le PIN) ; l'équipe = administrateurs (`_isAdminRole`) | `syncroutes` : SES routes seulement (la page « Routes vendeurs e-Trak », HTML sur SharePoint hors portail, envoie toutes ses routes, la plus récente `ts` gagne, suppression = ligne « supprimee ») ; `getroutesequipe` : routes non supprimées de tous, vendeur par son **nom** (jamais le courriel). Contenu = liste blanche `_routeNette` : clés, noms, villes, classes des clients, **jamais un montant**. Google Sheet privée « Routes vendeurs - Portail e-Trak » (`ROUTES_SHEET_ID`, `SENSITIVE_KEYS`), 1 ligne par route, 200 routes / 40 000 car. max. Banc `banc_routes.js` (30) | Jacquot 2026-11-09 |
| `setroutesdata` / `getroutesdata` | publier : NIP ou admin ; lire : comptes **internes** avec session (jamais `ROLES_EXTERNES`, pas le NIP seul) | Tuile « Routes vendeurs » (`routes-vendeurs.html`, page SANS données générée par `routes-vendeurs/portail.py`). Charges `commun` + `QC`/`CA`/`US` (gzip+base64) dans le dossier Drive privé « Routes vendeurs - donnees - Portail e-Trak » (`ROUTES_DATA_FOLDER_ID`, `SENSITIVE_KEYS`). **Aucun montant** : liste blanche `ROUTES_CHAMPS_FICHE` / `_COMMUN` / `_TERR`, soumission `sq[i][3]` doit être null ; tout autre champ = charge refusée (miroir : `CHAMPS_FICHE` de portail.py). Accès : admin = 3 territoires ; vendeur = territoire dont il est le `rep` dans `commun.terr` (nom du compte, accents et casse ignorés) ; `ROUTES_ACCES` (JSON courriel → territoires) en ajoute. `verif:true` = test léger pour la tuile. Banc `banc_routes_data.js` (30) | Jacquot 2026-11-09 (aucun montant, ±10 %, contacts inclus, soumission sans montant) |
| `getreinst` | **quatre personnes nommées** : `REINST_DEFAUT` (jcaron, dluna, k.berube, steve@gryb.ca), remplaçable par la Script Property `REINST_USERS` ; jamais dealer/distributeur ; pas le PIN | `{ prix:{CODE:montant}, vigueur, updated }` de la tuile Réinstallation (clé sensible `reinst_prix`) — **pas** dans `getprices`, que les dealers reçoivent | Jacquot 2026-10-29 |
| `setreinst` | admin / PIN — `scripts/publier_reinst.py` (`prix-reinstallation.json`, SharePoint _Portail e-Trak ; recalcule chaque `PIECES_*` depuis son détail, refuse un écart d'un cent ; catalogue `prix-pieces.json` + descriptions et statut lus dans Epicor, pièces inactives exclues, envoyé en `catalogueGz`) | — | idem |
| `adduser` / `listmyusers` / `updatemyuser` | `addUsers` (vente externe) — Dealer/Distributeur seulement | — | Steve 2026-09-24 |
| `logsoumission` ; champ `stats` de `listmyusers` | signal : client (dealer, distributeur) avec session, pas le PIN ; lecture : un vendeur pour SES clients (`mine`), un admin pour tous | derniere activite, jours d'utilisation, soumissions generees, machines (30 et 90 derniers jours, 30 jours precedents). Cles `usage_<courriel>` reservees, 13 mois, detail par jour 5 mois ; jours comptes par le battement `user_active_*` s'il y a eu interaction. Banc `banc_usage.js` (36) | Steve et Jacquot 2026-12-22 |
| `getusage` | admin, avec session (pas le PIN) | tous les comptes : nom, courriel, role, vendeur, derniere activite ; chiffres pour les clients seulement ; super_admin caches aux autres admins | Steve 2026-12-22 |

**Comptes protégés (`_guardUsersSave`)** : le portail renvoie la liste COMPLÈTE des comptes
à chaque sauvegarde. Le serveur réimpose les comptes protégés :
- `OWNER_EMAIL = 'jcaron@gryb.com'` : personne d'autre ne le modifie ni ne le retire ; lui
  change son nom et son mot de passe, jamais son rôle, son identifiant ni son statut ;
- `super_admin` : seul un Super Admin **connecté** (pas le PIN) en retire, rétrograde,
  modifie ou promeut un ;
- un compte protégé envoyé par un appelant non autorisé est **restauré silencieusement**
  (une page restée ouverte ne casse pas la sauvegarde d'un admin), les doublons portant son
  identifiant sont retirés (le login prend la première correspondance) ;
- la liste ne peut plus être effacée (`delete` refusé) ni remplacée par autre chose qu'une
  liste — avant, un `save` de texte invalide bloquait la connexion de tout le monde.

**Prix** : liste maîtresse `prix-portail.json` sur SharePoint *E-Trak Production › General ›
_Portail e-Trak* ; publication `py -3.13 scripts/publier_prix.py` (voir `portal-machine-db`,
« Les prix ne sont PAS dans le dépôt »). Stockés en tranches de 8 Ko (limite 9 Ko par propriété).

**Cédule** : lit ProgressionLive (`hr/list`, `task/list`) avec la clé de Jacquot. Règles :
techniciens = ressources actives dont le nom ne commence pas par `_` moins `CEDULE_EXCLUS`
(« Autre tech ») — le type ProgressionLive n'est pas fiable ; ferme une case toute tâche du
technicien ou dont il est aide qui chevauche AM 7 h 30-12 h / PM 12 h-16 h 30 (congés
compris), sauf annulées et feuilles de temps ; durée jamais prolongée ; cache 15 min.

### Règles pour toute nouvelle action

0. **Qui voit quoi est une décision de Jacquot**, pas une décision technique : avant de
   coder, faire trancher les rôles admis et les champs affichés (noms de clients compris),
   puis l'inscrire dans la colonne « Décision » ci-dessus. Par défaut, aucun nom de client,
   aucune adresse, aucun montant.
1. Contrôle de session + rôle relu **dans l'action**, sur le modèle de `getInventory`.
   L'action s'enregistre dans `doPost`, dans le bloc des actions qui s'authentifient
   elles-mêmes (à côté de `getinventory`, `getprices`, `getcedule`), **pas** dans
   `writeActions`, qui accepte le PIN comme admin.
   - Rôles admis réglables par l'admin : une permission dans `roles_permissions` (ex.
     `inventoryAccess`), avec une liste de rôles par défaut tant qu'elle n'a jamais été
     touchée (`_canSeeInventory`), et la clé ajoutée à `ROLES` / `PERM_KEYS` / `PERM_LABELS`
     de `js/admin.js`. Modèle générique : `_roleHasAccess(role, perm, défauts)` (Code.gs) et
     son miroir `js/perm-access.js` (`portalAccess`, `portalRoleLocked`) pour les pages ;
     `ROLES_EXTERNES` = verrou dur (cases grisées dans le tableau). Tuiles réglables depuis
     le 2026-09-30 : Cédule, SAV, Export, Price List (`selenium_permissions_tuiles_test.py`).
2. **Liste blanche** de ce qui sort. Une fiche ProgressionLive porte coût horaire, téléphone
   et position GPS ; une tâche porte l'adresse du client : rien de cela ne quitte le serveur.
3. Vers une API externe : **lectures fixes écrites en dur**, jamais un chemin ou un
   paramètre venu du portail. La clé ProgressionLive a les droits admin de Jacquot (créer,
   réassigner, supprimer) : un relais générique serait une porte d'écriture.
4. Donnée privée stockée → `SENSITIVE_KEYS` (ou préfixe protégé comme `price_list_`).
5. Un cas dans `scripts/banc_backend/` (un nouveau banc s'ajoute à la liste de `tous.js`,
   sinon il ne tourne jamais), et la preuve qu'il échoue sur l'ancienne version.

**Deux façons d'amener une donnée au serveur** :
- **poussée** par un script du poste avec le PIN dans une clé sensible — ex.
  `scripts/sync_inventaire_epicor.py` lit la réplique SQL Epicor et fait
  `{action:'save', key:'inventory_etrak', value, pin}` ; `publier_prix.py` fait `setprices`.
  Le serveur ne parle jamais à Epicor. La donnée n'est fraîche qu'au dernier passage du script ;
- **lue** par le serveur dans une API externe (`UrlFetchApp`, clé en Script Property) — ex.
  la cédule (`_plGet`, base `PL_BASE`). Fraîche à chaque appel, sous réserve du cache.

## Tester avant de toucher à la console

`node scripts/banc_backend/tous.js` exécute le **vrai** `Code.gs` en Node, services Google
simulés (propriétés, cache, verrou, UrlFetch) : comptes 21 cas, prix 23, cédule 18, préparation des jobs 24 (`banc_prepjobs.js`, mode `reel` → jeu d'essai pour `scripts/selenium_prepjobs_test.py --fixture`). Code de
retour ≠ 0 si un seul échoue. **Ne jamais le piper dans `| tail` au sein d'une chaîne `&&`** :
le code de retour se perd et le commit passe (arrivé le 2026-09-25).

- Éprouver le banc : `git show <ancien commit>:apps-script/Code.gs > apps-script/Code.gs`,
  relancer (doit échouer), puis `git checkout HEAD -- apps-script/Code.gs`.
- Cédule sur les vraies données : `PL_KEY=<coffre> node scripts/banc_backend/banc_cedule.js reel`
  imprime la grille et écrit un jeu d'essai sans client pour `scripts/selenium_cedule_test.py --fixture`.
  Lire la clé : `py -3.13 -c "import keyring,sys;sys.stdout.write(keyring.get_password('progressionlive-portail','jcaron'))"`
  (`sys.stdout.write`, pas `print` : le retour chariot Windows casse l'en-tête).
- Pages qui ont besoin des prix : `scripts/_prix_test.py` simule `getprices` et `whoami`
  depuis la liste maîtresse (`installer_prix`, `SESSION_TEST_JS`).

## Redéployer — la procédure qui a fait ses preuves

Guider Jacquot **une étape à la fois**, attendre sa réponse avant la suivante.

1. **L'éditeur contient-il ce que le dépôt croit ?** Faire noter la dernière ligne d'`API.gs`
   et la comparer au `Code.gs` du dernier déploiement (`wc -l`, l'éditeur affiche +1). Écart
   → lui faire copier l'éditeur (clic dans le code, Ctrl+A, Ctrl+C), le lire avec
   `Get-Clipboard -Raw` et le comparer au dépôt **avant** d'écraser. Le 2026-09-25, l'éditeur
   portait `'Tracteur': 'tracteur'` dans `OV_TYPE_SLUGS` et `_diagMail`, absents du dépôt :
   coller à l'aveugle cassait les BOM Tracteur. Reporter dans le dépôt ce qui manque.
2. **Mettre le script dans le presse-papiers** et le vérifier :
   `Set-Clipboard -Value ([IO.File]::ReadAllText('apps-script\Code.gs',[Text.Encoding]::UTF8))`
   puis comparer la longueur. **Une capture d'écran ou une autre copie l'écrase** : le dire,
   et revérifier le presse-papiers si « ça n'a rien fait ».
3. Coller : clic dans le code, Ctrl+A, Ctrl+V, Ctrl+S ; faire confirmer le nouveau numéro de
   dernière ligne et l'absence d'erreur rouge.
4. **Déployer › Gérer les déploiements › crayon › Version : Nouvelle version › Déployer.**
   Jamais « Nouveau déploiement » : nouvelle URL, le portail ne parle plus au script.
5. Vérifier en ligne par des appels **non destructifs** : action nouvelle sans session →
   `authentication required` (l'ancienne version répondrait `unknown action`), clé sensible
   par GET → vide. **Jamais** de test d'écriture avec le PIN (un `delete` sur une ancienne
   version effacerait la liste des comptes).

**Committer et pousser `Code.gs` AVANT de le coller** : le dépôt est la source, et ce qui
est collé doit être un commit identifiable. Après le déploiement, ajouter la version
ci-dessous.

Versions : 28 (comptes protégés), 29 (prix), 30 (cédule) — toutes du 2026-09-25 ; 31 (`getsav`/`setsav`),
33 (liste SAV compressée) — 2026-09-29. La 32 a été prise par un autre déploiement entre les deux. 35 (garde-fou : une sauvegarde de `authorized_users_v2` ne retire jamais plus d'un compte, + permissions Cédule/SAV de Jacquot du 2026-09-30 restées non déployées jusque-là) — 2026-10-01, déployée par Steve. Ce jour-là, l'éditeur n'avait PAS le `Code.gs` de 18ad2b8 : la vérification de l'étape 1 l'a montré. 36 (liste des comptes gzip + tranches `users_gz_*`, emplacements A/B + pointeur `users_gz_cur` ; `_users()` lève une erreur au lieu de renvoyer [] ; touche aussi RappelsInactivite.gs) — 2026-10-01. **Toute écriture de la liste des comptes passe par `_writeUsers()`** ; ne jamais réécrire `authorized_users_v2` directement (elle n'est plus lue une fois `users_gz_cur` présent). 37 (`resetrequest` / `resetconfirm` : première connexion ou mot de passe oublié par code à 6 chiffres envoyé par MailApp, code dans CacheService ; `changepassword` et `acceptconsent` sous verrou) — 2026-10-01. Après « Déployer », la nouvelle version a mis ~30 s à répondre : réessayer avant de conclure qu'elle n'est pas active. 38 (`getprivate` / `listkeys`, interrupteur `LECTURE_PUBLIQUE_FERMEE` à false) et 39 (interrupteur à **true** : lecture publique fermée) — 2026-10-06, déployées par Jacquot ; l'éditeur était identique au dépôt avant la 38. Vérifié de l'extérieur : listes publiques vides (143 → 0), clés protégées vides en GET, `sales_emails` / `vendeurs_list` / `roles_permissions` toujours lisibles, sauvegarde hebdo 143 clés par NIP. ⚠️ Pour tester une action POST de l'extérieur, **Python `urllib`**, pas `curl -L` (Google répond 411 sur la redirection). 40 (action `quota` ; `setSav` réécrit l'ancienne liste si la nouvelle ne passe pas, réponse `storage full`) et 41 (familles du quota par préfixe connu : les clés `user_active_*` portent le courriel avec « _ », la v40 les laissait sortir) — 2026-10-07, déployées par Jacquot (éditeur vérifié = v39 avant). Mesure du jour : **80,6 Ko sur 500, 419 Ko libres**. ⚠️ Une variable déclarée plus bas (`SESSION_PREFIX`) vaut `undefined` dans un tableau global initialisé plus haut : écrire le littéral. 42 (`648b0f6` : courriel du code de première connexion en HTML via `_courrielReset`, sujet « Portail e-Trak — activation de votre accès », aucun lien) — 2026-10-08, déployée par Jacquot (éditeur vérifié = v41, 1754 lignes ; après collage 1784). **Le correctif n'a PAS réglé la livraison** : le courriel figure dans les Envoyés d'etrak.portail@gmail.com avec le nouveau sujet, mais n'arrive ni chez jcaron@gryb.com ni chez Steve (code envoyé à `steve@gryb.ca`, alors qu'il signe `smartineau@gryb.ca` : adresse du compte à vérifier). Le contenu n'est donc pas en cause : c'est le même symptôme que l'envoi serveur des soumissions abandonné le 2026-07-14 — le Gmail **gratuit** etrak.portail@gmail.com garde ses envois `MailApp` dans les Envoyés, sans erreur ni rebond, mais ne les livre à personne (ni @gryb.com, ni une adresse Gmail externe). Les soumissions « qui arrivent » partent par **mailto** de la boîte du demandeur, pas de ce compte. Tout courriel envoyé par le serveur (`resetrequest`, `sendsoumission`, rappels d'inactivité) est donc touché. Vrai correctif = expéditeur authentifié : boîte de service M365 + app Graph `Mail.Send` limitée à cette boîte, appelée par `UrlFetchApp` (TI). ⚠️ `resetrequest` se tait dans quatre cas (déjà demandé depuis moins de 15 min, compte inconnu, compte désactivé, ancienne version encore active ~30 s) : toujours contrôler les Envoyés avant de conclure à un problème de livraison. 43 (`getprepjobs`, Préparation des jobs), 44 (`noCommande`), 45 (`confirme`, case « Confirmer client ») et 46 (`aCorriger`, voyant des champs mal remplis) — 2026-10-15, déployées par Jacquot (éditeur vérifié = v42, 1784 lignes ; après 1882, 1892, 1896, puis **1917**). 47 (`1d6afbe` : codes de reset envoyés par **noreply@e-trak.ca** via Microsoft Graph, `_envoyerCourriel`, propriétés `GRAPH_TENANT_ID` / `GRAPH_CLIENT_ID` / `GRAPH_CLIENT_SECRET` / `GRAPH_SENDER` dans `SENSITIVE_KEYS`, repli MailApp tant que les 4 ne sont pas posées) — 2026-10-20, **déployée par Steve** (Jacquot absent ; éditeur vérifié = v46, 1917 lignes ; après 1966). Livraison confirmée en boîte de réception chez steve@gryb.ca. Secret posé par `installerGraph` temporaire (presse-papiers → propriétés, puis effacé) ; noter sa date d'expiration chez Rhesus. 48 (`d20a26b` : rappels d'inactivité (`RappelsInactivite.gs`) et `sendsoumission` passent aussi par `_envoyerCourriel`, avec cc / replyTo et corps texte si pas de HTML) — 2026-10-20, déployée par Steve (API.gs 1977 lignes, RappelsInactivite.gs 327 avant et après). 49 (`86535ea` : `getprepjobs` renvoie le booléen `lignes` = au moins une ligne dans l'onglet Facture de ProgressionLive, jamais un montant ; colonne « Onglet Facture » de la page, SAV non jugé) — 2026-10-21, déployée par Jacquot (éditeur vérifié = v48, 1977 lignes ; après 1982). Vérifié dans la page par Jacquot (verdicts au lieu de « — »). 50 (`35c7718` : cédule 7 jours sur 7 — `_calculCedule` ne filtre plus le samedi ni le dimanche, et la boucle des tâches ne les jette plus ; clé de cache `cedule_v1` → `cedule_v2` pour que le cache de 15 min ne serve pas l'ancienne cédule après le déploiement) — 2026-10-27, déployée par Jacquot (éditeur vérifié = v49, 1982 lignes ; après collage 1986, aucune erreur). Vérifié : `getcedule` sans session répond `authentication required` **sur la même URL** (donc déploiement modifié, pas recréé), et la page montre Libre / Occupé le samedi et le dimanche. `CEDULE_JOURS` compte des jours civils, donc passer de 5/7 à 7/7 ne réduit pas la couverture : quatre semaines avant comme après. 51 (`1614003` : base de diagnostic SAV — actions `getdiag` / `savediag` / `validediag` / `deletediag`, fiches dans une Google Sheet privée d'etrak.portail « Base de diagnostic SAV - Portail e-Trak » (propriété `DIAG_SHEET_ID`, dans `SENSITIVE_KEYS`), permission `diagValidate`, traduction automatique `LanguageApp`) — 2026-10-28, **déployée par Steve** (éditeur vérifié = v50, 1986 lignes ; après collage 2286, aucune erreur). `_authDiag` exécutée une fois : feuille créée, 0 fiche. Vérifié de l'extérieur : `getdiag` sans session → `authentication required`, `DIAG_SHEET_ID` en GET public → vide. Pages poussées ensuite (`dc0481b`). 52 (`28330ce` : banque d'installation — actions `getinst` / `saveinst` / `validateinst` / `deleteinst` / `uploadinstphoto` / `getinstphoto`, mêmes accès que le diagnostic (`_diagAppelant`), notes dans la Google Sheet privée « Banque d'installation - Portail e-Trak » (`INST_SHEET_ID`), photos JPEG dans le dossier Drive privé « Banque d'installation - photos - Portail e-Trak » (`INST_FOLDER_ID`, `getinstphoto` ne rend QUE ses fichiers), les deux dans `SENSITIVE_KEYS` ; avis par courriel (`_instAvis`, Graph) à chaque nouvelle note et nouvelle proposition vers `install_emails` (ADMIN_WRITE_KEYS + PRIVATE_READ_KEYS, carte de l'Administration)) — 2026-10-29, **déployée par Steve** (éditeur vérifié = v51, 2286 lignes ; après collage 2590, aucune erreur ; `_authInst` exécutée : nouvelle autorisation **Drive** acceptée, feuille et dossier créés, 0 note). Vérifié de l'extérieur : `getinst` / `getinstphoto` sans session → `authentication required`, `INST_SHEET_ID` / `INST_FOLDER_ID` / `install_emails` en GET public → vides. Pages poussées ensuite (`26a0f3e` : tuile « Soutien technique » `soutien.html`, lien diagnostic retiré du SAV). 53 (`9ae6325` + `1d8c7df` + `261ed1b` : case **« Soutien tech. »** (`soutienAccess`, `_soutienAcces`) pour la base de diagnostic et la banque d'installation, **sans verrou** — défaut rôles internes + **distributeur**, dealer décoché ; un compte externe admis lit, crée et propose, ne valide jamais, jamais `getsav` ; nouveau rôle **`installateur`** = technicien tel que réglé en ligne **sans la tuile SAV** (`SAV_ROLES` = `CEDULE_ROLES` moins installateur)) — 2026-10-29, déployée par Steve (éditeur vérifié = v52, 2590 lignes ; après collage 2612, aucune erreur). Pages poussées ensuite (`9d5a231`). 54 (`a369326` : `getreinst` / `setreinst`, tuile Réinstallation) — 2026-10-29, déployée par Jacquot (éditeur vérifié = v53, 2612 lignes ; après collage 2671). Vérifié de l'extérieur : `getreinst` sans session → `authentication required`, `setreinst` sans droit → `admin role required`, `reinst_prix` en GET public → vide ; 18 codes publiés par `publier_reinst.py`. Pages déjà poussées avant (`bb9ae0d`) : la tuile ne s'affiche que si `getreinst` répond ok. **Version Google 55** (2026-10-30, déployée par Jacquot ; éditeur vérifié = v54, 2671 lignes ; après collage 2721) = commits `a2dcfee` (« v55 » de Steve : installateur = sous-traitant externe, jamais déployée seule) + `01ca566` (« v56 » : catalogue de pièces `reinst_pc_*` gzip, `catalogueGz` dans `setreinst`, rendu par `getreinst`). ⚠️ Le numéro des commits (v56) ne suit plus celui de Google (55). Vérifié : `publier_reinst.py` → 18 codes, **193 pièces au catalogue** (9 inactives Epicor retirées) ; une version antérieure aurait ignoré le catalogue. **Version Google 56** (`72a0a16` : `getprepjobs` renvoie `infoClient` = codes des lignes vides du gabarit d'information client de la description d'une installation, de « Numéro d'ordre » à « Information de la personne responsable », jamais leur contenu ; colonne « Info client » de la page) — 2026-11-03, déployée par Jacquot (éditeur vérifié = v55, 2721 lignes ; après collage 2751). Vérifié dans la page par Jacquot : INS023679 → « Manque : année, n° de série, n° d'unité ». **Version Google 57** (`ee90991` : colonnes **Prép. jobs** (`prepJobsAccess`) et **Réinstallation** (`reinstAccess`) du tableau des permissions — `_prepJobsAdmis` / `_reinstAdmis` admettent un rôle coché via `_roleHasAccess`, en plus des personnes nommées ; défaut aucun rôle ; comptes externes (`ROLES_EXTERNES`, installateur compris) toujours refusés ; un Super Admin est admis) — 2026-11-03, déployée par Jacquot (éditeur vérifié = v56, 2751 lignes ; après collage 2757). Vérifié par Jacquot : rôle de Kevin coché → tuile Réinstallation visible chez Kevin. **Version Google 58** (`02f4ace`, cédule des techniciens, PR #6) — 2026-11-04 ; éditeur après collage 2764 lignes. **Version Google 59** (`81cb2a3` : `syncroutes` / `getroutesequipe`, routes vendeurs partagées, `ROUTES_SHEET_ID` dans `SENSITIVE_KEYS`) — 2026-11-09, déployée par Jacquot (éditeur vérifié = v58, 2764 lignes ; après collage 2885). Vérifié de l'extérieur : les deux actions sans session, avec PIN seul ou jeton faux → `authentication required` ; `ROUTES_SHEET_ID` en GET public → vide ; page publiée : mauvais mot de passe → message clair, console sans erreur. La feuille « Routes vendeurs - Portail e-Trak » est créée à la première route synchronisée (aucune autorisation nouvelle : Sheets déjà accordé). **Version Google 60** (`f474287` : `setroutesdata` / `getroutesdata`, tuile Routes vendeurs du portail — fiches SANS montant, liste blanche `ROUTES_CHAMPS_*`, fichiers dans le dossier Drive privé « Routes vendeurs - donnees - Portail e-Trak » (`ROUTES_DATA_FOLDER_ID`), accès élargi par `ROUTES_ACCES`, les deux dans `SENSITIVE_KEYS`) — 2026-11-10, déployée par Jacquot (éditeur vérifié = v59, 2885 lignes ; après collage 3023). Aucune autorisation nouvelle (Drive déjà accordé par la v52). Première publication par `construire.py` : QC 3 267, CA 2 489, US 246 fiches acceptées par le serveur. Page poussée ensuite (`9125515`, `fc48bce`). **Version Google 61** (`e44a9b6` : `synccorrections` / `getcorrections` / `setcorrections`, file de corrections de contacts Routes vendeurs → Salesforce ; le vendeur dépose (compte interne, chacun les siennes, modifiable tant qu'en attente), `appliquer_corrections.py` du dépôt routes-vendeurs lit et répond avec le **NIP seulement** et écrit dans Salesforce par Salesforce CLI depuis le poste de Jacquot — le serveur ne parle jamais à Salesforce ; Google Sheet privée « Corrections Salesforce - Portail e-Trak » (`CORR_SHEET_ID`, `SENSITIVE_KEYS`), créée à la première correction ; banc `banc_corrections.js` 23 contrôles) — 2026-11-12, déployée par Jacquot (éditeur vérifié = v60, 3023 lignes ; après collage 3155, aucune erreur). Aucune autorisation nouvelle. Vérifié de l'extérieur : les trois actions sans session, sans NIP ou avec un faux NIP → `authentication required` ; `CORR_SHEET_ID` en GET public → vide ; `getcorrections` avec le NIP → file vide ; `syncroutes` inchangé. **Version Google 62** (`de5f76b` : correction de contact sur une fiche **sans** compte Salesforce — `sfa` facultatif si la correction porte le nom de la fiche et sa ville ou son téléphone, bloc `a` borné ; `appliquer_corrections.py` retrouve le compte ou le crée et ne touche jamais un compte hors e-Trak ; banc 27 contrôles. Embarque aussi `41df569` de Steve, cédule : tâches commencées jusqu'à 31 jours avant) — 2026-11-12, déployée par Jacquot (éditeur vérifié = v61, 3155 lignes ; après collage 3169, aucune erreur). Vérifié de l'extérieur : `synccorrections` / `getcorrections` sans session ou sans NIP → `authentication required`, `getcorrections` NIP → file vide, `getcedule` sans session → `authentication required`, `CORR_SHEET_ID` en GET → vide. **Version Google 63** (`33a225b` : `saveinst` accepte `proposer:true` — un validateur enregistre alors comme un technicien : nouvelle note en brouillon, modification d'une note validée = proposition ; case « Envoyer comme proposition » des validateurs dans installation.html ; sert à la tâche hebdomadaire des fiches d'installation, approbation par Kevin ; banc inst 67, Selenium installation 97) — 2026-11-13, **déployée par Steve** (éditeur vérifié = v62, 3169 lignes ; après collage 3173). Vérifié de l'extérieur : `getinst` / `saveinst` sans session → `authentication required`. Page poussée ensuite. **Version Google 64** (`17239b0` : `syncnotes` / `getnotes` / `setnotes`, notes et activités des fiches Routes vendeurs — toute l'équipe interne voit toutes les notes (auteur par son nom, jamais le courriel), chacun modifie ou supprime les siennes ; `appliquer_corrections.py` (NIP) inscrit chaque note comme Task terminée dans le compte Salesforce e-Trak, la met à jour ou la retire, id de la tâche gardé (`sf_tache`) ; Google Sheet privée « Notes clients - Portail e-Trak » (`NOTES_SHEET_ID`, `SENSITIVE_KEYS`), créée à la première note ; banc `banc_notes.js` 35 contrôles) — 2026-11-16, déployée par Jacquot (éditeur vérifié = v63, 3173 lignes ; après collage 3330). Vérifié de l'extérieur : les trois actions sans session ou faux NIP → `authentication required` (~45 s après le déploiement ; avant, `unknown action`), `NOTES_SHEET_ID` en GET → vide, `getnotes` NIP → file vide. Tuile poussée ensuite (`a67fbf6`). **Version Google 65** (`ae14073` : `saveinst` traduit aussi le **temps d'installation** (`en.temps`, mêmes règles que texte/pièges, pas exigé pour valider), `getinst` le renvoie ; fonction `traduireTempsInstallations()` à lancer dans l'éditeur pour les notes existantes) — 2026-11-18, **déployée par Steve** (éditeur vérifié = v64, 3330 lignes ; après collage 3358). Nouvelle version active ~40 s après. **Version Google 67** (`af2ae96` : temps jusqu'à 120 caractères ; 11 temps coupés à 60 complétés depuis l'historique) et **68** (`1e06adc` : Google lisait « 4 à 5 h » comme une heure de la journée (« a.m. ») et « limiteur » comme « speed limiter » — `_instTraduireTemps` envoie « heures » / « limiteur de portée » au traducteur, le français enregistré ne change pas ; `src.tempsV = 2` marque les temps retraduits ; le rattrapage refait ceux de l'ancienne méthode, jamais un temps écrit en anglais) — 2026-11-18, déployées par Steve (éditeur 3386 lignes). Après la v68 : 7 « a.m./p.m. » résistants (« 7 à 9 h », « environ 19 h ») corrigés à la main par `saveinst` (traduction corrigée = gardée). **Version Google 66** (`8af2a0f`, éditeur 3364 lignes, déployée par Steve le même jour) : le rattrapage attend 1 s entre deux traductions et s'arrête à 4 min 30 — ⚠️ **LanguageApp refuse les rafales** (« Trop d'appels effectués en peu de temps : translate ») : la 1re passe sans pause n'a traduit que 121 notes. 3 passes en tout : 121 + 381 + 58 = **560 notes traduites**, 0 restante. Page poussée ensuite (`a5713ba`). **Version Google 69** (`74ae5c4` : champ `clv` ajouté à `ROUTES_CHAMPS_FICHE` — raison d'une classe ajustée sur une fiche Routes vendeurs (dealer A d'office, achat unique ramené en B), jamais un montant) — 2026-11-20, déployée par Jacquot (éditeur vérifié = v68, 3386 lignes ; après collage 3387). Vérifié : `construire.py` publie avec `clv` (QC 3 274, CA 2 537, US 246 acceptées), `getroutesdata` sans session ou faux jeton → `authentication required`, `setroutesdata` faux NIP → `admin role required`. **Version Google 70** : non consignée ici à son déploiement — l'éditeur contenait le `Code.gs` de `3d54ed1` (Steve, 2026-11-20 : `sendsav`, demande SAV par noreply@e-trak.ca, clé `sav_emails`), 3454 lignes. **Version Google 71** (`bb37193` : gabarit d'information client — « Nom du client » et « Personne responsable sur place » acceptés comme variantes, et le champ PL « Bon de commande » rempli tient lieu de « Numéro d'ordre » ; banc prepjobs 47) — 2026-11-23, déployée par Jacquot (éditeur vérifié = 3454 lignes ; après collage 3458 avec la ligne vide finale). ⚠️ Le 1er collage de Jacquot n'était pas le bon fichier : mettre `Code.gs` au presse-papiers par PowerShell (`ReadAllText` UTF-8 → `Set-Clipboard`, relu) puis lui faire chercher `bon_commande') || '').trim()`. Vérifié de l'extérieur : `getprepjobs` / `getcedule` sans session → `authentication required`. 76 (statistiques d'utilisation : `logsoumission`, `getusage`, `stats` de `listmyusers`, 30 et 90 derniers jours glissants) — 2026-12-22, déployée par Steve en deux fois le même jour, éditeur identique au dépôt avant chaque collage. Pendant la bascule, Google sert encore l'ancienne version quelques secondes (« unknown action »).

⚠️ **QUOTA DES PROPRIÉTÉS : 500 Ko pour TOUT le portail** (comptes, prix, inventaire, SAV…).
Mesuré le 2026-09-29 : il restait ~80 Ko ; une écriture qui dépasse répond seulement
`server error`. La liste SAV est donc stockée en **gzip + base64** (`_gzB64` / `_ungzB64`,
81 Ko → 33 Ko, 5 tranches, marqueur `sav_ref_fmt = gz`). Toute nouvelle grosse donnée doit
être compressée de la même façon, et un `server error` sur une écriture fait d'abord penser
au quota. Clés `sav_ref_*` : réservées comme `price_list_*` (`_isReservedKey`).

### Ordre de mise en ligne

Serveur d'abord, **données** ensuite (ex. `publier_prix.py`), **pages** en dernier. Retirer
un fichier du site avant que le serveur le remplace coupe le service : le 2026-09-25,
`git rm --cached data/prices.json` préparé d'avance est parti avec le commit du serveur et
la Soumission a perdu ses prix un quart d'heure. Donc : ne rien préparer dans l'index pour
plus tard, et lire `git diff --cached --stat` avant **chaque** commit.

## Propriétés du script et secrets

**L'écran « Propriétés du script » ne permet pas de modifier** : trop de propriétés (toutes
les données du portail y vivent), le bouton n'apparaît pas — Ctrl+F ne le trouve pas. Pour
installer ou changer une valeur :
1. construire dans le presse-papiers une fonction temporaire **avec la valeur déjà dedans**
   (lue dans le presse-papiers ou le coffre, jamais tapée ni affichée) — pour la clé
   ProgressionLive, le nom exact est `PROGRESSIONLIVE_API_KEY` :
   `function installerClePL() { PropertiesService.getScriptProperties().setProperty('PROGRESSIONLIVE_API_KEY', '…'); Logger.log(…length); }`
2. Jacquot la colle en fin d'`API.gs`, Ctrl+S, la choisit dans la liste, **Exécuter**, lit le journal ;
3. **il l'efface et resauve** ; contrôler le numéro de dernière ligne revenu à l'original.

**Changer une valeur ne demande PAS de redéploiement** : le code relit la propriété à chaque
appel, et une version déployée ne fige que le code. L'effacement de l'étape 3 compte quand
même : la fonction ne doit jamais se retrouver dans un futur déploiement.

Ne jamais faire de capture de cette page : elle affiche le PIN et le jeton GitHub en clair.

**Secrets — règles** :
- Une clé ne transite jamais par la conversation, un fichier du dépôt ou une capture. La
  lire dans le presse-papiers, la vérifier par un appel (`/auth/profile` pour
  ProgressionLive) sans l'afficher, la ranger dans le coffre Windows (`keyring`, service
  `progressionlive-portail`, utilisateur `jcaron`).
- Clé collée par erreur dans la conversation : s'en servir au plus pour la maquette, puis la
  faire **régénérer** et vérifier que l'ancienne répond 401.
- **Une clé qui a transité par la conversation ne va jamais en production** : même si elle
  fonctionne, la faire régénérer, et installer celle qui passe par le presse-papiers.
- **Clé ProgressionLive** : fiche de Jacquot (Gestion › Utilisateurs › sa fiche › onglet
  API › « Générer une nouvelle clé » **puis Enregistrer** — sans Enregistrer, 401). Vérifier
  l'onglet Général avant de générer : sur la fiche de Steve, ça remplacerait sa clé.
  Vérification sans l'afficher : `GET https://ecotrakindustrie.progressionlive.com/server/rest/auth/profile`
  avec `Authorization: Bearer <clé>` → 200. L'ancien fichier `Cle Progression Live.txt`
  n'existe plus : ne pas le recréer, le coffre Windows le remplace.
- **Cédule « indisponible »** : diagnostiquer avant d'agir. Faire ouvrir à Jacquot
  *Exécutions* (icône liste de la barre de gauche) : `getCedule : Error: ProgressionLive HTTP 401`
  = clé régénérée ou révoquée → réinstallation ci-dessus ; `cle ProgressionLive absente` =
  propriété vide ; autre code HTTP = ProgressionLive en panne, attendre. Une erreur n'est
  **pas** mise en cache : dès la bonne clé installée, la page se rétablit au prochain
  chargement. Pour vérifier en ligne sans session, seul `authentication required` est
  observable : la preuve finale est la page ouverte par Jacquot, plus
  `banc_cedule.js reel` avec la clé du coffre.
- Toute personne ayant accès à l'éditeur peut lire les Script Properties : l'accès au compte
  `etrak.portail@gmail.com` doit rester restreint.

## Pièges d'édition

- `Code.gs` et la plupart des `.js`/`.html` sont en **CRLF** : éditer en normalisant
  (`replace('\r\n','\n')` … puis revenir), contrôler « LF seuls : 0 ».
- Dans un heredoc bash, les antislashs n'arrivent pas intacts (`'\n'` devient une vraie fin
  de ligne dans le code produit) : écrire les scripts avec l'outil Write.
- Apps Script : les `var` de haut niveau sont évaluées au chargement, toutes fichiers
  confondus ; `USERS_KEY`, `OWNER_EMAIL`, `PRICES_PREFIX`, `CEDULE_*` sont des constantes globales.
