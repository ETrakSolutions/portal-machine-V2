# -*- coding: utf-8 -*-
"""Soumission, types « Autre machine » et « Chariot élévateur » : UNE seule quantité à remplir.

Le champ « Nombre d'unités pour cette machine » ne multiplie rien sans machine (les
quantités sont saisies sur chaque caméra : décision de Steve, 2026-09-29). Il était
pourtant affiché et obligatoire, à côté du champ « Quantité » de la caméra : un vendeur
qui mettait 3 unités et laissait la quantité à 1 envoyait 1 caméra à Epicor, alors que
le courriel et le panier annonçaient « 3 × ». Demande de Jacquot, 2026-12-01.

Vérifie :
  1. Autre machine : « Nombre d'unités » caché, « Quantité » de la caméra visible ;
  2. quantité 3 -> tableau, bloc Epicor et panier disent 3 (pas de « 3 × » fantôme) ;
  3. l'ajout au panier passe sans « Nombre d'unités » ;
  4. Chariot élévateur : « Nombre d'unités » caché aussi ;
  5. retour à une vraie machine : « Nombre d'unités » revient, obligatoire, et multiplie ;
  6. aucune erreur JS SEVERE.

    py -3.12 scripts/selenium_quantite_autre_machine_test.py [--live]
"""
import sys, io, os, threading, http.server, socketserver, time
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8797
LIVE = 'https://etraksolutions.github.io/portal-machine-V2'
SUR_LE_LIVE = '--live' in sys.argv
BASE = LIVE if SUR_LE_LIVE else 'http://127.0.0.1:%d' % PORT
os.chdir(REPO)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


if not SUR_LE_LIVE:
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), Quiet)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
print('CIBLE :', BASE)
sys.path.insert(0, os.path.join(REPO, 'scripts'))
from _prix_test import installer_prix, SESSION_TEST_JS   # prix : serveur simule

opts = Options()
for a in ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1500,1100']:
    opts.add_argument(a)
opts.set_capability('goog:loggingPrefs', {'browser': 'ALL'})
dv = webdriver.Chrome(options=opts)
installer_prix(dv)
fails = []


def check(label, cond):
    print(('  [OK] ' if cond else '  [X ] ') + label)
    if not cond:
        fails.append(label)


J = dv.execute_script


def vis(i):
    return J("var e=document.getElementById(arguments[0]); return !!e && e.offsetParent !== null;", i)


def cliquer(i):
    J("document.getElementById(arguments[0]).click();", i)
    time.sleep(0.2)


def saisir(i, v):
    J("var e=document.getElementById(arguments[0]); e.value=arguments[1];"
      "e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true}));", i, v)
    time.sleep(0.2)


def lignes():
    return J("return (window.__selectionRows||[]).map(function(r){return r.code+' | '+r.name;});")


def texte(i):
    return J("return document.getElementById(arguments[0]).textContent;", i)


def sans_machine(apercu=True):
    dv.get(BASE + '/soumission.html')
    J(SESSION_TEST_JS)
    dv.get(BASE + '/soumission.html')
    WebDriverWait(dv, 40).until(lambda d: d.execute_script(
        "return (typeof machinesData !== 'undefined') && Object.keys(machinesData).length > 0 && !!window.chariotLignes;"))
    if apercu:
        J("APERCU_COMPTES.push('t@e'); var v=selectType.value; while (selectType.options.length > 1) selectType.remove(1);"
          " populateTypes(); selectType.value=v;")
    # Type « Chariot elevateur » (Steve, 2026-11-12) : plus de case dans « Autre machine ».
    J("var s=document.getElementById('select-type'); s.value=arguments[0];"
      "s.dispatchEvent(new Event('change',{bubbles:true}));", '__chariot__' if apercu else '__sans_machine__')
    time.sleep(1)
    if not J("return document.getElementById('toggle-camera').classList.contains('open');"):
        J("document.querySelector('#toggle-camera .toggle-label').click();")
    time.sleep(0.3)



def etat(titre):
    print('     ', titre, '| nb visible:', vis('soumission-nb-systemes'), '| qte camera visible:', vis('cam-qte-box'),
          '| Epicor:', repr(J("return epicorBlockText();")))


