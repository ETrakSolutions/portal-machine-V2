# -*- coding: utf-8 -*-
"""Loader HITACHI : l'imprimante thermique est la Z01B-0072 (support tablette et imprimante
pour loader Hitachi), au meme prix que la 1200-0014 (Steve, 2026-12-01).
Les autres fabricants et la retrocaveuse gardent la 1200-0014."""
import sys, io, os, json, threading, http.server, socketserver, time
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8798
BASE = 'http://127.0.0.1:%d' % PORT
os.chdir(REPO)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


socketserver.ThreadingTCPServer.daemon_threads = True
httpd = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), Quiet)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
sys.path.insert(0, os.path.join(REPO, 'scripts'))
from _prix_test import PRIX, installer_prix, SESSION_TEST_JS

opts = Options()
for a in ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1500,1100']:
    opts.add_argument(a)
opts.set_capability('goog:loggingPrefs', {'browser': 'ALL'})
dv = webdriver.Chrome(options=opts)
installer_prix(dv)
fails = []


def check(l, c):
    print(('  [OK] ' if c else '  [X ] ') + l)
    if not c:
        fails.append(l)


CH = ("var s=document.getElementById(arguments[0]); if(!s) return false;"
      "for (var i=0;i<s.options.length;i++){ if(s.options[i].value===arguments[1]){"
      "  s.selectedIndex=i; s.dispatchEvent(new Event('change',{bubbles:true})); return true; } }"
      "return false;")


def choisir(page, typ, fab, annee, modele):
    dv.get(BASE + '/' + page)
    WebDriverWait(dv, 60).until(lambda d: d.execute_script(
        "return (typeof machinesData !== 'undefined') && Object.keys(machinesData).length > 0;"))
    ordre = (('select-type', typ), ('select-fabricant', fab), ('select-modele', modele), ('select-annee', annee)) if page == 'soumission.html' \
        else (('select-type', typ), ('select-fabricant', fab), ('select-annee', annee), ('select-modele', modele))
    for sid, val in ordre:
        fin = time.time() + 25
        while not dv.execute_script(CH, sid, val):
            if time.time() > fin:
                return False
            time.sleep(0.3)
    time.sleep(1.5)
    return True


def soumission(typ, fab, annee, modele):
    check('selection %s %s %s %s' % (typ, fab, modele, annee), choisir('soumission.html', typ, fab, annee, modele))
    dv.execute_script("document.getElementById('bal-imp-therm').click();")
    time.sleep(1.2)
    corps = dv.execute_script("return document.body.innerText;")
    kit = dv.execute_script("var p=photoMachine(); return texteMachine(p) + String.fromCharCode(10) + texteEpicor(p.epicor);")
    return corps, kit


OPT = """var s=document.getElementById('options-compat-section'); if(!s) return [];
return [...s.querySelectorAll('.optm-carte')].filter(c=>c.querySelector('.optm-titre').textContent.indexOf('Balance')===0)
  .flatMap(c=>[...c.querySelectorAll('.optm-ligne')].map(x=>x.querySelector('.optm-code').textContent));"""

try:
    check('prix maitre Z01B-0072 = 1200-0014 (%s / %s)' % (PRIX.get('Z01B-0072'), PRIX.get('1200-0014')),
          PRIX.get('Z01B-0072', {}).get('item') == PRIX['1200-0014']['item'] == 1470 and PRIX['Z01B-0072'].get('itemUS') == PRIX['1200-0014']['itemUS'])
    dv.get(BASE + '/index.html')
    dv.execute_script(SESSION_TEST_JS + "localStorage.setItem('portal_lang','fr');")

    print('--- 1) Soumission, loader Hitachi ZW180-7 (2023) ---')
    corps, kit = soumission('Loader', 'Hitachi', '2023', 'ZW180-7')
    check('Z01B-0072 au recapitulatif', 'Z01B-0072' in corps)
    check('1200-0014 absente', '1200-0014' not in corps and '1200-0014' not in kit)
    check('Z01B-0072 dans le courriel et le bloc Epicor', 'Z01B-0072  ' in kit and 'Z01B-0072\t' in kit)
    check('prix 1 470 affiche', '1 470,00' in corps or '1470' in corps.replace(' ', '').replace(' ', ''))

    print('--- 2) Soumission, loader LiuGong 835HV (2023) : 1200-0014 inchangee ---')
    corps, kit = soumission('Loader', 'LiuGong', '2023', '835HV')
    check('1200-0014 au recapitulatif', '1200-0014' in corps and 'Z01B-0072' not in corps)

    print('--- 3) Fiche machine, options compatibles ---')
    dv.execute_script("localStorage.setItem('portal_user', JSON.stringify({role:'vente_interne', email:'t@e', name:'T', permissions:{}}));")
    choisir('machine.html', 'Loader', 'Hitachi', '2023', 'ZW180-7')
    c = dv.execute_script(OPT)
    check('Hitachi : %s' % c, 'Z01B-0072' in c and '1200-0014' not in c)
    choisir('machine.html', 'Loader', 'LiuGong', '2023', '835HV')
    c = dv.execute_script(OPT)
    check('LiuGong : %s' % c, '1200-0014' in c and 'Z01B-0072' not in c)

    errs = [e for e in dv.get_log('browser') if e['level'] == 'SEVERE' and 'favicon' not in e['message']]
    check('aucune erreur JS SEVERE (%d)' % len(errs), not errs)
    for e in errs[:4]:
        print('     ', e['message'][:200])
except Exception as e:
    print('!! ERREUR:', type(e).__name__, e)
    fails.append(str(e))
finally:
    dv.quit()

print('\nRESULTAT:', 'OK' if not fails else 'ECHEC (%d)' % len(fails))
sys.exit(0 if not fails else 1)
