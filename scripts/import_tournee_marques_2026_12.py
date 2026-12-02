# -*- coding: utf-8 -*-
"""Import de la tournee des MARQUES ABSENTES du 2026-12-02 (tous types sauf Loader).

Declencheur : Jacquot ne voyait pas Yuchai dans les excavatrices. Les tournees precedentes
comparaient chaque fabricant deja en BD a sa gamme ; une marque absente n'etait jamais regardee.

Source : scripts/data/tournee_marques_2026-12/a_importer.json, produit par retenir.py (decisions +
contre-verification : nom present sur la page citee, absence en BD) puis convertir.py (format des
specs du portail). Sorties brutes des agents : out_g1..g5.json, out_excav_specs.json.

Decisions de Jacquot (2026-12-02) :
  - regle du 2026-10-23 maintenue : distributeur NA officiel OU douteux = inclus (note « a
    confirmer » sur les douteux, dont Yuchai) ; site mondial seulement = exclu ;
  - Nacelle ouverte aux nacelles sur camion ET aux araignees (nouvelles categories) ;
  - Pompes a beton a ligne sans mat (REED, Mayco, Olin, Blastcrete) : NON ;
  - inclus : porte-outils (Ventrac, Trackless, MacLean, Multihog), chargeuses forestieres en
    Camion Girafe (Barko, Weiler, Deere 437G, Petersen), Gradall + Sennebogen, Kubota TLB
    M62/L47/B26 en Retrocaveuse ;
  - annees 2025-2026 (decision du 2026-11-20).
Non importes : 67 modeles non verifiables, 207 de marques a site mondial seulement.

Ecrit data/machines.json (specs) et data/overrides/<type>.json (_notes seulement), en COMPACT.
Ne modifie AUCUNE entree existante (collision = sautee et listee). Le kit reste celui par defaut
du type (kit-rules.js) : pour les excavatrices, le 0004 mini suit le poids publie.

Usage : python scripts/import_tournee_marques_2026_12.py [--ecrire]   (sans --ecrire = a blanc)
"""
import json, sys, io, collections
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
ECRIRE = '--ecrire' in sys.argv
SRC = 'scripts/data/tournee_marques_2026-12/a_importer.json'
DB = 'data/machines.json'
OVF = {
    'Excavatrice': 'excavatrice', 'Pompe a Beton': 'pompe-a-beton', 'Grue Mobile': 'grue-mobile',
    'Camion Girafe (Boom Truck)': 'camion-girafe', 'Telehandler': 'telehandler', 'Foreuse': 'foreuse',
    'Camion Vacuum': 'camion-vacuum', 'Retrocaveuse': 'retrocaveuse', 'Loader': 'loader',
    'Nacelle': 'nacelle', 'Tracteur': 'tracteur',
}

# Registre des familles de grues (outillage) : toute grue ajoutee doit y etre inscrite,
# sinon six scripts grues_*.py plantent sur KeyError.
FAM_PATH = 'scripts/data/grues_familles.json'
FAM_MARQUE = {'Hoeflon': 'Mini / araignee', 'Jekko': 'Mini / araignee', 'UNIC': 'Mini / araignee',
              'JMG Cranes': 'Carry-deck / industrielle', 'Valla': 'Carry-deck / industrielle',
              'Terex Franna': 'Carry-deck / industrielle'}


def famille_grue(r):
    if r['fab'] in FAM_MARQUE:
        return FAM_MARQUE[r['fab']]
    if r['fab'] == 'Sennebogen':
        n = (r.get('notes') or '').lower()
        return 'Chenilles telescopique' if 'telescopique' in n else 'Chenilles treillis'
    raise SystemExit('famille de grue inconnue : %s %s' % (r['fab'], r['modele']))


fam = json.load(open(FAM_PATH, encoding='utf-8'))
fam_ajouts = 0
rows = json.load(open(SRC, encoding='utf-8'))
db = json.load(open(DB, encoding='utf-8'))
ovs = {}
ajouts, collisions, notes = [], [], 0
for r in rows:
    t, fab, mod = r['type'], r['fab'], r['modele']
    T = db[t]
    if fab.startswith('_'):
        raise SystemExit('nom de fabricant invalide : %r' % fab)
    if t == 'Grue Mobile':
        k = '%s|%s' % (fab, mod)
        if k not in fam:
            fam[k] = famille_grue(r); fam_ajouts += 1
    for a in r['annees']:
        y = str(a)
        if mod in T.get(fab, {}).get(y, {}):
            collisions.append((t, fab, y, mod)); continue
        T.setdefault(fab, {}).setdefault(y, {})[mod] = dict(r['specs'])
        ajouts.append((t, fab, y, mod))
        if r.get('notes'):
            slug = OVF[t]
            if slug not in ovs:
                ovs[slug] = json.load(open('data/overrides/%s.json' % slug, encoding='utf-8'))
            o = ovs[slug].setdefault(t, {}).setdefault(fab, {}).setdefault(y, {}).setdefault(mod, {})
            if '_notes' not in o:
                o['_notes'] = r['notes']; notes += 1

print('A BLANC' if not ECRIRE else 'ECRITURE')
print('entrees ajoutees : %d  (modeles : %d)' % (len(ajouts), len({(t, f, m) for t, f, _, m in ajouts})))
c = collections.Counter((t, f) for t, f, _, _ in ajouts)
for t in sorted({t for t, _ in c}):
    print('  %s : %s' % (t, ', '.join('%s %d' % (f, n) for (tt, f), n in sorted(c.items()) if tt == t)))
print('notes :', notes)
print('familles de grues inscrites :', fam_ajouts, dict(collections.Counter(fam[k] for k in fam if k.split('|')[0] in set(FAM_MARQUE) | {'Sennebogen'})))
print('collisions (deja en BD, non touchees) :', collisions)
if ECRIRE:
    with open(DB, 'w', encoding='utf-8', newline='') as f:
        json.dump(db, f, ensure_ascii=False, separators=(',', ':'))
    for slug, o in ovs.items():
        with open('data/overrides/%s.json' % slug, 'w', encoding='utf-8', newline='') as f:
            json.dump(o, f, ensure_ascii=False, separators=(',', ':'))
    with open(FAM_PATH, 'w', encoding='utf-8', newline='') as f:
        json.dump(fam, f, ensure_ascii=False, indent=1)
    print('ecrit :', DB, ', '.join('data/overrides/%s.json' % s for s in ovs))
