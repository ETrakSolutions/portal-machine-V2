# -*- coding: utf-8 -*-
# Menu OPTION sur les lignes du CATALOGUE de base (_bom._opt), Steve 2026-12-10.
# Cas reel : drain 0009 obligatoire seulement avec la rotation (Kobelco SK350DLC-10 2018).
# 1) Soumission : le VRAI getKitSummary, override injecte, limiteur coche par JS.
# 2) Editeur : menu OPTION present sur chaque ligne du catalogue, choix -> payload._opt.
# Sert le repo LOCAL via http.server.   py -3.12 scripts/selenium_option_catalogue_test.py
import sys, io, time, os, threading, http.server, socketserver
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8781
BASE = 'http://127.0.0.1:%d' % PORT
os.chdir(REPO)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.ThreadingTCPServer.daemon_threads = True
socketserver.ThreadingTCPServer.allow_reuse_address = True
httpd = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), Quiet)
threading.Thread(target=httpd.serve_forever, daemon=True).start()

opts = Options()
for a in ['--headless=new','--no-sandbox','--disable-gpu','--window-size=1400,1000']: opts.add_argument(a)
dv = webdriver.Chrome(options=opts)
fails = []
def check(label, got, exp):
    ok = (got == exp)
    if not ok: fails.append(label)
    print('  [%s] %s : got=%s attendu=%s' % ('OK' if ok else 'X', label, got, exp))

KIT_JS = r"""
var type=arguments[0], fab=arguments[1], model=arguments[2], year=arguments[3], ov=arguments[4], code=arguments[5], lim=arguments[6];
document.querySelectorAll('#toggle-limiteur input[name="limiteur-type"]').forEach(function(c){ c.checked = lim.indexOf(c.value) >= 0; });
var specs=machinesData[type][fab][year][model];
window.currentBomOverrides = ov;
var kit = getKitSummary(type, fab, model, specs);
window.currentBomOverrides = null;
document.querySelectorAll('#toggle-limiteur input[name="limiteur-type"]').forEach(function(c){ c.checked = false; });
for (var i=0;i<kit.length;i++){ if(String(kit[i].code).indexOf(code)>=0) return kit[i].status + (kit[i].optExplicit ? '+opt' : ''); }
return '(absent)';
"""
def ks(type_, fab, model, year, ov, code, lim):
    return dv.execute_script(KIT_JS, type_, fab, model, year, ov, code, lim)

