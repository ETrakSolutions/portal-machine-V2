/*
 * recherche-machine.js : recherche rapide marque + modele (Steve, 2026-12-03).
 * Charge par : soumission.html, machine.html. A besoin de js/combo-filtre.js (normFiltre, texteI18n).
 *
 * On tape « cat 42 » : la liste donne les machines de la BD avec leur type. Chaque mot doit se
 * trouver dans « fabricant + modele », sans tenir compte de la casse, des espaces ni des tirets.
 * Aucun couple marque + modele n'existe sous deux types dans la BD (5 810 couples verifies le
 * 2026-12-03) : le choix donne le type sans ambiguite. La page decide quoi faire du choix.
 *
 * cfg : input, ul, donnees() -> machinesData, typesPermis() -> tableau ou null,
 *       choisir({ t, f, m }) -> appele au clic ou a Entree.
 */
function creerRechercheMachine(cfg) {
    var input = cfg.input, ul = cfg.ul;
    if (!input || !ul) return null;
    var MAX = 15, index = -1, trouves = [], idx = null, idxCle = null;
    var esc = function (t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
    function indexer() {
        var d = cfg.donnees() || {}, permis = (cfg.typesPermis && cfg.typesPermis()) || null;
        var cle = JSON.stringify(permis || []) + Object.keys(d).length;
        if (idx && idxCle === cle) return idx;
        var vus = {}, out = [];
        Object.keys(d).forEach(function (t) {
            if (t.charAt(0) === '_') return;
            if (permis && permis.length > 0 && permis.indexOf(t) === -1) return;
            Object.keys(d[t] || {}).forEach(function (f) {
                if (f.charAt(0) === '_') return;
                Object.keys(d[t][f] || {}).forEach(function (a) {
                    Object.keys(d[t][f][a] || {}).forEach(function (m) {
                        var k = t + '|' + f + '|' + m;
                        if (vus[k]) return;
                        vus[k] = 1;
                        out.push({ t: t, f: f, m: m, nf: normFiltre(f), nm: normFiltre(m) });
                    });
                });
            });
        });
        idx = out; idxCle = cle;
        return out;
    }
    function chercher(texte) {
        var mots = String(texte || '').split(/\s+/).map(normFiltre).filter(Boolean);
        if (!mots.length) return [];
        var res = [];
        indexer().forEach(function (e) {
            var tout = e.nf + e.nm, score = 0;
            for (var i = 0; i < mots.length; i++) {
                var w = mots[i];
                if (tout.indexOf(w) < 0) return;
                if (e.nm.indexOf(w) === 0 || e.nf.indexOf(w) === 0) score += 2;
                else if (e.nm.indexOf(w) >= 0 || e.nf.indexOf(w) >= 0) score += 1;
            }
            res.push({ e: e, s: score });
        });
        res.sort(function (x, y) {
            return (y.s - x.s) || x.e.f.localeCompare(y.e.f) ||
                x.e.m.localeCompare(y.e.m, undefined, { numeric: true, sensitivity: 'base' });
        });
        return res.map(function (r) { return r.e; });
    }
    function fermer() { ul.hidden = true; ul.innerHTML = ''; index = -1; input.setAttribute('aria-expanded', 'false'); }
    function surligner() {
        var items = ul.querySelectorAll('.filtre-item');
        Array.prototype.forEach.call(items, function (li, i) { li.classList.toggle('actif', i === index); });
        if (items[index]) items[index].scrollIntoView({ block: 'nearest' });
    }
    function ouvrir() {
        var brut = input.value.trim();
        if (!brut) { fermer(); return; }
        var tous = chercher(brut);
        trouves = tous.slice(0, MAX);
        var ent = !tous.length ? texteI18n('soum.recherche_aucune', 'Aucune machine trouvée : choisissez étape par étape (le menu Modèle permet de demander un ajout).')
            : tous.length > MAX ? texteI18n('soum.recherche_trop', '{n} machines : précisez la marque ou le modèle', { n: tous.length })
            : texteI18n('soum.recherche_compte', '{n} machine(s)', { n: tous.length });
        var html = '<li class="filtre-entete">' + esc(ent) + '</li>';
        trouves.forEach(function (e, i) {
            html += '<li class="filtre-item recherche-item" role="option" data-i="' + i + '"><span>' + esc(e.f + ' ' + e.m) +
                '</span><span class="recherche-type">' + esc(texteI18n('type.' + e.t, e.t)) + '</span></li>';
        });
        ul.innerHTML = html;
        ul.hidden = false;
        input.setAttribute('aria-expanded', 'true');
        index = trouves.length ? 0 : -1;
        surligner();
    }
    function choisir(i) {
        var e = trouves[i];
        if (!e) return;
        fermer();
        input.value = '';
        input.blur();
        cfg.choisir({ t: e.t, f: e.f, m: e.m });
    }
    input.addEventListener('input', ouvrir);
    input.addEventListener('focus', function () { if (input.value.trim()) ouvrir(); });
    ul.addEventListener('mousedown', function (ev) {
        var li = ev.target.closest('.filtre-item');
        ev.preventDefault();
        if (li) choisir(+li.getAttribute('data-i'));
    });
    input.addEventListener('blur', function () { setTimeout(function () { if (document.activeElement !== input) fermer(); }, 150); });
    input.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') { ev.preventDefault(); fermer(); return; }
        var items = ul.querySelectorAll('.filtre-item');
        if (ul.hidden && (ev.key === 'ArrowDown' || ev.key === 'Enter')) { ev.preventDefault(); ouvrir(); return; }
        if (!items.length) return;
        if (ev.key === 'ArrowDown') { ev.preventDefault(); index = Math.min(items.length - 1, index + 1); surligner(); }
        else if (ev.key === 'ArrowUp') { ev.preventDefault(); index = Math.max(0, index - 1); surligner(); }
        else if (ev.key === 'Enter') { ev.preventDefault(); if (index >= 0) choisir(index); }
    });
    window.addEventListener('langchange', function () { if (!ul.hidden) ouvrir(); });
    return { fermer: fermer };
}
