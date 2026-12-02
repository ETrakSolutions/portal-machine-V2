# Consignes communes — tournée « MARQUES ABSENTES », Portail e-Trak (2026-12-02)

## Pourquoi
Le Portail e-Trak sert à chiffrer des soumissions d'équipement (balances, caméras, limiteurs…) installé
sur des machines lourdes. Quand la machine d'un client manque à la BD, la soumission bloque.
Les tournées précédentes comparaient chaque fabricant DÉJÀ en BD à sa gamme : une marque totalement
absente n'a jamais été regardée. Exemple trouvé aujourd'hui par le DG : **Yuchai** (excavatrices) absente.
Ta mission : RECENSER LES MARQUES DU MARCHÉ ABSENTES de la BD pour tes types, puis lister leur gamme actuelle.

## Données d'entrée (LECTURE SEULE)
Dossier : C:\Users\jcaron\AppData\Local\Temp\claude\19e915a8f8d64150\93638c4e-a73d-4d15-9483-211e67c16bb2\scratchpad\tournee_marques
`inv_<type>.json` = {type, fabricants: {Fabricant: {Modele: "anneeMin-anneeMax"}}} — ce que la BD contient aujourd'hui.
Ne modifie AUCUN fichier du dépôt du portail, n'écris rien à aucun serveur. Tu écris seulement ton fichier de sortie.

## Étape 1 — Recensement des marques
Pour chacun de tes types, dresse la liste la plus complète possible des marques vendues (neuves) au Canada
ou aux É.-U. — grandes marques, chinoises/coréennes/turques/japonaises/européennes avec distributeur NA,
marques de mini-machines vendues en ligne aux É.-U. (ex. AGT Industrial ; TMG Industrial est déjà en BD),
anciennes marques encore très présentes dans les parcs (indique-le). Sources pour trouver les noms :
listes de fabricants, salons (ConExpo 2026, bauma), sites de concessionnaires, revues (Equipment World,
For Construction Pros, Heavy Equipment Guide), annuaires. Compare à l'inventaire avec tolérance
(« Develon (Doosan) » = Doosan = Develon ; « Grove (Manitowoc) » = Grove ; « MEC (Dingli) » = MEC ;
une marque peut être en BD sous un autre type seulement — ça compte comme ABSENTE pour ton type).

Classe chaque marque absente :
- "na_officiel" : site NA (.com/us, /en-us, /ca, /na) ou distributeur/concessionnaire officiel NA nommé, page ouverte.
- "na_douteux" : présence NA indirecte (importateur, quelques concessionnaires, vente en ligne) — inclure, le dire.
- "mondial_seulement" : aucun site ni distributeur NA trouvé. ⚠️ Décision du DG du 2026-10-23 : ces marques étaient
  EXCLUES. Le DG demande pourtant Yuchai : liste quand même leur gamme (champ "modeles") pour qu'il tranche, et
  documente la recherche de distribution NA (URL essayées).
- "deja_en_bd_autre_nom" : la marque est en BD sous un autre nom (le dire, pas de modèles).

## Étape 2 — Gamme de chaque marque absente
Pour chaque marque (sauf "deja_en_bd_autre_nom"), ouvre la page de gamme ACTUELLE du fabricant (site NA en priorité,
sinon mondial) et liste chaque modèle en vente en 2025-2026 pour ton type. Nom officiel exact, sans parenthèse descriptive.
Si la marque a une gamme énorme (> 40 modèles), liste-les tous quand même si la page les donne ; sinon dis où tu t'es arrêté.
Specs : remplis "specs_vues" avec les valeurs EXACTES de la page fabricant ouverte, pour les clés du type (ci-dessous).
Poids/puissance/longueurs : donne l'unité telle que publiée. N'invente rien ; pas trouvée = absente du dict.

Clés par type :
- Excavatrice : Puissance moteur, Type de traction (chenille/roues), Poids operationnel, Longueur de fleche, Longueur de stick, Swing boom (oui/non), Type de boom (mono/2 parties), Capacite max de levage, Classe machine (mini/compacte/standard selon le FABRICANT)
- Retrocaveuse : Puissance moteur, Profondeur fouille max, Hauteur chargement, Godet chargeur, Force cavage, Poids operationnel
- Grue Mobile : Capacite max, Fleche telescopique, Hauteur max, Essieux, Puissance moteur, Contrepoids max, + type (tout-terrain, terrain accidenté, camion, chenilles, pick and carry)
- Camion Girafe (Boom Truck) : Longueur de boom, Nombre de sections de boom, Angle de rotation, Capacite
- Telehandler : Capacite max, Hauteur levee max, Portee avant max, Puissance moteur, Poids operationnel, Base rotative (oui/non), Pattes stabilisatrices (oui/non)
- Nacelle : Categorie (ciseaux, articulée, télescopique, mât vertical, remorquable, araignée, camion), Hauteur plateforme (pi), Nb sections fleche, Nb sections telescopiques, Voltage/énergie
- Pompe a Beton : Type (camion/remorque/stationnaire/mât), Nombre de sections, Type de pliage (R, Z, RZ…), Longueur de chaque section, Portée verticale
- Foreuse : Type, Diametre forage, Profondeur max, Type de mat, Puissance moteur, Poids operationnel
- Camion Vacuum : Longueur de boom, Nombre de sections de boom, Angle de rotation, Capacite debris/eau — JAMAIS un châssis (Kenworth, Peterbilt…), l'unité montée seulement
- Tracteur : Puissance moteur, Poids operationnel, Capacite de levage (attelage 3 points)
- Loader : Puissance moteur, Poids operationnel, Capacite de levage, godet

## Preuve — RÈGLE NON NÉGOCIABLE
Chaque modèle listé doit avoir été vu sur une page du FABRICANT (ou de son distributeur officiel) ouverte avec WebFetch.
URL exacte + citation courte du texte qui nomme le modèle. Un résumé de moteur de recherche n'est PAS une preuve
(31 modèles de tracteurs inventés sont déjà passés par là). Page impossible à ouvrir : statut "non_verifiable" + source tierce.
N'invente jamais un nom, une année ou une spec. Année de lancement : seulement si une source la donne, sinon null.
Si WebFetch échoue sur un site (403), essaie la version pays/langue, la fiche PDF, ou un distributeur officiel.

## Livrable
UN fichier JSON UTF-8 : <dossier>\out_<ton_id>.json
{
 "perimetre": "<ton id> : <types>",
 "marques_recensees": [ { "type": "...", "marque": "...", "classe": "na_officiel|na_douteux|mondial_seulement|deja_en_bd_autre_nom",
     "preuve_na": "<url + citation, ou URL essayées>", "page_gamme": "<url>", "page_ouverte": true/false,
     "nb_modeles": n, "commentaire": "..." } ],
 "modeles": [ { "type": "...", "marque": "...", "modele": "<nom officiel exact>", "statut": "vu|non_verifiable",
     "annees": [2025, 2026], "annee_lancement": null, "url": "...", "citation": "...", "specs_vues": {}, "note": "..." } ],
 "marques_considerees_presentes": ["<marque du marché déjà en BD pour ce type>", ...]
}
Puis réponds par un résumé de 12 lignes max : marques absentes par classe avec nombre de modèles, pages non ouvertes.
