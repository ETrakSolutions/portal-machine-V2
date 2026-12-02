# -*- coding: utf-8 -*-
"""Verifie EN NAVIGATEUR l'import de la tournee des marques absentes du 2026-12-02
(1 025 modeles, 2 050 entrees, 9 types).

Pour un echantillon couvrant chaque type (dont Yuchai, la marque qui a declenche la tournee) :
la machine se choisit dans machine.html (type > fabricant > annee > modele), une valeur
publiee s'affiche, la note « distribution a confirmer » apparait sur les marques douteuses,
les nouvelles categories de nacelle s'affichent. En soumission (getKitSummary) : le 1500-0004
(mini) est facture sur une excavatrice <= 5 t et absent au-dessus. Controle database.html et
l'absence d'erreur JS.

Usage : python scripts/selenium_import_tournee_marques_2026_12_test.py           (http://localhost:8083)
        python scripts/selenium_import_tournee_marques_2026_12_test.py --fichier (copie locale, sans serveur)
        python scripts/selenium_import_tournee_marques_2026_12_test.py --live    (site en ligne)
"""
import sys, io, time, os, pathlib
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait

if '--live' in sys.argv:
    BASE = 'https://etraksolutions.github.io/portal-machine-V2'
elif '--fichier' in sys.argv:
    BASE = pathlib.Path(os.getcwd()).as_uri()
else:
    BASE = 'http://localhost:8083'
DOUTE = 'Distribution nord-américaine à confirmer'
# (type, fabricant, annee, modele, texte attendu dans la page, note attendue ou None)
CAS = [
    ('Excavatrice', 'Yuchai', '2026', 'U17', '1720 kg', DOUTE),
    ('Excavatrice', 'Yuchai', '2025', 'YC215', '22300 kg', DOUTE),
    ('Excavatrice', 'Sunward', '2026', 'SWE 215F', '21800 kg', None),
    ('Excavatrice', 'Kato', '2026', 'HD30V5', '3213 kg', None),
    ('Excavatrice', 'Eurocomach', '2026', '35ZT', '3480 kg', DOUTE),
    ('Retrocaveuse', 'Kubota', '2026', 'M62', 'M62', None),
    ('Telehandler', 'Magni', '2026', 'HTH 22.31', 'HTH 22.31', None),
    ('Camion Girafe (Boom Truck)', 'Fassi', '2025', 'F120B.2 e-dynamic', 'F120B.2 e-dynamic', None),
    ('Grue Mobile', 'Jekko', '2026', 'SPX650', 'Chenilles', None),
    ('Nacelle', 'Terex Utilities', '2026', 'TM125', 'Nacelle sur camion', None),
    ('Nacelle', 'Teupen', '2026', None, 'Araignée (chenilles)', None),
    ('Foreuse', 'Fraste', '2026', None, None, None),
    ('Camion Vacuum', 'Guzzler', '2026', None, None, None),
    ('Tracteur', 'Lovol', '2026', 'TB504', 'TB504', None),
]
# (fabricant, annee, modele, 0004 attendu ?)
MINI = [('Yuchai', '2026', 'U17', True), ('Rippa', '2026', 'R22', True),
        ('Yuchai', '2026', 'YC215', False), ('Sunward', '2026', 'SWE 335F', False)]

o = Options()
for a in ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1500,1000']:
    o.add_argument(a)
if '--fichier' in sys.argv:
    o.add_argument('--allow-file-access-from-files')
o.set_capability('goog:loggingPrefs', {'browser': 'ALL'})
dv = webdriver.Chrome(options=o)
fails = []


def check(label, cond):
    print(('  [OK] ' if cond else '  [X ] ') + label)
    if not cond:
        fails.append(label)


CH = ("var s=document.getElementById(arguments[0]);if(!s)return false;"
      "for(var i=0;i<s.options.length;i++){if(s.options[i].value===arguments[1]||s.options[i].text.trim()===arguments[1]){"
      "s.selectedIndex=i;s.dispatchEvent(new Event('change',{bubbles:true}));return true;}}return false;")


