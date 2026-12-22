# -*- coding: utf-8 -*-
"""La Soumission signale chaque demande preparee (action logsoumission, 2026-12-22).

Une machine, puis un panier : un seul signal par demande, unites comprises, rien d'autre que
le nombre de machines ; la meme demande regeneree ne compte pas deux fois ; invite : aucun
signal. Le signal est intercepte, rien ne part au vrai serveur.
"""
import re, sys, os, io
ICI = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(ICI, 'selenium_panier_test.py'), encoding='utf-8').read()
# Memes outils que le test du panier (serveur local, choix de machine, envoi intercepte)
exec(compile(src[:src.index('\ntry:\n    dv.get(BASE')].replace('PORT = 8803', 'PORT = 8843'), os.path.join(ICI, 'selenium_panier_test.py'), 'exec'))

ESPION = ("window.__signaux=[];(function(){var v=window.fetch;window.fetch=function(u,o){"
          "if(o&&typeof o.body==='string'&&o.body.indexOf('logsoumission')>=0){window.__signaux.push(JSON.parse(o.body));"
          "return Promise.resolve(new Response('{\"ok\":true}'));}return v.apply(this,arguments);};})();")
signaux = lambda: js("return window.__signaux;")


def pret():
    ouvrir(); js(ESPION); js("sessionStorage.removeItem('soum_comptee');")


def infos():
    champ('soumission-company', 'Test Claude inc.'); champ('soumission-lieu', 'Victoriaville'); vendeur()


try:
    dv.get(BASE + '/index.html'); js(SESSION_TEST_JS + "localStorage.setItem('portal_lang','fr');")
    print('--- une machine, 2 unites ---')
    pret(); machine('Excavatrice', 'Caterpillar', '320', '2024', ['lim-hauteur'], 2, 'oui'); infos()
    check('rien de signale avant l envoi', signaux() == [])
    corps = lambda: js("return window.__lastSoumissionEmail && window.__lastSoumissionEmail.body;")
    envoyer(); time.sleep(1)
    s = signaux(); check('courriel prepare', bool(corps()))
    check('1 signal, 2 machines', len(s) == 1 and s[0]['machines'] == 2, s)
    check('rien d autre que action, jeton et nombre', len(s) == 1 and sorted(s[0]) == ['action', 'machines', 'token'], s)
    js("compterSoumission([{photo:{},unites:2}], window.__lastSoumissionEmail.body);")
    check('meme demande regeneree : non recomptee', len(signaux()) == 1)
    js("compterSoumission([{photo:{sansMachine:true},unites:9}], 'autre');")
    check('sans machine : compte pour 1', signaux()[-1]['machines'] == 1, signaux())
    print('--- panier 2 x + 1 x ---')
    pret(); machine('Excavatrice', 'Caterpillar', '320', '2024', ['lim-hauteur'], 2, 'oui'); ajouter()
    machine('Excavatrice', 'Bobcat', 'E08', '2015', ['lim-hauteur'], 1, 'non'); ajouter(); infos()
    check('format demande', envoyer('cancel') is True); check('Annuler : rien de signale', signaux() == [])
    envoyer('par-machine'); s = signaux()
    check('panier : 1 signal, 3 machines', len(s) == 1 and s[0]['machines'] == 3, s)
    js("var t=currentUser.token; currentUser.token=''; compterSoumission([{photo:{},unites:1}],'x'); currentUser.token=t;")
    check('sans jeton (invite) : aucun signal', len(signaux()) == 1)
finally:
    dv.quit()
print('RESULTAT:', 'OK' if not fails else 'ECHEC (%d)' % len(fails)); sys.exit(1 if fails else 0)
