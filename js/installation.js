// Banque d'installation (decision Steve, 2026-10-28) : notes d'installation rattachees a un
// MODELE de machine (base machines du portail : type > fabricant > modele) ET a un PRODUIT
// (les options e-Trak de la tuile Soumission), avec filtres par modele et par produit.
// Une note : un grand champ d'informations (pas d'etapes : Steve, 2026-10-28), des photos,
// pieces et harnais, pieges connus, temps d'installation — aucune section obligatoire. Memes regles que la base de diagnostic :
// interne seulement (case SAV), brouillon jusqu'a la validation (case « Valider diag »),
// proposition de modification sur une note validee, notes bilingues traduites par le
// serveur. Photos reduites ici (~300 Ko) puis gardees par le serveur dans un dossier Drive
// prive ; elles ne sont remises qu'a une session ouverte. Le serveur (actions getinst /
// saveinst / validateinst / deleteinst / uploadinstphoto / getinstphoto) tranche tout.
(function () {
    'use strict';
    var user = null;
    try { user = JSON.parse(localStorage.getItem('portal_user')); } catch (e) {}
    function refuser() {
        document.getElementById('in-root').style.display = 'none';
        document.getElementById('in-denied').style.display = 'block';
    }
    if (!user || user.isGuest || !user.token || (window.portalRoleLocked && window.portalRoleLocked(user.role, 'soutienAccess'))) {
        refuser();
        return;
    }
    document.getElementById('in-root').style.display = 'block';

    var $ = function (id) { return document.getElementById(id); };
    var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
    var norm = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
    function enAnglais() {
        try { if (window.i18n && i18n.getLang) return i18n.getLang() === 'en'; } catch (e) {}
        try { return localStorage.getItem('portal_lang') === 'en'; } catch (e) { return false; }
    }
    // Texte de l'interface dans la langue de l'ecran ; {x} remplace par vars.x.
    function tx(fr, en, vars) {
        var v = enAnglais() ? en : fr;
        if (vars) Object.keys(vars).forEach(function (k) { v = v.split('{' + k + '}').join(vars[k]); });
        return v;
    }
    function traduireZone(z) {
        [].forEach.call(z.querySelectorAll('[data-tx]'), function (el) { var p = el.getAttribute('data-tx').split('|'); el.textContent = enAnglais() ? p[1] : p[0]; });
        [].forEach.call(z.querySelectorAll('[data-txp]'), function (el) { var p = el.getAttribute('data-txp').split('|'); el.placeholder = enAnglais() ? p[1] : p[0]; });
    }

    // Produits = options e-Trak de la tuile Soumission (Steve, 2026-10-28). La note garde la
    // CLE (independante de la langue) ; « Limit Pro » = Limiteur de portee.
    var PRODUITS = [
        { k: 'limiteur', fr: 'Limiteur de portée', en: 'Range limiter', options: [
            { k: 'hauteur', fr: 'Hauteur', en: 'Height' }, { k: 'hauteur_ext', fr: 'Hauteur + extension', en: 'Height + extension' },
            { k: 'rotation', fr: 'Rotation', en: 'Rotation' }, { k: 'hauteur_rotation', fr: 'Hauteur + Rotation', en: 'Height + Rotation' },
            { k: 'multi_axe', fr: 'Multi-axe', en: 'Multi-axis' }] },
        { k: 'godet_avant', fr: 'Limiteur godet avant', en: 'Front loader bucket limiter', options: [] },
        { k: 'idc', fr: 'Indicateur de charge', en: 'Load indicator', options: [] },
        { k: 'creusage', fr: 'Guide de creusage', en: 'Digging guide', options: [
            { k: '2d', fr: 'Système de creusage 2D', en: '2D digging system' }, { k: 'laser', fr: 'Référence laser', en: 'Laser reference' },
            { k: 'deux_booms', fr: '2 booms + 1 stick', en: '2 booms + 1 stick' }] },
        { k: 'camera', fr: 'Caméra', en: 'Camera', options: [
            { k: 'recul', fr: 'Recul', en: 'Rear view' }, { k: 'recul_capteur', fr: 'Recul + capteur de proximité', en: 'Rear view + proximity sensor' },
            { k: 'quad', fr: 'Quad', en: 'Quad' }, { k: '360', fr: 'Caméra 360', en: '360 camera' }] },
        { k: 'nacelle', fr: 'Options nacelle', en: 'Boom lift options', options: [
            { k: 'articulee', fr: 'Nacelle articulée', en: 'Articulated boom' }, { k: 'gauche_droite', fr: 'Gestion gauche-droite', en: 'Left-right management' },
            { k: 'drainage', fr: 'Drainage', en: 'Drainage' }, { k: 'pignon', fr: 'Rotation pignon et crémaillère', en: 'Rack-and-pinion rotation' },
            { k: 'fleche', fr: 'Flèche de nacelle', en: 'Boom lift jib' }] },
        { k: 'balance', fr: 'Balance ST-7', en: 'ST-7 Scale', options: [] }
    ];
    // Produits et options offerts selon le type de machine : memes regles que la tuile
    // Soumission (applyTypeRestrictions et applyRotationRestriction de soumission.js) —
    // pas d'options nacelle sur un loader (Steve, 2026-10-29). Type hors base : tout est offert.
    var PROD_TYPES = {
        limiteur: function (t) { return t !== 'Tracteur'; },
        godet_avant: function (t) { return t === 'Retrocaveuse'; },
        idc: function (t) { return t === 'Excavatrice'; },
        creusage: function (t) { return t === 'Excavatrice'; },
        nacelle: function (t) { return t === 'Nacelle'; },
        // Telescopique : Scale Lite offerte dans la banque SEULEMENT (Steve, 2026-11-30) —
        // il y en a d'installees sur le terrain ; la Soumission, elle, n'en vend pas encore.
        balance: function (t) { return t === 'Loader' || t === 'Retrocaveuse' || t === 'Tracteur' || estTele(t); }
    };
    function estTele(t) { return /telehandler|t[eé]lescopique/i.test(t || ''); }
    var OPT_TYPES = {
        hauteur_ext: function (t) { return t === 'Camion Vacuum'; },
        rotation: function (t) { return t !== 'Loader'; },
        hauteur_rotation: function (t) { return t !== 'Loader' && t !== 'Camion Vacuum'; },
        multi_axe: function (t) { return t === 'Excavatrice' || t === 'Retrocaveuse'; }
    };
    function typeConnu(t) { return !!(t && ETAT.machines[t]); }
    function produitsPour(t) { return PRODUITS.filter(function (p) { return !typeConnu(t) || !PROD_TYPES[p.k] || PROD_TYPES[p.k](t); }); }
    function optionsPour(p, t) { return p.options.filter(function (o) { return !typeConnu(t) || !OPT_TYPES[o.k] || OPT_TYPES[o.k](t); }); }
    function produit(k) { return PRODUITS.filter(function (p) { return p.k === k; })[0]; }
    // Sur un tracteur (et un telescopique), la balance est la Scale Lite (meme nom que dans Soumission).
    function nomProduit(k, t) {
        if (k === 'balance' && (t === 'Tracteur' || estTele(t))) return tx('Balance Scale Lite', 'Scale Lite');
        var p = produit(k); return p ? (enAnglais() ? p.en : p.fr) : k;
    }
    // Type de machine affiche avec les memes termes que la Soumission (cles « type.X » de
    // js/translations.js : Retrocaveuse -> Rétrocaveuse / Backhoe). La valeur enregistree
    // reste le nom de la base (Steve, 2026-11-18).
    function nomType(t) {
        var d = window.TRANSLATIONS || {}, k = 'type.' + t, L = enAnglais() ? 'en' : 'fr';
        return (d[L] && d[L][k]) || (d.fr && d.fr[k]) || t;
    }
    function typeOptions(liste) {
        return liste.map(function (t) { return { v: t, t: nomType(t) }; })
            .sort(function (a, b) { return a.t.localeCompare(b.t, enAnglais() ? 'en' : 'fr', { sensitivity: 'base' }); });
    }
    function nomOption(pk, ok) {
        var p = produit(pk), o = p && p.options.filter(function (x) { return x.k === ok; })[0];
        return o ? (enAnglais() ? o.en : o.fr) : (ok || '');
    }

    var ETAT = { notes: [], machines: {}, pieces: [], peutValider: false, vue: 'tout', ouvertes: {}, edition: null, envois: 0 };
    var PHOTOS = {};     // id -> data URL (cache de la session)

    function api(corps) {
        corps.token = user.token;
        return fetch(window.PORTAL_API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(corps) })
            .then(function (r) { return r.json(); });
    }
    function ok(msg) { var o = $('in-ok'); o.textContent = msg; o.style.display = 'block'; setTimeout(function () { o.style.display = 'none'; }, 6000); }
    function quand(iso) { var d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleDateString(enAnglais() ? 'en-CA' : 'fr-CA') : ''; }
    function msgErreur(d) {
        var e = (d && d.error) || '';
        var m = {
            'forbidden': tx('Action non permise pour votre compte.', 'Action not allowed for your account.'),
            'not found': tx('Cette note n\'existe plus (supprimée entre-temps).', 'This note no longer exists (deleted meanwhile).'),
            'authentication required': tx('Session expirée : reconnectez-vous au portail.', 'Session expired: log in to the portal again.'),
            'deja validee': tx('Cette note est déjà validée.', 'This note is already approved.'),
            'note trop longue': tx('Note trop longue : raccourcissez le texte.', 'Note too long: shorten the text.'),
            'photo trop grosse': tx('Photo trop grosse, même réduite.', 'Photo too large, even after resizing.'),
            'traduction incomplete': tx('Traduction incomplète : ouvrez « Modifier », complétez le français ou l\'anglais, enregistrez, puis validez.',
                                        'Incomplete translation: open "Edit", complete the French or English, save, then approve.')
        }[e];
        return m || (tx('Erreur du serveur', 'Server error') + (e ? ' : ' + e : '') + '.');
    }

    // ---------- machines (base du portail, fichier public) ----------
    function chargerMachines() {
        return fetch('data/machines.json?cb=' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
            var m = {};
            Object.keys(d).forEach(function (t) {
                if (!d[t] || typeof d[t] !== 'object') return;
                var fabs = {};
                Object.keys(d[t]).forEach(function (f) {
                    if (f.charAt(0) === '_' || !d[t][f] || typeof d[t][f] !== 'object') return;
                    var mods = {};
                    Object.keys(d[t][f]).forEach(function (an) {
                        var o = d[t][f][an];
                        if (o && typeof o === 'object') Object.keys(o).forEach(function (mo) { if (mo.charAt(0) !== '_') mods[mo] = 1; });
                    });
                    fabs[f] = Object.keys(mods).sort(function (a, b) { return a.localeCompare(b, 'fr', { numeric: true }); });
                });
                m[t] = fabs;
            });
            ETAT.machines = m;
        }, function () { ETAT.machines = {}; });
    }
    var tri = function (a, b) { return a.localeCompare(b, 'fr', { numeric: true }); };
    // Modele de base, sans les suffixes de lettres : CX19D -> CX19, 921G -> 921,
    // CX145D SR -> CX145, S-40 HF -> S-40. L'installation est souvent la meme et la note
    // doit se trouver meme si la derniere lettre differe (Steve, 2026-10-29). Il reste
    // toujours au moins 3 caracteres et un chiffre (JCB 3CX reste 3CX).
    function baseModele(m) {
        var s = String(m || '').trim(), av, r;
        do {
            av = s;
            r = s.replace(/[\s-]+[A-Za-z]{1,3}$/, '');
            if (r === s) r = s.replace(/(\d)[A-Za-z]{1,3}$/, '$1');
            if (r !== s && r.length >= 3 && /\d/.test(r)) s = r;
        } while (s !== av);
        return s;
    }
    var AUTRE = '__autre';
    // Machines hors base (« Autre… ») : dans le formulaire, celles des notes existantes
    // s'ajoutent aux listes ; dans les filtres (seulBase), elles sont regroupees sous « Autres ».
    function notesMachines(t, f) {
        return ETAT.notes.filter(function (n) { return (!t || n.type === t) && (!f || n.fabricant === f); });
    }
    function types(seulBase) {
        var s = {};
        Object.keys(ETAT.machines).forEach(function (t) { s[t] = 1; });
        if (!seulBase) notesMachines().forEach(function (n) { if (n.type) s[n.type] = 1; });
        return Object.keys(s).sort(tri);
    }
    function fabricants(t, seulBase) {
        var s = {};
        (t ? [t] : Object.keys(ETAT.machines)).forEach(function (x) { Object.keys(ETAT.machines[x] || {}).forEach(function (f) { s[f] = 1; }); });
        if (!seulBase) notesMachines(t).forEach(function (n) { if (n.fabricant) s[n.fabricant] = 1; });
        return Object.keys(s).sort(tri);
    }
    // Liste des modeles de base ; le libelle rappelle les modeles de la base qu'il regroupe.
    function modeles(t, f, seulBase) {
        var s = {};
        var ajoute = function (m) { var b = baseModele(m); if (!b) return; s[b] = s[b] || {}; if (m !== b) s[b][m] = 1; };
        (t ? [t] : Object.keys(ETAT.machines)).forEach(function (x) { var fb = ETAT.machines[x] || {}; (f ? [f] : Object.keys(fb)).forEach(function (y) { (fb[y] || []).forEach(ajoute); }); });
        if (!seulBase) notesMachines(t, f).forEach(function (n) { ajoute(n.modele); });
        return Object.keys(s).sort(tri).map(function (b) {
            var v = Object.keys(s[b]).sort(tri);
            return { v: b, t: v.length ? b + '  (' + v.slice(0, 4).join(', ') + (v.length > 4 ? ', …' : '') + ')' : b };
        });
    }
    function remplir(sel, valeurs, premier, garder) {
        var v = garder !== undefined ? garder : sel.value;
        sel.innerHTML = '<option value="">' + esc(premier) + '</option>' + valeurs.map(function (x) {
            return typeof x === 'string' ? '<option>' + esc(x) + '</option>' : '<option value="' + esc(x.v) + '">' + esc(x.t) + '</option>'; }).join('');
        var existe = [].some.call(sel.options, function (o) { return o.value === v; });
        if (v && !existe) { var o = document.createElement('option'); o.value = v; o.textContent = v; sel.appendChild(o); }
        sel.value = v || '';
    }
    function prodOptions(t) { return produitsPour(t).map(function (p) { return { v: p.k, t: nomProduit(p.k, t) }; }); }
    // Valeur gardee seulement si elle est encore offerte (ex. produit d'un autre type de machine).
    function offerte(liste, v) { return liste.some(function (x) { return (typeof x === 'string' ? x : x.v) === v; }) ? v : ''; }

    // ---------- filtres ----------
    // « Autres (hors base) » dans les filtres (Steve, 2026-10-29). Niveau ou la machine d'une
    // note sort de la base : 'type', 'fab', 'modele', ou '' si elle y est entierement.
    function niveauAutre(n) {
        var fb = ETAT.machines[n.type];
        if (!fb) return 'type';
        if (!fb[n.fabricant]) return 'fab';
        return fb[n.fabricant].map(baseModele).indexOf(baseModele(n.modele)) < 0 ? 'modele' : '';
    }
    function filtreType(n, t) { return !t || (t === AUTRE ? niveauAutre(n) === 'type' : n.type === t); }
    function filtreFab(n, f) { return !f || (f === AUTRE ? ['type', 'fab'].indexOf(niveauAutre(n)) >= 0 : n.fabricant === f); }
    function filtreModele(n, m) { return !m || (m === AUTRE ? niveauAutre(n) !== '' : baseModele(n.modele) === m); }
    // Noms tires des notes (sous un « Autres » : la base n'a pas de liste)
    function nomsNotes(champ, garder) {
        var s = {};
        ETAT.notes.forEach(function (n) { if (garder(n) && n[champ]) s[champ === 'modele' ? baseModele(n[champ]) : n[champ]] = 1; });
        return Object.keys(s).sort(tri);
    }
    function dessinerFiltres() {
        var autres = { v: AUTRE, t: tx('Autres (hors base)', 'Others (not in database)') };
        var t = $('f-type').value, f = $('f-fab').value, tA = t === AUTRE, fA = f === AUTRE;
        remplir($('f-type'), typeOptions(types(true)).concat([autres]), tx('Tous les types', 'All types'));
        remplir($('f-fab'), tA ? nomsNotes('fabricant', function (n) { return filtreType(n, t); })
                               : fabricants(t, true).concat([autres]), tx('Tous les fabricants', 'All manufacturers'));
        remplir($('f-modele'), tA || fA ? nomsNotes('modele', function (n) { return filtreType(n, t) && filtreFab(n, f); })
                                        : modeles(t, f, true).concat([autres]), tx('Tous les modèles', 'All models'));
        var po = prodOptions(tA ? '' : t);
        remplir($('f-produit'), po, tx('Tous les produits', 'All products'), offerte(po, $('f-produit').value));
    }
    // Fabricant et Modele : menu et filtre dans UNE case, comme la Soumission et la Base de
    // donnees (js/combo-filtre.js, Steve 2026-11-09). Le vrai <select> reste dans la page, cache :
    // tout le code ci-dessous le lit et l'ecrit comme avant ; la case suit sa valeur.
    function comboSur(id, ph, vide, quoi) {
        var sel = $(id), box = document.createElement('div'), inp = document.createElement('input'), ul = document.createElement('ul');
        box.className = 'combo-modele';
        inp.type = 'text'; inp.id = id + '-filtre'; inp.className = 'filtre-modele'; inp.autocomplete = 'off'; inp.spellcheck = false;
        inp.setAttribute('role', 'combobox'); inp.setAttribute('aria-controls', id + '-resultats'); inp.setAttribute('aria-expanded', 'false');
        inp.setAttribute('data-txp', ph);
        ul.id = id + '-resultats'; ul.className = 'filtre-resultats'; ul.setAttribute('role', 'listbox'); ul.hidden = true;
        sel.parentNode.insertBefore(box, sel);
        box.appendChild(inp); box.appendChild(ul); box.appendChild(sel);
        sel.classList.add('select-cache'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
        // En-tete de la liste filtree dans la langue de l'ecran (lu a chaque ouverture ;
        // la cle vide fait prendre ce texte a texteI18n).
        var fab = quoi === 'fab';
        return creerComboFiltre(sel, inp, ul, { autre: AUTRE, montrerAutre: true, vide: vide,
            compte: { 0: '', get 1() { return fab ? tx('{n} fabricant(s) contenant « {f} »', '{n} manufacturer(s) containing "{f}"')
                                                  : tx('{n} modèle(s) contenant « {f} »', '{n} model(s) containing "{f}"'); } },
            aucun: { 0: '', get 1() { return fab ? tx('Aucun fabricant ne contient « {f} »', 'No manufacturer contains "{f}"')
                                                 : tx('Aucun modèle ne contient « {f} »', 'No model contains "{f}"'); } } });
    }
    comboSur('f-fab', 'Tous les fabricants — tapez pour filtrer|All manufacturers — type to filter', true, 'fab');
    comboSur('f-modele', 'Tous les modèles — tapez pour filtrer|All models — type to filter', true, 'modele');
    comboSur('e-fab', '— Choisir ou taper —|— Choose or type —', false, 'fab');
    comboSur('e-modele', '— Choisir ou taper —|— Choose or type —', false, 'modele');

    // Recherche rapide marque + modele (Steve, 2026-12-03) : moteur commun js/recherche-machine.js.
    // Filtres : affiche les notes de la machine choisie. Formulaire : remplit Type, Fabricant et
    // Modele de la note. Les menus de la banque travaillent sur le modele de base (baseModele).
    var rechBrut = null, rechSrc = null;
    function rechDonnees() {
        if (rechSrc !== ETAT.machines) {
            rechSrc = ETAT.machines; rechBrut = {};
            Object.keys(ETAT.machines || {}).forEach(function (t) {
                rechBrut[t] = {};
                Object.keys(ETAT.machines[t] || {}).forEach(function (f) {
                    var mm = {}; (ETAT.machines[t][f] || []).forEach(function (m) { mm[m] = 1; });
                    rechBrut[t][f] = { tous: mm };
                });
            });
        }
        return rechBrut;
    }
    if (typeof creerRechercheMachine === 'function') {
        creerRechercheMachine({ input: $('f-recherche'), ul: $('f-recherche-resultats'), donnees: rechDonnees,
            typesPermis: function () { return null; },
            choisir: function (e) {
                $('f-type').value = e.t; $('f-fab').value = ''; $('f-modele').value = ''; dessinerFiltres();
                $('f-fab').value = e.f; dessinerFiltres();
                $('f-modele').value = baseModele(e.m); dessinerFiltres();
                dessiner();
            } });
        creerRechercheMachine({ input: $('e-recherche'), ul: $('e-recherche-resultats'), donnees: rechDonnees,
            typesPermis: function () { return null; },
            choisir: function (e) {
                $('e-type').value = e.t; $('e-fab').value = ''; $('e-modele').value = ''; dessinerChoixEdition();
                $('e-fab').value = e.f; dessinerChoixEdition();
                $('e-modele').value = baseModele(e.m); dessinerChoixEdition();
            } });
    }

    ['f-type', 'f-fab', 'f-modele', 'f-produit'].forEach(function (id) {
        $(id).addEventListener('change', function () {
            if (id === 'f-type') { $('f-fab').value = ''; $('f-modele').value = ''; }
            if (id === 'f-fab') $('f-modele').value = '';
            dessinerFiltres(); dessiner();
        });
    });
    $('f-q').addEventListener('input', dessiner);
    [].forEach.call(document.querySelectorAll('.in-chip'), function (b) {
        b.addEventListener('click', function () {
            ETAT.vue = b.getAttribute('data-vue');
            [].forEach.call(document.querySelectorAll('.in-chip'), function (x) { x.classList.toggle('on', x === b); });
            dessiner();
        });
    });

    // ---------- contenu dans la langue de l'ecran (l'autre en repli) ----------
    function enDe(n) { return n.en || { texte: '', pieges: '', temps: '' }; }
    // champ = 'texte', 'pieges' ou 'temps' ; autreL vrai = l'autre langue (sans repli).
    function txt(n, champ, autreL) {
        var fr = n[champ] || '', en = enDe(n)[champ] || '';
        return (enAnglais() !== !!autreL) ? (en || (autreL ? '' : fr)) : (fr || (autreL ? '' : en));
    }
    function titre(n) {
        return nomProduit(n.produit, n.type) + (n.option ? ' (' + nomOption(n.produit, n.option) + ')' : '') + ' — ' + n.fabricant + ' ' + n.modele;
    }

    // ---------- recherche (memes principes que la base de diagnostic) ----------
    var VIDES = ('le la les l un une des de du d au aux a et ou ne pas que qui se sa son ses ce il elle on y en est sont ' +
                 'pour par sur sous dans avec sans the an of to and or is are it this that with for at by from').split(' ');
    function racines(t) {
        return norm(t).split(/[^a-z0-9]+/).filter(function (m) { return m.length >= 2 && VIDES.indexOf(m) < 0; })
            .map(function (m) { return /\d/.test(m) ? m : m.replace(/(ements|ement|ations|ation|eurs|eur|ees|ee|es|er|ent|ing|ed|e|s|x)$/, '').slice(0, 6); })
            .filter(function (m) { return m.length >= 2; });
    }
    function points(n, mots) {
        var e = enDe(n);
        // modele de base aussi : « CX19E » trouve la note du CX19D
        var dT = window.TRANSLATIONS || {}, kT = 'type.' + n.type;
        var tete = racines([n.type, (dT.fr && dT.fr[kT]) || '', (dT.en && dT.en[kT]) || '', n.fabricant, n.modele, baseModele(n.modele), nomProduit(n.produit, n.type), produit(n.produit) ? produit(n.produit).en : '', nomOption(n.produit, n.option)].join(' '));
        var corps = racines(n.texte + ' ' + (e.texte || '') + ' ' + n.pieges + ' ' + (e.pieges || '') + ' ' + n.pieces.map(function (p) { return p.txt; }).join(' '));
        var total = 0;
        mots.forEach(function (m) {
            var pr = function (x) { return x === m || (x.length >= 3 && m.length >= 3 && (x.indexOf(m) === 0 || m.indexOf(x) === 0)); };
            total += tete.some(pr) ? 3 : corps.some(pr) ? 1 : 0;
        });
        return total;
    }
    function visibles() {
        var t = $('f-type').value, f = $('f-fab').value, m = $('f-modele').value, p = $('f-produit').value, mots = racines($('f-q').value);
        var l = ETAT.notes.filter(function (n) {
            if (ETAT.vue === 'brouillons' && n.statut !== 'brouillon') return false;
            return filtreType(n, t) && filtreFab(n, f) && filtreModele(n, m) && (!p || n.produit === p);
        });
        var ordre = function (a, b) { return titre(a).localeCompare(titre(b), 'fr', { numeric: true }); };
        if (!mots.length) return l.sort(ordre);
        l.forEach(function (n) { n._points = points(n, mots); });
        return l.filter(function (n) { return n._points > 0; }).sort(function (a, b) { return b._points - a._points || ordre(a, b); });
    }
    function original(id) { return ETAT.notes.filter(function (n) { return n.id === id; })[0]; }

    // ---------- cartes ----------
    function vignettes(ids, retirable) {
        return (ids || []).map(function (pid) {
            return '<div class="in-photo charge" data-pid="' + esc(pid) + '">' + (retirable ? '<button type="button" class="x" title="' + esc(tx('Retirer', 'Remove')) + '">✕</button>' : '') + '</div>';
        }).join('');
    }
    // ---------- proposition de modification : differences avec la fiche publiee ----------
    // Comme les « suggestions » d'un traitement de texte : texte ajoute en vert, retire en rouge
    // barre, photos et pieces ajoutees / retirees, et un resume en tete (Steve, 2026-11-10).
    function mots(t) { return String(t || '').match(/\s+|[^\s]+/g) || []; }
    function diffMots(a, b) {
        var A = mots(a), B = mots(b), n = A.length, m = B.length;
        if (n * m > 4000000) return null;                       // texte enorme : pas de detail
        var L = [];
        for (var i = 0; i <= n; i++) { L.push(new Uint16Array(m + 1)); }
        for (i = n - 1; i >= 0; i--) for (var j = m - 1; j >= 0; j--)
            L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
        var out = [], aj = 0, re = 0; i = 0; j = 0;
        var pousse = function (k, t) { var d = out[out.length - 1]; if (d && d.k === k) d.t += t; else out.push({ k: k, t: t }); };
        while (i < n && j < m) {
            if (A[i] === B[j]) { pousse('=', A[i]); i++; j++; }
            else if (L[i + 1][j] >= L[i][j + 1]) { pousse('-', A[i]); if (/\S/.test(A[i])) re++; i++; }
            else { pousse('+', B[j]); if (/\S/.test(B[j])) aj++; j++; }
        }
        for (; i < n; i++) { pousse('-', A[i]); if (/\S/.test(A[i])) re++; }
        for (; j < m; j++) { pousse('+', B[j]); if (/\S/.test(B[j])) aj++; }
        return { parts: out, ajout: aj, retrait: re };
    }
    // Rendu : on garde 12 mots de contexte autour de chaque changement, le reste est replie (« … »).
    function rendreDiff(d) {
        var h = '';
        d.parts.forEach(function (p, k) {
            if (p.k === '+') h += '<ins>' + esc(p.t) + '</ins>';
            else if (p.k === '-') h += '<del>' + esc(p.t) + '</del>';
            else {
                var w = mots(p.t), premier = k === 0, dernier = k === d.parts.length - 1;
                if (w.length <= 48) { h += esc(p.t); return; }
                var debut = premier ? '' : w.slice(0, 24).join(''), fin = dernier ? '' : w.slice(-24).join('');
                h += esc(debut) + '<span class="vu"> … </span>' + esc(fin);
            }
        });
        return h;
    }
    // ---------- validation avec choix (Steve, 2026-11-24) ----------
    // Le validateur peut garder un element retire ou refuser un element ajoute avant de valider,
    // comme « accepter / refuser » une suggestion. Le texte se choisit par phrase ; pour une retouche
    // plus fine, « Modifier ». Rien n'est enregistre avant « Valider avec mes choix ».
    function phrases(t) { return String(t || '').match(/[^.!?\n]+[.!?]*[ \t]*|[.!?]+[ \t]*|\n+/g) || []; }
    function diffSeq(A, B) {
        var n = A.length, m = B.length;
        if (n * m > 4000000) return null;
        var K = function (s) { return s.trim() || s; }, L = [], i, j;
        for (i = 0; i <= n; i++) L.push(new Uint16Array(m + 1));
        for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--)
            L[i][j] = K(A[i]) === K(B[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
        var out = []; i = 0; j = 0;
        while (i < n && j < m) {
            if (K(A[i]) === K(B[j])) { out.push({ k: '=', t: B[j] }); i++; j++; }
            else if (L[i + 1][j] >= L[i][j + 1]) out.push({ k: '-', t: A[i++] });
            else out.push({ k: '+', t: B[j++] });
        }
        for (; i < n; i++) out.push({ k: '-', t: A[i] });
        for (; j < m; j++) out.push({ k: '+', t: B[j] });
        return out;
    }
    function choixDe(id) { return (ETAT.choix = ETAT.choix || {})[id] || (ETAT.choix[id] = {}); }
    function nbChoix(id) { var c = (ETAT.choix || {})[id] || {}; return Object.keys(c).filter(function (k) { return c[k]; }).length; }
    function brut(n, k, l) { return (l === 'fr' ? n[k] : enDe(n)[k]) || ''; }
    // Langue dans laquelle on choisit un champ : celle de l'ecran, sinon celle qui a du texte.
    function langueChoix(n, o, k) {
        var l = enAnglais() ? 'en' : 'fr', a = l === 'fr' ? 'en' : 'fr';
        return (brut(o, k, l) || brut(n, k, l)) ? l : a;
    }
    function egal(t, premier, dernier) {
        var w = mots(t);
        if (w.length <= 48) return esc(t);
        return esc(premier ? '' : w.slice(0, 24).join('')) + '<span class="vu"> … </span>' + esc(dernier ? '' : w.slice(-24).join(''));
    }
    function boutonCh(retrait, pris) {
        return '<button type="button" class="ch ' + (retrait ? 'garder' : 'refuser') + '">' + esc(pris
            ? (retrait ? tx('✓ Gardé — annuler', '✓ Kept — undo') : tx('✓ Refusé — annuler', '✓ Rejected — undo'))
            : (retrait ? tx('↺ Garder', '↺ Keep') : tx('✕ Refuser', '✕ Reject'))) + '</button>';
    }
    function rendreChoix(ops, champ, C) {
        var h = '', idx = 0;
        ops.forEach(function (p, k) {
            if (p.k === '=' || !/\S/.test(p.t)) { if (p.k !== '-') h += p.k === '=' ? egal(p.t, k === 0, k === ops.length - 1) : esc(p.t); return; }
            var cle = champ + ':' + (idx++), pris = !!C[cle], r = p.k === '-';
            h += '<span class="chg' + (pris ? ' choisi' + (r ? ' garde' : '') : '') + '" data-ch="' + esc(cle) + '">' +
                (r ? '<del>' : '<ins>') + esc(p.t.replace(/\s+$/, '')) + (r ? '</del>' : '</ins>') + boutonCh(r, pris) + '</span> ';
        });
        return h;
    }
    function appliquerTexte(ops, prisDe) {
        var out = '', idx = 0;
        ops.forEach(function (p) {
            if (p.k === '=') { out += p.t; return; }
            if (!/\S/.test(p.t)) { if (p.k === '+') out += p.t; return; }
            var pris = prisDe(idx++);
            if ((p.k === '+' && !pris) || (p.k === '-' && pris)) { if (out && !/\s$/.test(out) && !/^\s/.test(p.t)) out += ' '; out += p.t; }
        });
        return out.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
    }
    function signature(ops) { return (ops || []).filter(function (p) { return p.k !== '=' && /\S/.test(p.t); }).map(function (p) { return p.k; }).join(''); }
    // Proposition corrigee selon les choix du validateur.
    function noteAvecChoix(n) {
        var o = original(n.remplace), C = choixDe(n.id);
        var x = { id: n.id, type: n.type, fabricant: n.fabricant, modele: n.modele, produit: n.produit, option: n.option || '',
                  temps: n.temps || '', texte: n.texte || '', pieges: n.pieges || '', photos: n.photos.slice(), pieces: n.pieces.slice(),
                  en: { texte: enDe(n).texte || '', pieges: enDe(n).pieges || '', temps: enDe(n).temps || '' } };
        ['temps', 'texte', 'pieges'].forEach(function (k) {   // temps : choix aussi (Steve, 2026-11-25)
            var l = langueChoix(n, o, k), a = l === 'fr' ? 'en' : 'fr';
            var ops = diffSeq(phrases(brut(o, k, l)), phrases(brut(n, k, l)));
            if (!ops) return;
            var pris = function (i) { return !!C[k + ':' + i]; };
            var touche = signature(ops).split('').some(function (_, i) { return pris(i); });
            if (!touche) return;
            var pose = function (lg, v) { if (lg === 'fr') x[k] = v; else x.en[k] = v; };
            pose(l, appliquerTexte(ops, pris));
            // Autre langue : meme suite de changements -> memes choix ; sinon on la vide et le
            // serveur la retraduit depuis la langue choisie.
            var opsA = diffSeq(phrases(brut(o, k, a)), phrases(brut(n, k, a)));
            pose(a, opsA && signature(opsA) === signature(ops) ? appliquerTexte(opsA, pris) : '');
        });
        var pa = o.photos || [];
        x.photos = x.photos.filter(function (p) { return !(pa.indexOf(p) < 0 && C['ph+:' + p]); });
        pa.forEach(function (p) {
            if (n.photos.indexOf(p) >= 0 || !C['ph-:' + p]) return;
            x.photos.splice(Math.min(pa.indexOf(p), x.photos.length), 0, p);
        });
        var cle = function (p) { return (p.txt || '').trim() + ' ×' + (p.qte || '1'); };
        var ka = (o.pieces || []).map(cle), kb = n.pieces.map(cle);
        x.pieces = x.pieces.filter(function (p) { return !(ka.indexOf(cle(p)) < 0 && C['pc+:' + cle(p)]); });
        (o.pieces || []).forEach(function (p) { if (kb.indexOf(cle(p)) < 0 && C['pc-:' + cle(p)]) x.pieces.push({ txt: p.txt, qte: p.qte || '1' }); });
        return x;
    }
    function majChoix(card, id) {
        var nb = nbChoix(id), v = card.querySelector('[data-act="valider"]'), z = card.querySelector('[data-act="razchoix"]'), b = card.querySelector('.in-choix-band');
        if (v) v.textContent = nb ? tx('✓ Valider avec mes choix ({n})', '✓ Approve with my choices ({n})', { n: nb }) : tx('✓ Valider', '✓ Approve');
        if (z) z.style.display = nb ? '' : 'none';
        if (b) { b.style.display = nb ? '' : 'none'; b.textContent = tx('{n} changement(s) ajusté(s) — la fiche publiée gardera ce que vous avez choisi.', '{n} change(s) adjusted — the published note will keep what you chose.', { n: nb }); }
    }

    function changementsDe(n, o) {
        var r = { resume: [], blocs: '' };
        var CH = ETAT.peutValider && n.statut === 'brouillon' && !!n.remplace, C = CH ? choixDe(n.id) : {};
        var champ = function (lib, a, b) {
            if ((a || '') === (b || '')) return;
            r.resume.push(tx('{c} : « {a} » → « {b} »', '{c}: "{a}" → "{b}"', { c: lib, a: esc(a || '—'), b: esc(b || '—') }));
        };
        champ(tx('Machine', 'Machine'), nomType(o.type) + ' ' + o.fabricant + ' ' + o.modele, nomType(n.type) + ' ' + n.fabricant + ' ' + n.modele);
        champ(tx('Produit', 'Product'), nomProduit(o.produit, o.type) + (o.option ? ' (' + nomOption(o.produit, o.option) + ')' : ''),
              nomProduit(n.produit, n.type) + (n.option ? ' (' + nomOption(n.produit, n.option) + ')' : ''));
        champ(tx('Temps d\'installation', 'Installation time'), txt(o, 'temps'), txt(n, 'temps'));
        // Temps d'installation : aussi en couleur (ancien barre en rouge, nouveau en vert), comme les
        // informations d'installation (Steve, 2026-11-25) ; son resume reste « ancien → nouveau » ci-dessus.
        [['temps', tx('Temps d\'installation', 'Installation time')], ['texte', tx('Informations d\'installation', 'Installation information')], ['pieges', tx('Pièges connus', 'Known pitfalls')]].forEach(function (c) {
            var a = txt(o, c[0]), b = txt(n, c[0]);
            if (a === b) return;
            var d = diffMots(a, b);
            if (!d) { r.resume.push(esc(c[1]) + ' : ' + esc(tx('modifié', 'changed'))); return; }
            if (c[0] !== 'temps') r.resume.push(esc(c[1]) + ' : ' + esc(tx('{a} mot(s) ajouté(s), {r} retiré(s)', '{a} word(s) added, {r} removed', { a: d.ajout, r: d.retrait })));
            var l = CH ? langueChoix(n, o, c[0]) : '', ops = CH ? diffSeq(phrases(brut(o, c[0], l)), phrases(brut(n, c[0], l))) : null;
            r.blocs += '<div class="bloc"><b>' + esc(c[1]) + '</b>' + (ops
                ? '<div class="txt choix">' + rendreChoix(ops, c[0], C) + '</div>'
                : '<div class="txt">' + rendreDiff(d) + '</div>') + '</div>';
        });
        var pa = o.photos || [], pb = n.photos || [];
        var ajP = pb.filter(function (x) { return pa.indexOf(x) < 0; }), reP = pa.filter(function (x) { return pb.indexOf(x) < 0; });
        var ordre = !ajP.length && !reP.length && pa.join() !== pb.join();
        if (ajP.length || reP.length) {
            r.resume.push(esc(tx('Photos : {a} ajoutée(s), {r} retirée(s)', 'Photos: {a} added, {r} removed', { a: ajP.length, r: reP.length })));
            var phCh = function (pid, retrait) {
                var cle = (retrait ? 'ph-:' : 'ph+:') + pid, pris = !!C[cle];
                return '<div class="in-ph-ch ' + (retrait ? 'retrait' : 'ajout') + (pris ? ' choisi' : '') + '" data-ch="' + esc(cle) + '">' +
                    vignettes([pid]).replace(/class="in-photo charge"/, 'class="in-photo charge ' + (retrait ? 'retrait' : 'ajout') + '"') +
                    '<div class="lab"><span>' + esc(retrait ? tx('retirée', 'removed') : tx('ajoutée', 'added')) + '</span>' + boutonCh(retrait, pris) + '</div></div>';
            };
            r.blocs += '<div class="bloc"><b>' + esc(tx('Photos (vert = ajoutée, rouge = retirée)', 'Photos (green = added, red = removed)')) + '</b><div class="in-photos">' +
                (CH ? ajP.map(function (p) { return phCh(p, false); }).join('') + reP.map(function (p) { return phCh(p, true); }).join('')
                    : vignettes(ajP).replace(/class="in-photo charge"/g, 'class="in-photo charge ajout"') +
                      vignettes(reP).replace(/class="in-photo charge"/g, 'class="in-photo charge retrait"')) + '</div></div>';
        } else if (ordre) r.resume.push(esc(tx('Photos : ordre changé', 'Photos: order changed')));
        var cle = function (p) { return (p.txt || '').trim() + ' ×' + (p.qte || '1'); };
        var ka = (o.pieces || []).map(cle), kb = (n.pieces || []).map(cle);
        var ajX = kb.filter(function (x) { return ka.indexOf(x) < 0; }), reX = ka.filter(function (x) { return kb.indexOf(x) < 0; });
        if (ajX.length || reX.length) {
            r.resume.push(esc(tx('Pièces : {a} ajoutée(s) ou modifiée(s), {r} retirée(s)', 'Parts: {a} added or changed, {r} removed', { a: ajX.length, r: reX.length })));
            var pcCh = function (x, retrait) {
                var cl = (retrait ? 'pc-:' : 'pc+:') + x, pris = !!C[cl];
                return '<div><span class="chg' + (pris ? ' choisi' + (retrait ? ' garde' : '') : '') + '" data-ch="' + esc(cl) + '">' +
                    (retrait ? '<del>− ' : '<ins>+ ') + esc(x) + (retrait ? '</del>' : '</ins>') + boutonCh(retrait, pris) + '</span></div>';
            };
            r.blocs += '<div class="bloc"><b>' + esc(tx('Pièces et harnais', 'Parts and harnesses')) + '</b><div class="avant-apres">' +
                (CH ? ajX.map(function (x) { return pcCh(x, false); }).join('') + reX.map(function (x) { return pcCh(x, true); }).join('')
                    : ajX.map(function (x) { return '<div><ins>+ ' + esc(x) + '</ins></div>'; }).join('') +
                      reX.map(function (x) { return '<div><del>− ' + esc(x) + '</del></div>'; }).join('')) + '</div></div>';
        }
        return r;
    }
    function blocDiff(n) {
        var o = n.remplace ? original(n.remplace) : null;
        if (!o || n.statut !== 'brouillon') return '';
        var c = changementsDe(n, o), aide = ETAT.peutValider && /class="ch /.test(c.blocs);
        return '<div class="in-diff"><h4>✎ ' + esc(tx('Ce qui change par rapport à la fiche publiée', 'What changes compared to the published note')) + '</h4>' +
            (aide ? '<div class="aide">' + esc(tx('Rouge = retiré par la proposition · vert = ajouté. « Garder » annule un retrait, « Refuser » annule un ajout. Rien n\'est enregistré avant « Valider ». Pour garder une partie seulement, « Modifier ».',
                'Red = removed by the proposal · green = added. "Keep" cancels a removal, "Reject" cancels an addition. Nothing is saved before "Approve". To keep only part of it, "Edit".')) + '</div>' : '') +
            (c.resume.length ? '<ul class="resume">' + c.resume.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>'
                             : '<div class="resume">' + esc(tx('Aucune différence avec la fiche publiée.', 'No difference with the published note.')) + '</div>') +
            c.blocs + '</div>';
    }

    function carte(n) {
        var revue = ETAT.peutValider && n.statut === 'brouillon', lAutre = enAnglais() ? 'FR' : 'EN', manque = tx('— à traduire —', '— to translate —');
        var autreLigne = function (t) { return revue ? '<div class="in-autre"><b>' + lAutre + '</b>' + esc(t || manque) + '</div>' : ''; };
        var tags = '<span class="in-tag type">' + esc(nomType(n.type)) + '</span> <span class="in-tag prod">' + esc(nomProduit(n.produit, n.type)) + '</span>' +
            (n.statut === 'brouillon' ? ' <span class="in-tag brouillon">' + esc(n.remplace ? tx('Proposition de modification', 'Proposed change') : tx('Brouillon à valider', 'Draft to approve')) + '</span>' : '') +
            (n.bilingue === false ? ' <span class="in-tag en-manque">' + esc(tx('Traduction incomplète', 'Incomplete translation')) + '</span>' : '');
        var corps = blocDiff(n);
        if (n.temps) corps += '<div class="in-sec">⏱ ' + esc(tx('Temps d\'installation', 'Installation time')) + ' : <span style="color:#eee;font-weight:400">' + esc(txt(n, 'temps')) + '</span></div>';
        if (txt(n, 'texte')) corps += '<div class="in-sec">' + esc(tx('Informations d\'installation', 'Installation information')) + '</div>' +
            '<div class="in-etape"><div class="in-txt">' + esc(txt(n, 'texte')) + '</div>' + autreLigne(txt(n, 'texte', true)) + '</div>';
        if (n.photos.length) corps += '<div class="in-sec">' + esc(tx('Photos', 'Photos')) + '</div><div class="in-photos">' + vignettes(n.photos) + '</div>';
        if (n.pieces.length) corps += '<div class="in-sec">' + esc(tx('Pièces et harnais', 'Parts and harnesses')) + '</div><ul class="in-pieces">' +
            n.pieces.map(function (p) { return '<li>' + esc(p.qte || '1') + ' × ' + esc(window.i18n && i18n.tPiece ? i18n.tPiece(p.txt) : p.txt) + '</li>'; }).join('') + '</ul>';
        if (n.pieges || enDe(n).pieges) corps += '<div class="in-sec">⚠ ' + esc(tx('Pièges connus', 'Known pitfalls')) + '</div><div class="in-pieges"><div class="in-txt">' +
            esc(txt(n, 'pieges')) + '</div>' + autreLigne(txt(n, 'pieges', true)) + '</div>';
        if (!corps) corps = '<div class="in-note">' + esc(tx('Note vide pour l\'instant.', 'Empty note for now.')) + '</div>';
        var meta = [n.auteurNom ? tx('Écrite par {nom}', 'Written by {nom}', { nom: esc(n.auteurNom) }) + (quand(n.creeLe) ? ' ' + tx('le {d}', 'on {d}', { d: quand(n.creeLe) }) : '') : '',
                    n.modifieParNom && n.modifieLe !== n.creeLe ? tx('modifiée par {nom} le {d}', 'edited by {nom} on {d}', { nom: esc(n.modifieParNom), d: quand(n.modifieLe) }) : '',
                    n.valideParNom ? tx('validée par {nom} le {d}', 'approved by {nom} on {d}', { nom: esc(n.valideParNom), d: quand(n.valideLe) }) : ''].filter(Boolean).join(' · ');
        if (n.remplace) { var o = original(n.remplace); meta += '<br>' + esc(tx('Remplacera la note validée « {t} ».', 'Will replace the approved note "{t}".', { t: o ? titre(o) : '?' })); }
        var b = [], auteurBrouillon = n.statut === 'brouillon' && n.mien;
        var nbC = n.remplace ? nbChoix(n.id) : 0;
        if (ETAT.peutValider && n.statut === 'brouillon') b.push('<button type="button" class="in-btn ok" data-act="valider">' + esc(nbC
            ? tx('✓ Valider avec mes choix ({n})', '✓ Approve with my choices ({n})', { n: nbC }) : tx('✓ Valider', '✓ Approve')) + '</button>');
        if (ETAT.peutValider || auteurBrouillon) b.push('<button type="button" class="in-btn" data-act="modifier">' + esc(tx('Modifier', 'Edit')) + '</button>');
        else if (n.statut === 'valide') b.push('<button type="button" class="in-btn" data-act="modifier">' + esc(tx('Proposer une modification', 'Propose a change')) + '</button>');
        if (ETAT.peutValider || auteurBrouillon) b.push('<button type="button" class="in-btn danger" data-act="supprimer">' + esc(tx('Supprimer', 'Delete')) + '</button>');
        var bande = '';
        if (ETAT.peutValider && n.statut === 'brouillon' && n.remplace) {
            b.push('<button type="button" class="in-btn" data-act="razchoix"' + (nbC ? '' : ' style="display:none"') + '>' + esc(tx('Annuler mes choix', 'Undo my choices')) + '</button>');
            bande = '<div class="in-choix-band"' + (nbC ? '' : ' style="display:none"') + '>' + esc(tx('{n} changement(s) ajusté(s) — la fiche publiée gardera ce que vous avez choisi.', '{n} change(s) adjusted — the published note will keep what you chose.', { n: nbC })) + '</div>';
        }
        var resume = [n.photos.length ? '📷 ' + n.photos.length : '', n.temps ? '⏱ ' + txt(n, 'temps') : ''].filter(Boolean).join(' · ');
        return '<div class="in-card' + (n.statut === 'brouillon' ? ' brouillon' : '') + (ETAT.ouvertes[n.id] ? ' open' : '') + '" data-id="' + esc(n.id) + '">' +
            '<div class="in-head"><b>' + esc(titre(n)) + '</b>' + tags + '<span class="in-nb">' + esc(resume) + '</span></div>' +
            '<div class="in-body">' + corps + '<div class="in-meta">' + meta + '</div><div class="in-actions">' + b.join('') + '</div>' + bande + '</div></div>';
    }
    function dessiner() {
        var l = visibles(), nbB = ETAT.notes.filter(function (n) { return n.statut === 'brouillon'; }).length;
        $('c-brouillons').textContent = (ETAT.peutValider ? tx('Brouillons à valider', 'Drafts to approve') : tx('Mes brouillons', 'My drafts')) + ' (' + nbB + ')';
        $('in-compte').textContent = tx('{n} note(s) affichée(s) sur {t}', '{n} note(s) shown of {t}', { n: l.length, t: ETAT.notes.length });
        $('in-liste').innerHTML = l.length ? l.map(carte).join('') : '<div class="in-vide">' + esc(ETAT.notes.length
            ? tx('Aucune note ne correspond à ces filtres.', 'No note matches these filters.')
            : tx('La banque est vide pour l\'instant. Ajoutez la première installation avec « + Nouvelle note ».', 'The library is empty for now. Add the first installation with "+ New note".')) + '</div>';
        chargerPhotos($('in-liste'));
    }

    // ---------- photos : chargement paresseux (cartes ouvertes seulement), grand format ----------
    function chargerPhotos(zone) {
        [].forEach.call(zone.querySelectorAll('.in-photo.charge'), function (el) {
            if (!el.closest('.in-card.open') && !el.closest('.in-edit')) return;
            var pid = el.getAttribute('data-pid');
            var poser = function (u) { el.style.backgroundImage = 'url("' + u + '")'; el.classList.remove('charge'); };
            if (PHOTOS[pid]) { poser(PHOTOS[pid]); return; }
            if (el.dataset.attente) return;
            el.dataset.attente = '1';
            api({ action: 'getinstphoto', id: pid }).then(function (d) {
                if (d && d.ok && d.data) { PHOTOS[pid] = 'data:' + (d.type || 'image/jpeg') + ';base64,' + d.data; poser(PHOTOS[pid]); }
                else { el.classList.remove('charge'); el.title = msgErreur(d); }
            }, function () { delete el.dataset.attente; });
        });
    }
    // Galerie : on passe a la photo precedente / suivante de la meme fiche sans fermer
    // (fleches a l'ecran, fleches du clavier, glissement du doigt) — Steve, 2026-11-10.
    var GAL = { pids: [], i: 0 };
    function boiteOuverte() { return $('in-boite').style.display === 'flex'; }
    function fermerBoite() { $('in-boite').style.display = 'none'; zoomRaz(); }
    // Zoom (Steve, 2026-11-10) : molette, double-clic / double-toucher, pincement a deux doigts,
    // boutons + et - ; photo agrandie : on la deplace a la souris ou au doigt.
    var Z = { s: 1, x: 0, y: 0 }, ZMAX = 6;
    function zImg() { return $('in-boite').querySelector('img'); }
    function zAppliquer() {
        var img = zImg(), w = img.offsetWidth, h = img.offsetHeight;
        if (Z.s <= 1.001) { Z.s = 1; Z.x = 0; Z.y = 0; }
        var mx = (Z.s - 1) * w / 2, my = (Z.s - 1) * h / 2;
        Z.x = Math.max(-mx, Math.min(mx, Z.x)); Z.y = Math.max(-my, Math.min(my, Z.y));
        img.style.transform = Z.s === 1 ? '' : 'translate(' + Z.x + 'px,' + Z.y + 'px) scale(' + Z.s + ')';
        img.classList.toggle('zoome', Z.s > 1);
    }
    function zoomRaz() { Z.s = 1; Z.x = 0; Z.y = 0; zAppliquer(); }
    // Zoom vers s2 en gardant immobile le point (cx, cy) de l'ecran (centre de l'image par defaut).
    function zoomVers(s2, cx, cy) {
        var b = $('in-boite').getBoundingClientRect();
        var px = (cx == null ? b.left + b.width / 2 : cx) - (b.left + b.width / 2);
        var py = (cy == null ? b.top + b.height / 2 : cy) - (b.top + b.height / 2);
        s2 = Math.max(1, Math.min(ZMAX, s2));
        Z.x = px - (px - Z.x) * s2 / Z.s; Z.y = py - (py - Z.y) * s2 / Z.s; Z.s = s2;
        zAppliquer();
    }
    function montrer(i) {
        var n = GAL.pids.length;
        if (!n) return;
        GAL.i = (i + n) % n;
        zoomRaz();
        var pid = GAL.pids[GAL.i], img = $('in-boite').querySelector('img');
        var poser = function (u) { if (GAL.pids[GAL.i] === pid) img.src = u; };
        if (PHOTOS[pid]) poser(PHOTOS[pid]);
        else {
            img.removeAttribute('src');
            api({ action: 'getinstphoto', id: pid }).then(function (d) {
                if (d && d.ok && d.data) { PHOTOS[pid] = 'data:' + (d.type || 'image/jpeg') + ';base64,' + d.data; poser(PHOTOS[pid]); }
            }, function () {});
        }
        $('boite-compteur').textContent = (GAL.i + 1) + ' / ' + n;
        ['boite-prec', 'boite-suiv', 'boite-compteur'].forEach(function (id) { $(id).style.display = n > 1 ? '' : 'none'; });
    }
    document.addEventListener('click', function (e) {
        var ph = e.target.closest('.in-photo');
        if (!ph || e.target.closest('.x') || ph.closest('#in-boite')) return;
        var pid = ph.getAttribute('data-pid');
        if (!pid || !PHOTOS[pid]) return;
        var zone = ph.closest('.in-photos') || ph.parentNode;
        GAL.pids = [].map.call(zone.querySelectorAll('.in-photo[data-pid]'), function (p) { return p.getAttribute('data-pid'); });
        $('in-boite').style.display = 'flex';
        montrer(Math.max(0, GAL.pids.indexOf(pid)));
    });
    $('boite-prec').addEventListener('click', function (e) { e.stopPropagation(); montrer(GAL.i - 1); });
    $('boite-suiv').addEventListener('click', function (e) { e.stopPropagation(); montrer(GAL.i + 1); });
    $('boite-ferme').addEventListener('click', function (e) { e.stopPropagation(); fermerBoite(); });
    $('in-boite').addEventListener('click', function (e) { if (e.target === $('in-boite')) fermerBoite(); });
    document.addEventListener('keydown', function (e) {
        if (!boiteOuverte()) return;
        if (e.key === 'Escape') fermerBoite();
        else if (e.key === 'ArrowLeft') { e.preventDefault(); montrer(GAL.i - 1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); montrer(GAL.i + 1); }
    });
    $('boite-zplus').addEventListener('click', function (e) { e.stopPropagation(); zoomVers(Z.s * 1.5); });
    $('boite-zmoins').addEventListener('click', function (e) { e.stopPropagation(); zoomVers(Z.s / 1.5); });
    $('in-boite').addEventListener('wheel', function (e) {
        if (!boiteOuverte()) return;
        e.preventDefault();
        zoomVers(Z.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY);
    }, { passive: false });
    zImg().addEventListener('dblclick', function (e) { e.preventDefault(); if (Z.s > 1) zoomRaz(); else zoomVers(2.5, e.clientX, e.clientY); });
    zImg().addEventListener('click', function (e) { e.stopPropagation(); });
    // Souris : deplacer la photo agrandie
    var tire = null;
    zImg().addEventListener('mousedown', function (e) {
        if (Z.s <= 1 || e.button !== 0) return;
        e.preventDefault(); tire = { x: e.clientX - Z.x, y: e.clientY - Z.y }; zImg().classList.add('tire');
    });
    document.addEventListener('mousemove', function (e) { if (!tire) return; Z.x = e.clientX - tire.x; Z.y = e.clientY - tire.y; zAppliquer(); });
    document.addEventListener('mouseup', function () { if (tire) { tire = null; zImg().classList.remove('tire'); } });
    // Toucher : 1 doigt = changer de photo (sans zoom) ou deplacer (avec zoom) ; 2 doigts = pincer ; 2 touchers = zoom
    var T = null, dernierToucher = 0;
    var dist = function (a, b) { return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); };
    $('in-boite').addEventListener('touchstart', function (e) {
        if (e.target.closest('.bt')) { T = null; return; }
        if (e.touches.length === 2) {
            T = { pince: true, d0: dist(e.touches[0], e.touches[1]), s0: Z.s,
                  cx: (e.touches[0].clientX + e.touches[1].clientX) / 2, cy: (e.touches[0].clientY + e.touches[1].clientY) / 2 };
        } else if (e.touches.length === 1) {
            var t = e.touches[0];
            T = { x0: t.clientX, y0: t.clientY, zx: Z.x, zy: Z.y, bouge: false };
        }
    }, { passive: true });
    $('in-boite').addEventListener('touchmove', function (e) {
        if (!T) return;
        if (T.pince && e.touches.length === 2) {
            e.preventDefault();
            zoomVers(T.s0 * dist(e.touches[0], e.touches[1]) / T.d0, T.cx, T.cy);
        } else if (!T.pince && e.touches.length === 1) {
            var t = e.touches[0];
            if (Math.abs(t.clientX - T.x0) + Math.abs(t.clientY - T.y0) > 8) T.bouge = true;
            if (Z.s > 1) { e.preventDefault(); Z.x = T.zx + t.clientX - T.x0; Z.y = T.zy + t.clientY - T.y0; zAppliquer(); }
        }
    }, { passive: false });
    $('in-boite').addEventListener('touchend', function (e) {
        if (!T || T.pince || !e.changedTouches.length) { if (!e.touches.length) T = null; return; }
        var t = e.changedTouches[0], dx = t.clientX - T.x0, ici = T; T = null;
        if (Z.s <= 1 && Math.abs(dx) > 50) { montrer(GAL.i + (dx < 0 ? 1 : -1)); return; }
        if (!ici.bouge && e.target === zImg()) {
            var maint = Date.now();
            if (maint - dernierToucher < 300) { e.preventDefault(); if (Z.s > 1) zoomRaz(); else zoomVers(2.5, t.clientX, t.clientY); dernierToucher = 0; }
            else dernierToucher = maint;
        }
    });

    $('in-liste').addEventListener('click', function (e) {
        var c = e.target.closest('.in-card');
        if (!c || e.target.closest('.in-photo')) return;
        var id = c.getAttribute('data-id'), act = e.target.closest('[data-act]');
        var chb = e.target.closest('.in-diff .ch');
        if (chb) {   // garder un retrait / refuser un ajout (rien n'est enregistre ici)
            var z = chb.closest('[data-ch]'), k = z.getAttribute('data-ch'), C = choixDe(id), retrait = chb.classList.contains('garder');
            C[k] = !C[k];
            z.classList.toggle('choisi', C[k]);
            if (z.classList.contains('chg')) z.classList.toggle('garde', C[k] && retrait);
            chb.outerHTML = boutonCh(retrait, C[k]);
            majChoix(c, id);
            return;
        }
        if (!act) {
            if (e.target.closest('.in-head')) {
                // Une seule fiche ouverte a la fois (Steve, 2026-10-29)
                var ouvrir = !ETAT.ouvertes[id];
                ETAT.ouvertes = {};
                [].forEach.call($('in-liste').querySelectorAll('.in-card.open'), function (o) { o.classList.remove('open'); });
                if (ouvrir) { ETAT.ouvertes[id] = true; c.classList.add('open'); chargerPhotos(c); }
            }
            return;
        }
        var n = original(id), a = act.getAttribute('data-act');
        if (a === 'modifier') ouvrirEdition(n);
        else if (a === 'valider') {
            var avecChoix = n.remplace && nbChoix(id) > 0 && original(n.remplace);
            if (n.bilingue === false && !avecChoix) { alert(msgErreur({ error: 'traduction incomplete' })); return; }
            act.disabled = true;
            // Avec des choix : la proposition est d'abord corrigee (en place), puis validee.
            var etape = avecChoix
                ? api({ action: 'saveinst', note: noteAvecChoix(n), proposer: false }).then(function (s) {
                    if (!s || !s.ok) return s;
                    return api({ action: 'validateinst', id: id });
                })
                : api({ action: 'validateinst', id: id });
            etape.then(function (d) {
                if (!d || !d.ok) { alert(msgErreur(d)); act.disabled = false; if (avecChoix) charger(); return; }
                delete (ETAT.choix || {})[id];
                ok(d.remplacee ? tx('Proposition validée : la note d\'origine est mise à jour.', 'Proposal approved: the original note is updated.')
                               : tx('Note validée : elle est maintenant visible de toute l\'équipe.', 'Note approved: it is now visible to the whole team.'));
                charger();
            }, function () { alert(tx('Serveur injoignable.', 'Server unreachable.')); act.disabled = false; });
        } else if (a === 'razchoix') {
            delete (ETAT.choix || {})[id];
            dessiner();
        } else if (a === 'supprimer') {
            if (!confirm(tx('Supprimer définitivement la note « {t} » ?', 'Permanently delete the note "{t}"?', { t: titre(n) }))) return;
            api({ action: 'deleteinst', id: id }).then(function (d) {
                if (!d || !d.ok) { alert(msgErreur(d)); return; }
                ok(tx('Note supprimée.', 'Note deleted.')); charger();
            }, function () { alert(tx('Serveur injoignable.', 'Server unreachable.')); });
        }
    });

    // ---------- edition ----------
    // « Autre… » en fin de liste : machine absente de la base, nom a preciser dans la case
    // qui apparait dessous (Steve, 2026-10-29). Type « Autre » => fabricant et modele aussi.
    function avecAutre(sel, valeurs, garder) {
        remplir(sel, valeurs, tx('— Choisir —', '— Choose —'), garder === AUTRE ? '' : garder);
        var o = document.createElement('option'); o.value = AUTRE; o.textContent = tx('Autre…', 'Other…');
        sel.appendChild(o);
        if (garder === AUTRE) sel.value = AUTRE;
    }
    function dessinerChoixEdition() {
        var t = $('e-type').value;
        avecAutre($('e-type'), typeOptions(types()), t);
        var tA = t === AUTRE;
        avecAutre($('e-fab'), tA ? [] : fabricants(t), tA ? AUTRE : $('e-fab').value);
        var f = $('e-fab').value, fA = f === AUTRE;
        avecAutre($('e-modele'), fA || !f ? [] : modeles(t, f), fA ? AUTRE : $('e-modele').value);
        ['type', 'fab', 'modele'].forEach(function (k) { $('e-' + k + '-autre').style.display = $('e-' + k).value === AUTRE ? '' : 'none'; });
        var tp = tA ? '' : t, po = prodOptions(tp);
        remplir($('e-produit'), po, tx('— Choisir —', '— Choose —'), offerte(po, $('e-produit').value));
        var p = produit($('e-produit').value);
        var oo = p ? optionsPour(p, tp).map(function (o) { return { v: o.k, t: enAnglais() ? o.en : o.fr }; }) : [];
        remplir($('e-option'), oo, tx('— Aucune —', '— None —'), offerte(oo, $('e-option').value));
        $('e-option').disabled = !oo.length;
    }
    $('e-type').addEventListener('change', function () { $('e-fab').value = ''; $('e-modele').value = ''; dessinerChoixEdition(); });
    $('e-fab').addEventListener('change', function () { $('e-modele').value = ''; dessinerChoixEdition(); });
    $('e-modele').addEventListener('change', dessinerChoixEdition);
    $('e-produit').addEventListener('change', function () { $('e-option').value = ''; dessinerChoixEdition(); });

    // Seule la langue de l'ecran est affichee : l'autre est cachee (CSS .autre-l) et
    // traduite a l'enregistrement. Changer FR / EN montre l'autre (Steve, 2026-10-29).
    function ordonnerLangues(zone) {
        var premiere = enAnglais() ? 'en' : 'fr';
        [].forEach.call(zone.querySelectorAll('.in-grid'), function (g) {
            var champs = [].slice.call(g.children).filter(function (x) { return x.getAttribute('data-l'); });
            champs.filter(function (x) { return x.getAttribute('data-l') === premiere; }).concat(
                champs.filter(function (x) { return x.getAttribute('data-l') !== premiere; })).forEach(function (x) {
                    x.classList.toggle('autre-l', x.getAttribute('data-l') !== premiere);
                    g.appendChild(x);
                });
        });
    }
    $('e-photos').addEventListener('click', function (e) {
        var x = e.target.closest('.in-photo .x');
        if (x) { x.parentNode.remove(); dessinerRetirees(); }
    });
    // Proposition de modification : les photos de la fiche publiee qui ne sont plus dans la
    // proposition, avec « Remettre » (Steve, 2026-11-24). La photo est toujours dans le dossier.
    function dessinerRetirees() {
        var z = $('e-retirees'), ed = ETAT.edition, o = ed && ed.remplace ? original(ed.remplace) : null;
        var cur = [].map.call($('e-photos').querySelectorAll('.in-photo[data-pid]'), function (p) { return p.getAttribute('data-pid'); });
        var l = o && $('in-edit').style.display === 'block' ? (o.photos || []).filter(function (p) { return cur.indexOf(p) < 0; }) : [];
        z.style.display = l.length ? '' : 'none';
        z.innerHTML = l.length ? '<b>' + esc(tx('Photos retirées par la proposition ({n})', 'Photos removed by the proposal ({n})', { n: l.length })) + '</b>' +
            '<div class="aide">' + esc(tx('Elles sont encore dans la fiche publiée. « Remettre » la replace dans la liste.', 'They are still in the published note. "Put back" returns it to the list.')) + '</div>' +
            '<div class="in-photos">' + l.map(function (p) {
                return '<div class="in-ph-ch retrait">' + vignettes([p]) + '<div class="lab"><span>' + esc(tx('retirée', 'removed')) + '</span>' +
                    '<button type="button" class="ch" data-remettre="' + esc(p) + '">' + esc(tx('↺ Remettre', '↺ Put back')) + '</button></div></div>';
            }).join('') + '</div>' : '';
        chargerPhotos(z);
    }
    $('e-retirees').addEventListener('click', function (e) {
        var b = e.target.closest('[data-remettre]');
        if (!b) return;
        var pid = b.getAttribute('data-remettre'), o = original(ETAT.edition.remplace), zone = $('e-photos');
        var cur = [].map.call(zone.querySelectorAll('.in-photo[data-pid]'), function (p) { return p.getAttribute('data-pid'); });
        // a sa place d'origine : avant la premiere photo de la liste qui la suivait dans la fiche publiee
        var apres = (o.photos || []).slice(o.photos.indexOf(pid) + 1).filter(function (p) { return cur.indexOf(p) >= 0; })[0];
        var t = document.createElement('div'); t.innerHTML = vignettes([pid], true);
        var el = t.firstChild, ref = apres ? zone.querySelector('.in-photo[data-pid="' + apres + '"]') : null;
        if (ref) zone.insertBefore(el, ref); else zone.appendChild(el);
        chargerPhotos(zone);
        dessinerRetirees();
    });

    // Photo reduite AVANT l'envoi : cote max 1600 px, JPEG, sous ~350 Ko (une photo de
    // telephone fait 3-6 Mo). Une photo = un appel serveur ; la vignette apparait quand
    // le serveur a repondu, et l'enregistrement attend la fin des envois.
    var MAX_COTE = 1600, MAX_OCTETS = 350000;
    function reduire(fichier) {
        return new Promise(function (res, rej) {
            var img = new Image(), url = URL.createObjectURL(fichier);
            img.onload = function () {
                URL.revokeObjectURL(url);
                var r = Math.min(1, MAX_COTE / Math.max(img.width, img.height));
                var c = document.createElement('canvas');
                c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                var q = 0.82, u = c.toDataURL('image/jpeg', q);
                while (u.length * 0.75 > MAX_OCTETS && q > 0.4) { q -= 0.1; u = c.toDataURL('image/jpeg', q); }
                res(u);
            };
            img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('image illisible')); };
            img.src = url;
        });
    }
    $('e-file').addEventListener('change', function (e) {
        var zone = $('e-photos');
        [].forEach.call(e.target.files, function (f) {
            var tmp = document.createElement('div');
            tmp.className = 'in-photo charge';
            zone.appendChild(tmp);
            ETAT.envois++;
            var fini = function () { ETAT.envois--; };
            reduire(f).then(function (u) {
                return api({ action: 'uploadinstphoto', type: 'image/jpeg', data: u.split(',')[1] }).then(function (d) {
                    fini();
                    if (!d || !d.ok) { tmp.remove(); alert(msgErreur(d)); return; }
                    PHOTOS[d.id] = u;
                    tmp.setAttribute('data-pid', d.id);
                    tmp.classList.remove('charge');
                    tmp.style.backgroundImage = 'url("' + u + '")';
                    tmp.innerHTML = '<button type="button" class="x" title="' + esc(tx('Retirer', 'Remove')) + '">✕</button>';
                });
            }).catch(function () { fini(); tmp.remove(); alert(tx('Photo impossible à lire ou à envoyer.', 'Photo could not be read or sent.')); });
        });
        e.target.value = '';
    });

    // Pieces : recherche dans la liste SAV (pieces vendues ou soumissionnees), ou texte libre.
    function lignePiece(p) {
        var row = document.createElement('div');
        row.className = 'in-pr';
        row.innerHTML = '<div class="in-f in-ac"><input type="text" class="p-txt" maxlength="200"><div class="in-ac-list"></div></div>' +
            '<div class="in-f"><input type="number" class="p-qte" min="1" value="1"></div><button type="button" class="in-btn x" title="✕">✕</button>';
        $('e-pieces').appendChild(row);
        var inp = row.querySelector('.p-txt'), liste = row.querySelector('.in-ac-list');
        inp.placeholder = tx('Numéro ou description…', 'Number or description…');
        inp.value = (p && p.txt) || ''; row.querySelector('.p-qte').value = (p && p.qte) || '1';
        var items = [];
        inp.addEventListener('input', function () {
            var mots = norm(inp.value).trim().split(/\s+/).filter(Boolean);
            if (!mots.length || inp.value.trim().length < 2) { liste.style.display = 'none'; return; }
            items = ETAT.pieces.filter(function (x) { var h = norm(x[0] + ' ' + x[1]); return mots.every(function (m) { return h.indexOf(m) >= 0; }); }).slice(0, 12);
            liste.innerHTML = items.map(function (x, k) { return '<div data-k="' + k + '"><b>' + esc(x[0]) + '</b><small>' + esc(x[1]) + '</small></div>'; }).join('');
            liste.style.display = items.length ? 'block' : 'none';
        });
        liste.addEventListener('mousedown', function (e) {
            var d = e.target.closest('[data-k]'); if (!d) return;
            e.preventDefault();
            var x = items[+d.getAttribute('data-k')];
            inp.value = x[0] + ' — ' + x[1]; liste.style.display = 'none';
        });
        inp.addEventListener('blur', function () { setTimeout(function () { liste.style.display = 'none'; }, 150); });
        row.querySelector('button').addEventListener('click', function () { row.remove(); });
        return row;
    }
    $('b-piece').addEventListener('click', function () { lignePiece().querySelector('.p-txt').focus(); });

    // Validateur : case « Envoyer comme proposition » (Steve, 2026-11-13) — le serveur enregistre alors
    // comme pour un technicien (brouillon / proposition de modification) ; sert a la tache du lundi.
    function proposerCoche() { return ETAT.peutValider && $('e-proposer').checked; }
    function noteEdition(n) {
        $('e-proposer-zone').style.display = ETAT.peutValider ? 'block' : 'none';
        if (!$('e-proposer').dataset.lie) {
            $('e-proposer').dataset.lie = '1';
            $('e-proposer').addEventListener('change', function () { noteEdition(ETAT.edition); });
        }
        var propose = n && n.statut === 'valide' && (!ETAT.peutValider || proposerCoche());
        $('e-titre').textContent = !n ? tx('Nouvelle note d\'installation', 'New installation note') : propose ? tx('Proposer une modification', 'Propose a change') : tx('Modifier la note', 'Edit the note');
        $('e-note').textContent = (ETAT.peutValider && !proposerCoche()) ? tx('Vous êtes validateur : la note est publiée dès l\'enregistrement.', 'You are an approver: the note is published when saved.')
            : propose ? tx('La note actuelle reste affichée telle quelle jusqu\'à ce que votre modification soit validée.', 'The current note stays as is until your change is approved.')
            : tx('La note restera en brouillon (visible de vous et des validateurs) jusqu\'à sa validation.', 'The note stays a draft (visible to you and the approvers) until it is approved.');
    }
    function ouvrirEdition(n) {
        if (ETAT.enregistrement) { ok(tx('Enregistrement en cours : attendez la fin avant d\'ouvrir une autre note.', 'Saving in progress: wait until it ends before opening another note.')); return; }
        ETAT.edition = n || null;
        $('e-proposer').checked = false;
        noteEdition(n);
        ['type', 'fab', 'modele'].forEach(function (k) { $('e-' + k + '-autre').value = ''; });
        // Nouvelle note : reprend les filtres en cours (ex. Excavatrice > Case > CX19, Limiteur).
        var fv = function (id) { var v = $(id).value; return v === AUTRE ? '' : v; };
        var src = n || { type: fv('f-type'), fabricant: fv('f-fab'), modele: fv('f-modele'), produit: $('f-produit').value, option: '' };
        avecAutre($('e-type'), typeOptions(types()), src.type || '');
        avecAutre($('e-fab'), fabricants(src.type), src.fabricant || '');
        avecAutre($('e-modele'), src.fabricant ? modeles(src.type, src.fabricant) : [], baseModele(src.modele));
        remplir($('e-produit'), prodOptions(''), '', src.produit || '');
        remplir($('e-option'), [], '', src.option || '');
        dessinerChoixEdition();
        // Une seule case, dans la langue de l'ecran ; l'autre langue est geree par lireEdition.
        $('e-temps').value = n ? txt(n, 'temps') : '';
        $('e-temps').dataset.initial = $('e-temps').value;
        $('e-pieges').value = n ? n.pieges || '' : '';
        $('e-pieges-en').value = n ? enDe(n).pieges || '' : '';
        $('e-texte').value = n ? n.texte || '' : '';
        $('e-texte-en').value = n ? enDe(n).texte || '' : '';
        $('e-photos').innerHTML = vignettes(n ? n.photos : [], true);
        $('e-pieces').innerHTML = '';
        (n ? n.pieces : []).forEach(lignePiece);
        ordonnerLangues($('in-edit'));
        document.querySelectorAll('.in-f.err').forEach(function (x) { x.classList.remove('err'); });
        $('e-alert').style.display = 'none';
        $('e-doublon').style.display = 'none';
        // Creation ou modification : les filtres et la liste disparaissent (Steve, 2026-10-28) ;
        // « Retour aux notes » en haut, Annuler ou Enregistrer en bas y ramenent.
        $('in-vue-liste').style.display = 'none';
        $('in-edit').style.display = 'block';
        chargerPhotos($('in-edit'));
        dessinerRetirees();
        verifierDoublon();
        window.scrollTo(0, 0);
    }
    function fermerEdition() {
        $('in-edit').style.display = 'none'; ETAT.edition = null; $('e-retirees').style.display = 'none';
        $('in-vue-liste').style.display = '';
        window.scrollTo(0, 0);
    }
    $('b-retour').addEventListener('click', fermerEdition);
    $('b-nouvelle').addEventListener('click', function () { ouvrirEdition(null); });
    $('b-annuler').addEventListener('click', fermerEdition);

    function lireEdition() {
        var photos = [].map.call($('e-photos').querySelectorAll('.in-photo[data-pid]'), function (p) { return p.getAttribute('data-pid'); });
        var pieces = [].map.call($('e-pieces').children, function (r) { return { txt: r.querySelector('.p-txt').value.trim(), qte: r.querySelector('.p-qte').value || '1' }; })
            .filter(function (p) { return p.txt; });
        var val = function (k) { var v = $('e-' + k).value; return v === AUTRE ? $('e-' + k + '-autre').value.trim() : v; };
        var x = { type: val('type'), fabricant: val('fab'), modele: baseModele(val('modele')), produit: $('e-produit').value, option: $('e-option').value,
                 temps: $('e-temps').value.trim(), texte: $('e-texte').value.trim(), photos: photos, pieces: pieces, pieges: $('e-pieges').value.trim(),
                 en: { texte: $('e-texte-en').value.trim(), pieges: $('e-pieges-en').value.trim() } };
        // Champ vide dans la langue de l'ecran = on veut l'effacer (Steve, 2026-11-10). L'autre langue
        // est cachee : si on la laisse, le serveur la retraduit et le texte revient. On la vide donc
        // aussi, sauf si elle a ete modifiee a la main pendant cette edition.
        var o = ETAT.edition;
        // Temps d'installation (Steve, 2026-11-18) : une seule case, dans la langue de l'ecran.
        // Inchange -> on renvoie les deux langues telles quelles ; modifie -> l'autre langue part
        // vide et le serveur la retraduit ; vide -> efface dans les deux langues.
        var tps = $('e-temps').value.trim(), ofrT = o ? o.temps || '' : '', oenT = o ? enDe(o).temps || '' : '';
        if (o && tps === ($('e-temps').dataset.initial || '').trim()) { x.temps = ofrT; x.en.temps = oenT; }
        else if (enAnglais()) { x.en.temps = tps; x.temps = ''; }
        else { x.temps = tps; x.en.temps = ''; }
        if (o) ['texte', 'pieges'].forEach(function (k) {
            var ofr = o[k] || '', oen = enDe(o)[k] || '';
            if (enAnglais()) { if (!x.en[k] && oen && x[k] === ofr) x[k] = ''; }
            else if (!x[k] && ofr && x.en[k] === oen) x.en[k] = '';
        });
        return x;
    }
    // Fiche deja existante pour la meme machine et le meme produit (Steve, 2026-11-10) :
    // meme type, fabricant, modele de base, produit et option. On ignore la fiche en cours
    // de modification et les propositions qui la remplacent.
    function doublonDe(x) {
        var ed = ETAT.edition, moi = ed ? ed.id : '', orig = ed && ed.remplace ? ed.remplace : '';
        var cle = function (n) { return [norm(n.type), norm(n.fabricant), norm(baseModele(n.modele)), n.produit || '', n.option || ''].join('|'); };
        if (!x.type || !x.fabricant || !x.modele || !x.produit) return null;
        var k = cle(x);
        return ETAT.notes.filter(function (n) {
            return n.id !== moi && n.id !== orig && !(moi && n.remplace === moi) && !(orig && n.remplace === orig) && cle(n) === k;
        }).sort(function (a, b) { return (a.statut === 'valide' ? 0 : 1) - (b.statut === 'valide' ? 0 : 1); })[0] || null;
    }
    function lienFiche(n) { return location.pathname + '?fiche=' + encodeURIComponent(n.id); }
    // Message au demandeur : la fiche existe, modifier l'originale, avec un lien pour s'y rendre.
    function msgDoublon(n) {
        var brouillon = n.statut === 'brouillon';
        return esc(tx('Une fiche existe déjà pour {t}{b}. Pour éviter les doublons, modifiez la fiche originale plutôt que d\'en créer une nouvelle.',
                      'A note already exists for {t}{b}. To avoid duplicates, edit the original note instead of creating a new one.',
                      { t: titre(n), b: brouillon ? tx(' (brouillon à valider)', ' (draft to approve)') : '' })) +
            ' <a class="in-lien" data-fiche="' + esc(n.id) + '" href="' + esc(lienFiche(n)) + '">' + esc(tx('Ouvrir la fiche existante →', 'Open the existing note →')) + '</a>' +
            '<br><small>' + esc(tx('Ce que vous avez écrit ici n\'est pas enregistré : copiez-le avant d\'ouvrir la fiche si vous voulez le garder.',
                                   'What you wrote here is not saved: copy it before opening the note if you want to keep it.')) + '</small>';
    }
    function verifierDoublon() {
        var d = $('in-edit').style.display === 'block' ? doublonDe(lireEdition()) : null, z = $('e-doublon');
        z.innerHTML = d ? msgDoublon(d) : '';
        z.style.display = d ? 'block' : 'none';
        return d;
    }
    // Aller a une fiche : filtres remis a zero, fiche ouverte et amenee a l'ecran.
    function allerAFiche(id) {
        if (!original(id)) return false;
        if ($('in-edit').style.display === 'block') fermerEdition();
        ['f-type', 'f-fab', 'f-modele', 'f-produit', 'f-q'].forEach(function (k) { $(k).value = ''; });
        ETAT.vue = 'tout';
        [].forEach.call(document.querySelectorAll('.in-chip'), function (x) { x.classList.toggle('on', x.getAttribute('data-vue') === 'tout'); });
        dessinerFiltres();
        ETAT.ouvertes = {}; ETAT.ouvertes[id] = true;
        dessiner();
        var c = [].filter.call($('in-liste').querySelectorAll('.in-card'), function (x) { return x.getAttribute('data-id') === id; })[0];
        if (c) c.scrollIntoView({ block: 'start' });
        try { history.replaceState(null, '', lienFiche(original(id))); } catch (e) {}
        return true;
    }
    document.addEventListener('click', function (e) {
        var a = e.target.closest('a[data-fiche]');
        if (!a) return;
        if (allerAFiche(a.getAttribute('data-fiche'))) e.preventDefault();
    });
    ['e-type', 'e-fab', 'e-modele', 'e-produit', 'e-option', 'e-type-autre', 'e-fab-autre', 'e-modele-autre'].forEach(function (id) {
        $(id).addEventListener(/autre/.test(id) ? 'input' : 'change', function () { setTimeout(verifierDoublon, 0); });
    });

    function valider(x) {
        var manque = [];
        var marque = function (id, ko, nom) { $(id).classList.toggle('err', ko); if (ko) manque.push(nom); };
        marque('w-type', !x.type, tx('type de machine', 'machine type'));   // « Autre… » sans precision = vide
        marque('w-fab', !x.fabricant, tx('fabricant', 'manufacturer'));
        marque('w-modele', !x.modele, tx('modèle', 'model'));
        marque('w-produit', !x.produit, tx('produit', 'product'));
        var a = $('e-alert');
        a.style.display = manque.length ? 'block' : 'none';
        a.textContent = manque.length ? tx('À compléter : {l}.', 'To complete: {l}.', { l: manque.join(', ') }) : '';
        return !manque.length;
    }
    $('b-enreg').addEventListener('click', function () {
        if (ETAT.envois > 0) { var a0 = $('e-alert'); a0.textContent = tx('Photos en cours d\'envoi : attendez quelques secondes.', 'Photos still uploading: wait a few seconds.'); a0.style.display = 'block'; return; }
        var x = lireEdition();
        if (!valider(x)) return;
        var dbl = verifierDoublon();
        if (dbl) { var a1 = $('e-alert'); a1.innerHTML = msgDoublon(dbl); a1.style.display = 'block'; a1.scrollIntoView({ block: 'center' }); return; }
        // L'edition en cours est retenue ICI : si une autre fiche est ouverte avant la reponse,
        // la reponse ne doit ni la fermer ni la vider (doublon PC138 du 2026-11-10).
        var enCours = ETAT.edition;
        if (enCours) x.id = enCours.id;
        ETAT.enregistrement = true;
        var b = $('b-enreg');
        b.disabled = true; b.textContent = tx('Enregistrement…', 'Saving…');
        var remettre = function () { b.disabled = false; b.textContent = tx('Enregistrer', 'Save'); };
        api({ action: 'saveinst', note: x, proposer: proposerCoche() }).then(function (d) {
            remettre(); ETAT.enregistrement = false;
            if (!d || !d.ok) { var a = $('e-alert'); a.textContent = msgErreur(d); a.style.display = 'block'; return; }
            if (ETAT.edition === enCours) fermerEdition();
            ETAT.ouvertes = {}; ETAT.ouvertes[d.note.id] = true;
            ok(d.proposition ? tx('Proposition envoyée : elle attend la validation.', 'Proposal sent: it awaits approval.')
               : d.note.statut === 'brouillon' ? tx('Note enregistrée en brouillon : visible de toute l\'équipe après validation.', 'Note saved as draft: visible to the whole team after approval.')
               : tx('Note enregistrée et publiée.', 'Note saved and published.'));
            charger();
        }, function () { remettre(); ETAT.enregistrement = false; var a = $('e-alert'); a.textContent = tx('Serveur injoignable : rien n\'a été enregistré.', 'Server unreachable: nothing was saved.'); a.style.display = 'block'; });
    });

    window.addEventListener('langchange', function () {
        ETAT.choix = {};   // les choix sont faits sur le texte d'une langue
        traduireZone(document); dessinerFiltres(); dessiner(); dessinerRetirees();
        if ($('in-edit').style.display === 'block') { noteEdition(ETAT.edition); dessinerChoixEdition(); ordonnerLangues($('in-edit')); }
    });

    // ---------- chargement ----------
    function charger() {
        api({ action: 'getinst' }).then(function (d) {
            if (d && d.error === 'forbidden') { refuser(); return; }
            if (!d || !d.ok) { $('in-compte').textContent = msgErreur(d); return; }
            ETAT.notes = (d.notes || []).map(function (n) { n.texte = n.texte || ''; n.photos = n.photos || []; n.pieces = n.pieces || []; n.pieges = n.pieges || '';
                // « CAT » regroupe sous « Caterpillar » dans la BD (Steve, 2026-12-03) : les fiches deja
                // enregistrees sous « CAT » suivent ; elles passent a « Caterpillar » a la prochaine sauvegarde.
                if (/^cat$/i.test(String(n.fabricant || '').trim())) n.fabricant = 'Caterpillar';
                return n; });
            ETAT.peutValider = !!d.peutValider;
            dessinerFiltres();   // machines hors base des notes
            dessiner();
            var fiche = ETAT.ficheDemandee; ETAT.ficheDemandee = null;
            if (fiche && !allerAFiche(fiche)) ok(tx('Cette fiche n\'existe plus.', 'This note no longer exists.'));
        }, function () { $('in-compte').textContent = tx('Banque indisponible pour le moment (serveur injoignable).', 'Library unavailable for now (server unreachable).'); });
    }
    // Liste des pieces : celle de la demande SAV (meme droit d'acces).
    api({ action: 'getsav' }).then(function (d) { if (d && d.ok && d.sav) ETAT.pieces = d.sav.pieces || []; }, function () {});

    traduireZone(document);
    $('in-compte').textContent = tx('Chargement…', 'Loading…');
    chargerMachines().then(function () {
        dessinerFiltres();
        // Arrivee depuis le Portail Machine : ?type=...&fab=...&modele=...&produit=...
        var qs = new URLSearchParams(location.search);
        ETAT.ficheDemandee = qs.get('fiche') || null;   // lien vers une fiche (avis de doublon)
        if (qs.get('type')) { $('f-type').value = qs.get('type'); dessinerFiltres(); }
        if (qs.get('fab')) { $('f-fab').value = qs.get('fab'); dessinerFiltres(); }
        if (qs.get('modele')) { $('f-modele').value = baseModele(qs.get('modele')); dessinerFiltres(); }
        if (qs.get('produit')) $('f-produit').value = qs.get('produit');
        charger();
    });
})();