def choisir(sid, val, delai=30):
    fin = time.time() + delai
    while time.time() < fin:
        if dv.execute_script(CH, sid, val):
            return True
        time.sleep(0.3)
    return False


def premier_modele(t, f, y):
    return dv.execute_script("var m=machinesData[arguments[0]][arguments[1]][arguments[2]];"
                             "return Object.keys(m).sort()[0];", t, f, y)


try:
    print('Site :', BASE)
    dv.get(BASE + '/index.html')
    dv.execute_script("localStorage.setItem('portal_user',JSON.stringify("
                      "{role:'super_admin',email:'t@e',name:'T',permissions:{modifBom:true}}));")
    dv.get(BASE + '/machine.html')
    WebDriverWait(dv, 120).until(lambda d: d.execute_script(
        "return typeof machinesData!=='undefined'&&Object.keys(machinesData).length>0;"))
    marques = dv.execute_script(
        "var r={};for(var t in machinesData){r[t]=Object.keys(machinesData[t]).filter(function(f){return f[0]!=='_';}).length;}return r;")
    print('marques par type :', marques)
    check('Yuchai present en Excavatrice', dv.execute_script("return !!machinesData['Excavatrice']['Yuchai'];"))
    for t, fab, an, mod, attendu, note in CAS:
        mod = mod or premier_modele(t, fab, an)
        ok = all(choisir(s, v) for s, v in (('select-type', t), ('select-fabricant', fab),
                                            ('select-annee', an), ('select-modele', mod)))
        check('%s > %s %s (%s) : selectionnable' % (t, fab, mod, an), ok)
        if not ok:
            continue
        time.sleep(1.6)
        txt = dv.execute_script("return document.body.innerText;")
        if attendu:
            check('%s %s : affiche « %s »' % (fab, mod, attendu), attendu in txt)
        if note:
            nv = dv.execute_script("var t=document.getElementById('notes-textarea');return t?t.value:'';")
            check('%s %s : note de distribution' % (fab, mod), note in nv)

    dv.get(BASE + '/soumission.html')
    WebDriverWait(dv, 120).until(lambda d: d.execute_script(
        "return typeof machinesData!=='undefined'&&Object.keys(machinesData||{}).length>0;"))
    time.sleep(2)
    for fab, an, mod, mini in MINI:
        for s, v in (('select-type', 'Excavatrice'), ('select-fabricant', fab), ('select-modele', mod), ('select-annee', an)):
            choisir(s, v)
        time.sleep(1.8)
        it = dv.execute_script(
            "var s=machinesData['Excavatrice'][arguments[0]][arguments[1]][arguments[2]]||{};"
            "return getKitSummary('Excavatrice',arguments[0],arguments[2],s);", fab, an, mod) or []
        codes = [(i.get('code'), i.get('status')) for i in it]
        print('     ', fab, mod, codes)
        a4 = any(str(c).startswith('1500-0004') and st == 'Obligatoire' for c, st in codes)   # code « 1500-0004-Install »
        check('%s %s : 1500-0004 %s (kit %d lignes)' % (fab, mod, 'facture' if mini else 'absent', len(codes)), a4 == mini)
        check('%s %s : kit de base 1500-0000 present' % (fab, mod), any(str(c).endswith('0000') for c, _ in codes))

    dv.get(BASE + '/database.html')
    time.sleep(8)
    errs = [x for x in dv.get_log('browser') if x['level'] == 'SEVERE' and 'favicon' not in x['message']]
    check('aucune erreur JS SEVERE (%d)' % len(errs), not errs)
    for e in errs[:5]:
        print('     ', e['message'][:160])
except Exception as e:
    print('!! ERREUR', type(e).__name__, e)
    fails.append(str(e))
finally:
    dv.quit()
print('\nRESULTAT:', 'OK' if not fails else 'ECHEC (%d)' % len(fails))
sys.exit(0 if not fails else 1)
