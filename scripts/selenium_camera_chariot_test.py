# -*- coding: utf-8 -*-
"""Soumission : caméra de chariot élévateur, choix en cascade (Steve, 2026-11-12). APERÇU.

Verifie :
  1. compte hors apercu : pas de type « Chariot elevateur » ;
  2. apercu : cocher Chariot ouvre la fenetre, statut CHARIOT, etape 1 seule visible,
     prix affiches avant tout choix (« Prix a venir » si absent) ;
  3. cascade : fourche -> etape 2 ; cabine -> etape 3 ; moniteur -> etape 4 ; batteries -> etape 5 ;
  4. recommandations : 2 par camera (batteries), 1 par camera (chargeurs), recalculees ;
  5. « Pas de camera » aux fourches ET a la cabine : envoi bloque (au moins une camera) ;
  6. lignes et bloc Epicor (1300-0125 x2 si avant + arriere) ;
  7. exclusivite avec la grue et avec Recul ; panier ; anglais ; aucune erreur JS SEVERE.

    py -3.12 scripts/selenium_camera_chariot_test.py [--live]
"""
import sys, io, os, threading, http.server, socketserver, time
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8794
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
from _prix_test import PRIX, installer_prix, SESSION_TEST_JS   # prix : serveur simule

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


try:
    print('1. compte quelconque (offert a tous depuis le 2026-11-16)')
    sans_machine(apercu=False)
    check('type Chariot elevateur offert a tous', J("return [].some.call(selectType.options, function(o){return o.value==='__chariot__';});"))
    check('« Autre machine » : fenetre chariot cachee', not vis('cam-chariot'))

    print('2. apercu : type Chariot elevateur')
    sans_machine()
    check('type nomme Chariot élévateur', J("return selectType.options[selectType.selectedIndex].textContent;") == 'Chariot élévateur')
    check('pas de fabricant / modele / annee', not vis('select-fabricant') and not vis('select-modele') and not vis('select-annee'))
    check('autres cameras masquees', not vis('cam-recul') and not vis('cam-quad') and not vis('cam-360-choix'))
    check('description facultative', 'facultatif' in J("return document.querySelector('label[for=soumission-equipement]').textContent;"))
    check('fenetre chariot visible', vis('cam-chariot'))
    check('fenetre grue cachee', not vis('cam-grue'))
    check('note « a venir » cachee', not vis('cam-equip-note'))
    check('statut CHARIOT', J("return document.querySelector('#toggle-camera .toggle-status').textContent;") == 'CHARIOT')
    check('etape 1 seule visible', vis('ch-etape-1') and not vis('ch-etape-2') and not vis('ch-etape-5'))
    prix = J("var o={}; document.querySelectorAll('#cam-chariot .grue-prix').forEach(function(e){o[e.dataset.code]=e.textContent;}); return o;")
    print('     prix affiches :', prix)
    check('prix de chaque code rempli (montant ou « Prix a venir »)', all(v.strip() for v in prix.values()) and len(prix) == 9)
    check('quantite generale cachee', not vis('cam-qte-box'))

    print('3. cascade')
    cliquer('ch-fourche-0126')
    check('etape 2 visible apres fourche', vis('ch-etape-2') and not vis('ch-etape-3'))
    cliquer('ch-cab-avant'); cliquer('ch-cab-arriere')
    check('etape 3 visible apres cabine', vis('ch-etape-3') and not vis('ch-etape-4'))
    cliquer('ch-mon-7')
    check('etape 4 visible apres moniteur', vis('ch-etape-4') and not vis('ch-etape-5'))

    print('4. recommandations (3 cameras)')
    check('batteries : 6 au total', '6 au total' in texte('ch-reco-batt'))
    check('chargeurs : 3', 'recommandée : 3' in texte('ch-reco-charg'))
    saisir('ch-batt-10', '6')
    check('etape 5 visible apres batteries', vis('ch-etape-5'))
    check('envoi bloque sans chargeur', J("return window.chariotManquant();") is True)
    saisir('ch-chargeur', '3')
    check('envoi permis', J("return window.chariotManquant();") is False)

    print('6. lignes')
    L = lignes()
    print('     ', L)
    attendu = ['1300-0126 | Caméra sur la fourche', '1300-0125 | Caméra sur la cabine (arrière + avant) ×2',
               '1300-0100 | Moniteur 7 po', '1300-0140 | Batterie mobile 10 h ×6', '1300-0141 | Chargeur ×3']
    check('lignes attendues', L == attendu)
    ep = J("return epicorBlockText();")
    print('      Epicor :', repr(ep))
    check('Epicor : quantites', '1300-0125\t2' in ep and '1300-0140\t6' in ep and '1300-0141\t3' in ep and '1300-0126\t1' in ep)

    print('6b. option aimants')
    check('cabine : arriere avant avant', J("var e=document.querySelectorAll('#ch-etape-2 .ch-mode-ch input[type=checkbox]'); return e[0].id+','+e[2].id;") == 'ch-cab-arriere,ch-cab-avant')
    check('aimants arriere/avant visibles (cameras cochees)', vis('ch-aim-arriere') and vis('ch-aim-avant'))
    check('aimants rack caches (fourche 0126)', not vis('ch-aim-rack'))
    cliquer('ch-aim-arriere'); cliquer('ch-aim-avant')
    L = lignes()
    print('     ', L)
    check('aimants : 4 AT0001 et 4 ecrous (2 cameras)', 'AT0001 | Aimants (2 par caméra) ×4' in L and '93625A250 | Écrous nylon M6 (2 par caméra) ×4' in L)
    ep = J("return epicorBlockText();")
    check('Epicor : AT0001 4 et 93625A250 4', 'AT0001	4' in ep and '93625A250	4' in ep)
    # Prix par camera = 2 aimants AT0001 + 2 ecrous 93625A250, lus dans la liste maitresse
    # (il etait ecrit en dur a 24,00 $ = 2 x 12 $ ; AT0001 vaut 13,97 $ depuis la liste 2027).
    _pc = 2 * PRIX['AT0001']['item'] + 2 * (PRIX.get('93625A250', {}).get('item') or 0)
    _pa = ('%.2f' % _pc).replace('.', ',') + ' $ / caméra'
    _vu = J("return document.querySelector('#ch-aim-arriere-lab .grue-prix').textContent;")
    print('      prix aimants :', repr(_vu), '| attendu :', repr(_pa))
    check('prix aimant affiche %s' % _pa, _pa in _vu)
    check('aimants + ecrous a 0 $ : total pas « a valider »', J("return lignesFacturables().every(function(l){return !l.prixAValider;});"))
    cliquer('ch-aim-avant')
    check('1 camera aimantee : x2', 'AT0001 | Aimants (2 par caméra) ×2' in lignes())

    print('   rack + cabine arriere seulement + 30 h')
    cliquer('ch-fourche-0127'); cliquer('ch-cab-avant'); saisir('ch-batt-10', ''); saisir('ch-batt-30', '4')
    check('reco batteries 4 (2 cameras)', '4 au total' in texte('ch-reco-batt'))
    check('aimants rack visibles (0127)', vis('ch-aim-rack'))
    check('aimants avant decoches avec la camera avant', not J("return document.getElementById('ch-aim-avant').checked;") and not vis('ch-aim-avant'))
    cliquer('ch-aim-rack')
    check('rack + arriere aimantes : x4', 'AT0001 | Aimants (2 par caméra) ×4' in lignes())
    L = lignes()
    print('     ', L)
    check('lignes rack', L[:2] == ['1300-0127 | Caméra sur le rack entre les fourches', '1300-0125 | Caméra sur la cabine (arrière)']
          and '1300-0240 | Batterie mobile 30 h ×4' in L)

    print('5. aucune camera')
    cliquer('ch-fourche-aucune'); cliquer('ch-cab-aucune')
    check('« Pas de camera » cabine decoche Arriere', not J("return document.getElementById('ch-cab-arriere').checked;"))
    check('envoi bloque : aucune camera', J("return window.chariotManquant();") is True)
    check('message « au moins une camera »', 'au moins une caméra' in texte('ch-msg'))
    cliquer('ch-cab-avant')
    check('Avant decoche « Pas de camera »', not J("return document.getElementById('ch-cab-aucune').checked;"))
    check('envoi permis avec 1 camera', J("return window.chariotManquant();") is False)

    print('7. panier')
    etat = J("return etatEcran();")
    J("restaurerEtat(arguments[0]);", etat)
    time.sleep(1)
    J("APERCU_COMPTES.push('t@e'); majCamEquip(selectType.value);")
    J("restaurerEtat(arguments[0]);", etat)
    time.sleep(1)
    L2 = lignes()
    print('      ', L2)
    check('etat restaure', any(l.startswith('1300-0125') for l in L2) and vis('cam-chariot'))

    print('8. changement de type')
    J("selectType.value='__sans_machine__'; doTypeChange();")
    time.sleep(0.5)
    check('Autre machine : fenetre chariot cachee et choix vides', not vis('cam-chariot') and not J("return !!document.querySelector('input[name=\"ch-fourche\"]:checked');"))
    check('Autre machine : cameras normales de retour', vis('cam-recul'))
    J("selectType.value='__chariot__'; doTypeChange();")
    time.sleep(0.5)
    check('retour au chariot : fenetre ouverte', vis('cam-chariot'))

    print('9. anglais')
    J("if (typeof i18n !== 'undefined') { i18n.setLang('en'); }")
    time.sleep(0.5)
    check('titre anglais (Forklift camera)', 'Forklift camera' in J("return document.querySelector('#cam-chariot .cam-calc-titre').textContent;"))

    sev = [l for l in dv.get_log('browser') if l['level'] == 'SEVERE' and ('127.0.0.1' in l['message'] or 'github.io' in l['message'])
           and 'favicon' not in l['message'] and 'script.google' not in l['message']]
    for l in sev:
        print('      ', l['message'][:200])
    check('aucune erreur JS SEVERE', not sev)
finally:
    dv.quit()

print('RESULTAT:', 'OK' if not fails else 'ECHEC (%d) : %s' % (len(fails), fails))
sys.exit(1 if fails else 0)
