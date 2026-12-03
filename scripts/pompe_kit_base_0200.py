# -*- coding: utf-8 -*-
"""Kit de base 1500-0200 obligatoire sur des modèles de pompe à béton (demande de Steve, 2026-12-03).

Ligne « !! » = mise en évidence (htmlAvis dans js/soumission.js).
Source : liste fournie par Steve Martineau (e-Trak) le 2026-12-03, décision métier e-Trak
(kit de base avec coffre), pas une spec fabricant.
- 20 modèles confirmés (2025-2026) : 0200 = 'r'.
- 4 modèles « à confirmer ? » : 0200 = 'r' par défaut + avertissement par machine (_warning)
  qui s'ouvre en pop-up à la Soumission : confirmer 0200 (avec coffre) ou 0203 (sans coffre).
N'écrit que si l'état effectif n'est pas déjà le bon. --ecrire pour écrire (sinon à blanc).
"""
import json, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
F = 'data/overrides/pompe-a-beton.json'
T = 'Pompe a Beton'
ANS = ['2025', '2026']
CONFIRMES = {
    'Putzmeister': ['BSF 27-4', 'BSF 39-4', 'BSF 51-5'],
    'DY': ['20X-4ZR', '33X-5ZZ', '37X-4R', '40X-5ZR', '43X-5RZ', '48X-5RZ', '52X-5RZ', '57X-6RZ'],
    'Alliance': ['20-4 Meter', '33-4 Roll Meter', '38-4 Roll Meter', '41-4 Roll Meter'],
    'Betonstar': ['H37-4Z', 'H37-5Z', 'H51-5RZ'],
    'Concord': ['38m 5-section Multi-Z', '40m 4-section Z-fold', '40m 5-section Z-R fold'],
}
A_CONFIRMER = [('DY', '63X-5RZ', ANS), ('Alliance', '61-5 Meter', ANS), ('Betonstar', 'H58-5RZ', ANS),
               ('Concord', '28m 4-section Roll Fold', [str(a) for a in range(2010, 2026)])]
AVIS = "Kit de base à confirmer : 1500-0200 (avec coffre) ou 1500-0203 (sans coffre). Le 1500-0200 est mis par défaut : valider avec e-Trak avant de finaliser la soumission.\n!! Si vous avez l'information, contactez un admin pour ajuster le portail."
AVIS_EN = "Base kit to be confirmed: 1500-0200 (with box) or 1500-0203 (without box). 1500-0200 is selected by default: confirm with e-Trak before finalizing the quote.\n!! If you have this information, contact an admin to update the portal."

db = json.load(open('data/machines.json', encoding='utf-8'))[T]
ov = json.load(open(F, encoding='utf-8'))
o = ov[T]
ecrire = '--ecrire' in sys.argv
n_bom = n_avis = 0
def entree(b, an, m):
    assert m in db.get(b, {}).get(an, {}), ('absent de la BD', b, an, m)
    return o.setdefault(b, {}).setdefault(an, {}).setdefault(m, {})
for b, ms in CONFIRMES.items():
    for m in ms:
        for an in ANS:
            e = entree(b, an, m); bom = e.setdefault('_bom', {})
            if bom.get('0200') != 'r': bom['0200'] = 'r'; n_bom += 1; print('0200=r      ', b, an, m)
for b, m, ans in A_CONFIRMER:
    for an in ans:
        e = entree(b, an, m); bom = e.setdefault('_bom', {})
        if bom.get('0200') != 'r': bom['0200'] = 'r'; n_bom += 1; print('0200=r+avis ', b, an, m)
        if e.get('_warning') != AVIS: e['_warning'] = AVIS; e['_warning_en'] = AVIS_EN; n_avis += 1
print('jetons 0200 changés :', n_bom, '· avertissements :', n_avis)
if ecrire:
    open(F, 'w', encoding='utf-8', newline='').write(json.dumps(ov, ensure_ascii=False, separators=(',', ':')))
    print('écrit', F)
else:
    print('(à blanc : --ecrire pour écrire)')
