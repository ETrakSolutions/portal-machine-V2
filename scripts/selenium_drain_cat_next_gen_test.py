# -*- coding: utf-8 -*-
"""Verifie EN NAVIGATEUR que le drain hydraulique (1500-0009) suit la decision
Caterpillar Next Gen (2026-11-06) : absent sur les Next Gen, inchange ailleurs.
Fiche machine (tr[data-kit="drain"]) ET kit de soumission (getKitSummary).
Usage : python scripts/selenium_drain_cat_next_gen_test.py [BASE_URL]
"""
import sys, io, time
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

BASE = sys.argv[1] if len(sys.argv) > 1 else 'https://etraksolutions.github.io/portal-machine-V2'

# (fabricant, annee, modele, drain attendu, justification)
CAS = [
    ('Caterpillar', '2018', '320',      False, 'Next Gen 162 HP'),
    ('Caterpillar', '2026', '320',      False, 'Next Gen'),
    ('Caterpillar', '2017', '320',      True,  'ancienne generation 138 HP, drain par override'),
    ('Caterpillar', '2026', '320 GC',   False, 'Next Gen'),
    ('Caterpillar', '2017', '320 GC',   True,  'decision : 2017 garde le drain'),
    ('Caterpillar', '2019', '336',      False, 'Next Gen 311 HP'),
    ('Caterpillar', '2018', '336',      True,  'ancienne generation 263 HP, drain par override'),
    ('Caterpillar', '2017', '336',      True,  'ancienne generation, drain par override'),
    ('Caterpillar', '2018', '336 GC',   False, 'GC = Next Gen seulement'),
    ('Caterpillar', '2022', '315',      False, 'Next Gen'),
    ('Caterpillar', '2024', '315 GC',   False, 'Next Gen'),
    ('Caterpillar', '2019', '308 CR',   False, 'ex-308 2019, Next Gen'),
    ('Caterpillar', '2023', '308 CR',   False, 'mini Next Gen'),
    ('Caterpillar', '2026', '308 CR',   False, 'mini Next Gen'),
    ('Caterpillar', '2018', '308E2 CR', True,  'ex-308 2018, ancienne generation'),
    ('Caterpillar', '2015', '308E2 CR', True,  'ex-308 2015, ancienne generation'),
    ('Caterpillar', '2024', '316F L',   True,  'ex-316, ancienne generation (series CAT0316E/F)'),
    ('Caterpillar', '2026', '320LU',    True,  'non Next Gen, inchange'),
    ('Caterpillar', '2019', '336F L',   True,  'serie F, inchange'),
    ('Caterpillar', '2024', '350',      True,  'Cat ne le dit pas Next Gen, inchange'),
    ('Caterpillar', '2024', '315FL',    True,  'ancienne generation, inchange'),
    ('Caterpillar', '2026', '315FL',    True,  'ancienne generation, drain remis 2026-11-06'),
    ('Caterpillar', '2025', '315FL',    True,  'ancienne generation, drain remis 2026-11-06'),
    ('Caterpillar', '2026', '316F L',   True,  'ancienne generation, drain remis 2026-11-06'),
    ('Case',        '2026', 'CX210E',   True,  'autre marque, non-regression'),
    ('Komatsu',     '2020', 'PC138USLC-11', False, 'Komatsu : jamais de drain (Steve, 2026-12-01)'),
    ('Komatsu',     '2010', 'PC138USLC-8',  False, 'Komatsu : jamais de drain'),
    ('Komatsu',     '2025', 'PC2000-11',    False, 'Komatsu : jamais de drain (attrape par PC200)'),
]

opts = Options()
for a in ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1500,1000']:
    opts.add_argument(a)
opts.set_capability('goog:loggingPrefs', {'browser': 'ALL'})
dv = webdriver.Chrome(options=opts)
fails = []


def check(label, cond):
    print(('  [OK] ' if cond else '  [X ] ') + label)
    if not cond:
        fails.append(label)


CHOISIR = ("var s=document.getElementById(arguments[0]); if(!s) return false;"
           "for (var i=0;i<s.options.length;i++){ if(s.options[i].value===arguments[1]){"
           "  s.selectedIndex=i; s.dispatchEvent(new Event('change',{bubbles:true})); return true; } }"
           "return false;")