try:
    print('1. Autre machine + camera de recul : une seule quantite a l ecran')
    sans_machine(apercu=False)
    saisir('soumission-equipement', 'Tracteur de cour')
    cliquer('cam-recul')
    J("var r=document.getElementById('install-etrak-non'); if (r) { r.checked=true; r.dispatchEvent(new Event('change',{bubbles:true})); }")
    time.sleep(0.5)
    etat('apres choix camera')
    check('Quantite de la camera visible', vis('cam-qte-box'))
    check("Nombre d'unites cache", not vis('soumission-nb-systemes'))

    print('2. quantite 3 -> Epicor 3')
    saisir('cam-qte', '3')
    etat('quantite 3')
    check('Epicor : 1300-0001 quantite 3', '1300-0001	3' in J("return epicorBlockText();"))
    check('unitesMachine() = 1 (aucun multiplicateur cache)', J("return unitesMachine();") == 1)

    print('3. ajout au panier sans Nombre d unites')
    J("window.alert=function(m){window.__al=m;}; window.__al='';")
    J("document.getElementById('panier-ajouter').click();"); time.sleep(0.8)
    print('      alerte :', repr(J("return window.__al;")))
    check('machine ajoutee au panier', J("return panier.length;") == 1)
    lib = J("return document.getElementById('panier-liste').textContent;")
    print('      panier :', lib[:200])
    check('panier sans « 3 × » fantome', '3 ×' not in lib)

    print('4. Chariot elevateur')
    J("APERCU_COMPTES.push('t@e'); var v=selectType.value; while (selectType.options.length > 1) selectType.remove(1); populateTypes(); selectType.value=v;")
    J("selectType.value='__chariot__'; doTypeChange();"); time.sleep(1)
    check("Chariot : Nombre d'unites cache", not J("var e=document.getElementById('soumission-nb-systemes'); return !!e && e.closest('.unites-machine').style.display !== 'none';"))
    check('Chariot : unitesMachine() = 1', J("return unitesMachine();") == 1)

    print('5. vraie machine : Nombre d unites inchange')
    CH = ("var s=document.getElementById(arguments[0]); if(!s) return false;"
          "for (var i=0;i<s.options.length;i++){ if(s.options[i].value===arguments[1]){"
          "  s.selectedIndex=i; s.dispatchEvent(new Event('change',{bubbles:true})); return true; } } return false;")
    for sid, v in (('select-type', 'Excavatrice'), ('select-fabricant', 'Caterpillar'), ('select-modele', '320'), ('select-annee', '2024')):
        fin = time.time() + 25
        while time.time() < fin and not J(CH, sid, v):
            time.sleep(0.3)
        # Options deja cochees : la fenetre « Reinitialiser ? » s'ouvre, le vendeur confirme.
        if J("var m=document.getElementById('modal-reset'); return !!m && m.style.display==='flex';"):
            J("document.getElementById('modal-reset-confirm').click();"); time.sleep(0.5)
    time.sleep(1)
    cliquer('lim-hauteur'); time.sleep(0.5)
    etat('excavatrice')
    check("machine : Nombre d'unites visible", vis('soumission-nb-systemes'))
    check('machine : Quantite de la camera cachee', not vis('cam-qte-box'))
    saisir('soumission-nb-systemes', '1'); ep1 = J("return epicorBlockText();")
    saisir('soumission-nb-systemes', '2'); ep2 = J("return epicorBlockText();")
    check('machine : 2 unites changent le bloc Epicor', ep1 != ep2 and ep2.strip() != '')
    saisir('soumission-nb-systemes', '')
    check('machine : Nombre d unites toujours obligatoire', J("return machineEcranValide();") is False)

    sev = [l for l in dv.get_log('browser') if l['level'] == 'SEVERE' and ('127.0.0.1' in l['message'] or 'github.io' in l['message'])
           and 'favicon' not in l['message'] and 'script.google' not in l['message']]
    for l in sev:
        print('      ', l['message'][:200])
    check('aucune erreur JS SEVERE', not sev)
finally:
    dv.quit()

print('RESULTAT:', 'OK' if not fails else 'ECHEC (%d) : %s' % (len(fails), fails))
sys.exit(1 if fails else 0)