try:
    dv.get(BASE + '/index.html')
    dv.execute_script("localStorage.setItem('portal_user', JSON.stringify({role:'super_admin',email:'t@e',name:'T',permissions:{modifBom:true}}));")
    dv.get(BASE + '/soumission.html')
    WebDriverWait(dv,40).until(lambda x: x.execute_script("return typeof getKitSummary==='function' && typeof catalogueOpt==='function' && Object.keys(machinesData||{}).length>0;"))

    T, F, M, Y = 'Excavatrice', 'Kobelco', 'SK350DLC-10', '2018'
    OV = {'0009': 'r', '_opt': {'0009': 'lim_rotation'}}
    print('--- 1) Soumission %s %s %s ---' % (F, M, Y))
    check('sans override : drain absent (aucun prefixe)', ks(T,F,M,Y,{}, '1500-0009', []), '(absent)')
    check('drain r sans option : obligatoire partout (Hauteur)', ks(T,F,M,Y,{'0009':'r'}, '1500-0009', ['Hauteur']), 'Obligatoire+opt')
    check('drain sans option, aucun limiteur : absent', ks(T,F,M,Y,{'0009':'r'}, '1500-0009', []), '(absent)')
    check('drain lie a la camera par erreur : suit quand meme le limiteur', ks(T,F,M,Y,{'0009':'r','_opt':{'0009':'camera'}}, '1500-0009', ['Hauteur']), 'Obligatoire+opt')
    check('opt rotation, aucun limiteur : absent', ks(T,F,M,Y,OV, '1500-0009', []), '(absent)')
    check('opt rotation, Hauteur seule : absent', ks(T,F,M,Y,OV, '1500-0009', ['Hauteur']), '(absent)')
    check('opt rotation, Rotation : obligatoire', ks(T,F,M,Y,OV, '1500-0009', ['Rotation']), 'Obligatoire+opt')
    check('opt rotation, Hauteur + Rotation (2 cases) : obligatoire', ks(T,F,M,Y,OV, '1500-0009', ['Hauteur','Rotation']), 'Obligatoire+opt')
    check('autres lignes intactes (0000)', ks(T,F,M,Y,OV, '1500-0000', ['Hauteur']), 'Obligatoire')
    # Type generique : 1re ligne du catalogue Loader rattachee a la camera
    code_l = dv.execute_script("var l=machinesData['Loader']._bom_labels;return Object.keys(l)[0].split(' ')[0];")
    pn_l = dv.execute_script("var l=machinesData['Loader']._bom_labels;var k=Object.keys(l)[0];return l[k].pn||('1500-'+k.split(' ')[0]);")
    fl = dv.execute_script("var d=machinesData['Loader'];for(var f in d){if(f==='_bom_labels')continue;for(var y in d[f]){for(var m in d[f][y]){return [f,y,m];}}}")
    ovl = {code_l: 'r', '_opt': {code_l: 'camera'}}
    print('--- 2) Generique Loader %s (%s) %s ---' % (code_l, pn_l, fl))
    check('loader opt camera, camera non choisie : absent', ks('Loader', fl[0], fl[2], fl[1], ovl, pn_l, ['Hauteur']), '(absent)')

    print('--- 3) Editeur %s %s %s ---' % (F, M, Y))
    dv.get(BASE + '/edit-machine.html?type=Excavatrice&fab=Kobelco&year=2018&model=SK350DLC-10')
    WebDriverWait(dv,40).until(lambda x: x.find_elements(By.CSS_SELECTOR,'.bom-table select[data-optcode="0009"]'))
    time.sleep(1)
    n_std = dv.execute_script("return document.querySelectorAll('.bom-table select[data-code]').length;")
    n_opt = dv.execute_script("return document.querySelectorAll('.bom-table select[data-optcode]').length;")
    check('un menu OPTION par ligne du catalogue', n_opt, n_std)
    has_rot = dv.execute_script("var s=document.querySelector('.bom-table select[data-optcode=\"0009\"]');return [].some.call(s.options,function(o){return o.value==='lim_rotation';});")
    check('choix Limiteur - Rotation seulement offert', has_rot, True)
    dv.execute_script("var s=document.querySelector('.bom-table select[data-code=\"0009\"]');s.value='r';s.dispatchEvent(new Event('change',{bubbles:true}));")
    time.sleep(0.5)
    dv.execute_script("var s=document.querySelector('.bom-table select[data-optcode=\"0009\"]');s.value='lim_hauteur';s.dispatchEvent(new Event('change',{bubbles:true}));")
    time.sleep(0.5)
    kept = dv.execute_script("return document.querySelector('.bom-table select[data-optcode=\"0009\"]').value;")
    check('choix conserve apres re-rendu', kept, 'lim_hauteur')
    opts = dv.execute_script("return [].map.call(document.querySelector('.bom-table select[data-optcode=\"0009\"]').options,function(o){return o.value;});")
    check('drain : seulement les choix du limiteur', opts, ['limiteur','lim_hauteur','lim_rotation'])
    btn = dv.execute_script("var b=document.getElementById('btn-save');return b?b.textContent:'';")
    check('bouton Enregistrer compte 1 modification', ('1' in btn), True)
    dv.execute_script("document.getElementById('btn-save').click();")
    time.sleep(0.8)
    prev = dv.execute_script("return document.getElementById('modal-save-content').textContent;")
    check('apercu : options_catalogue 0009 = lim_hauteur', '"0009": "lim_hauteur"' in prev, True)
    sev = [l for l in dv.get_log('browser') if l.get('level') == 'SEVERE' and '127.0.0.1' in l.get('message','') and 'favicon' not in l.get('message','')]
    for l in sev: print('   SEVERE:', l['message'][:200])
    print('\nRESULTAT:', 'OK' if not fails else ('ECHEC (%d): %s' % (len(fails), ', '.join(fails))))
finally:
    dv.quit()
    httpd.shutdown()