def choisir(sid, val, delai=30):
    fin = time.time() + delai
    while time.time() < fin:
        if dv.execute_script(CHOISIR, sid, val):
            return True
        time.sleep(0.3)
    return False


try:
    dv.get(BASE + '/index.html')
    dv.execute_script("localStorage.setItem('portal_user', JSON.stringify("
                      "{role:'super_admin', email:'t@e', name:'T', permissions:{modifBom:true}}));")
    dv.get(BASE + '/machine.html')
    WebDriverWait(dv, 90).until(lambda d: d.execute_script(
        "return (typeof machinesData !== 'undefined') && Object.keys(machinesData).length > 0;"))
    print('machine.html charge depuis le site en ligne\n')

    for fab, an, mod, attendu, pourquoi in CAS:
        ok = True
        for sid, val in (('select-type', 'Excavatrice'), ('select-fabricant', fab),
                         ('select-annee', an), ('select-modele', mod)):
            if not choisir(sid, val):
                check('selection %s = %s (%s %s)' % (sid, val, fab, mod), False)
                ok = False
                break
        if not ok:
            continue
        time.sleep(1.4)
        # etat REELLEMENT rendu : ligne visible ? pastille rouge cochee ?
        etat = dv.execute_script(
            "var tr=document.querySelector('.kit-table tbody tr[data-kit=\"drain\"]');"
            "if(!tr) return {absent:true};"
            "var vis = tr.offsetParent !== null && tr.style.display !== 'none';"
            "var red = tr.querySelector('.radio-red');"
            "return {visible:vis, rouge: !!(red && red.checked),"
            "        pn:(tr.querySelector('.kit-code')||{}).textContent||''};")
        libelle = '%s %s (%s) — %s' % (fab, mod, an, pourquoi)
        if attendu:
            check('%s : ligne drain VISIBLE' % libelle, etat.get('visible') is True)
            check('%s : pastille ROUGE (obligatoire)' % libelle, etat.get('rouge') is True)
            check('%s : code 1500-0009' % libelle, '1500-0009' in (etat.get('pn') or ''))
        else:
            check('%s : ligne drain MASQUEE' % libelle, etat.get('visible') is False)

    # --- 2) soumission : le kit facture doit contenir (ou non) le 1500-0004 ---
    # On appelle getKitSummary(), la fonction qui construit reellement le kit envoye,
    # plutot que de lire le texte de la page : le kit n est rendu qu a la generation.
    print('\n--- kit de soumission (getKitSummary) ---')
    dv.get(BASE + '/soumission.html')
    WebDriverWait(dv, 90).until(lambda d: d.execute_script(
        "return (typeof machinesData !== 'undefined') && Object.keys(machinesData || {}).length > 0;"))
    for fab, an, mod, attendu, pourquoi in CAS:
        for sid, val in (('select-type', 'Excavatrice'), ('select-fabricant', fab),
                         ('select-modele', mod), ('select-annee', an)):
            choisir(sid, val)
        time.sleep(1.8)
        items = dv.execute_script(
            "var s=machinesData['Excavatrice'][arguments[0]][arguments[1]][arguments[2]]||{};"
            "return getKitSummary('Excavatrice',arguments[0],arguments[2],s);", fab, an, mod) or []
        dr = [i for i in items if '0009' in (i.get('code') or '')]
        lib = '%s %s (%s)' % (fab, mod, an)
        if attendu:
            check('%s : 1500-0009 au kit de soumission, Obligatoire' % lib,
                  len(dr) == 1 and dr[0].get('status') == 'Obligatoire')
        else:
            check('%s : 1500-0009 absent du kit de soumission' % lib, not dr)

    errs = [x for x in dv.get_log('browser')
            if x['level'] == 'SEVERE' and 'favicon' not in x['message']]
    check('aucune erreur JS SEVERE (%d)' % len(errs), not errs)
    if errs:
        for e in errs[:5]:
            print('     ', e['message'][:160])
except Exception as e:
    print('!! ERREUR:', type(e).__name__, e)
    fails.append(str(e))
finally:
    dv.quit()

print('\nRESULTAT:', 'OK' if not fails else 'ECHEC (%d)' % len(fails))
sys.exit(0 if not fails else 1)
