// ============================================================
// ADMINISTRATION — « Qui se sert du portail ? » (demande de Steve, 2026-12-22)
// Les noms de ceux qui ne s'en servent pas, clients regroupes par vendeur, equipe par role.
// Donnees : action getusage (admin seulement, le serveur le verifie). Lecture seule.
// Reprend muJours / muTexteActivite de js/mes-usagers.js (memes regles : 30 jours).
// ============================================================
var utUsers = null, utErreur = false, utVue = 'cnon';
var UT_VUES = ['cnon', 'coui', 'enon', 'eoui'];

function chargerUtilisation() {
    utUsers = null; utErreur = false; utVue = 'cnon';
    muPlier('ut-detail', false);
    utRendre();
    muPost({ action: 'getusage' }).then(function(d) {
        if (!d || !Array.isArray(d.users)) throw new Error('getusage');
        utUsers = d.users.filter(function(u) { return u.active; });
        utRendre();
    }).catch(function() { utErreur = true; utRendre(); });
}

function utActif(u) { var j = muJours(u); return j !== null && j <= 30; }
function utDansVue(u, vue) { return u.client === (vue.charAt(0) === 'c') && utActif(u) === (vue.slice(1) === 'oui'); }
function utGroupe(u) { return u.client ? (u.vendeur || i18n.t('ut.sans_vendeur')) : i18n.t('role.' + u.role); }

// Compte cree il y a 30 jours ou moins : « jamais venu » n'y veut pas encore dire grand-chose
function utNouveau(u) {
    var t = u.createdAt ? new Date(u.createdAt) : null;
    if (!t || isNaN(t.getTime()) || Date.now() - t.getTime() > 30 * 86400000) return '';
    var p = function(n) { return (n < 10 ? '0' : '') + n; };
    return i18n.t('ut.nouveau', { d: t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate()) });
}

function utRendre() {
    var liste = document.getElementById('ut-liste');
    if (!liste) return;
    var resume = document.getElementById('ut-resume'), vues = document.getElementById('ut-vues');
    if (!utUsers) {
        // Dans la partie toujours visible : la liste peut etre fermee
        liste.innerHTML = vues.innerHTML = '';
        resume.innerHTML = '<p class="' + (utErreur ? 'mu-orange' : 'mu-gris') + '">' + escHtml(i18n.t(utErreur ? 'ut.erreur' : 'ut.charge')) + '</p>';
        return;
    }
    var clients = utUsers.filter(function(u) { return u.client; });
    var jamais = clients.filter(function(u) { return muJours(u) === null; }).length;
    var actifs = clients.filter(utActif).length;
    var soum = clients.reduce(function(t, u) { return t + u.stats.j30.soum; }, 0);
    var tuile = function(v, k, t) { return '<div><b>' + v + '</b><span>' + escHtml(i18n.t(k)) + '</span>' + (t || '') + '</div>'; };
    resume.innerHTML = tuile(actifs + ' / ' + clients.length, 'ut.kpi_actifs') + tuile(jamais, 'ut.kpi_jamais') +
        tuile(clients.length - actifs - jamais, 'ut.kpi_inactifs') + tuile(soum, 'ut.kpi_soum' + muDebut('j30'), muTendance(clients, 'j30', 'soum'));
    vues.innerHTML = UT_VUES.map(function(v) {
        return '<button type="button" class="mu-vue' + (v === utVue ? ' on' : '') + '" data-vue="' + v + '" aria-pressed="' + (v === utVue) + '">' +
            escHtml(i18n.t('ut.vue_' + v)) + ' (' + utUsers.filter(function(u) { return utDansVue(u, v); }).length + ')</button>';
    }).join('');

    var groupes = {}, totaux = {};
    utUsers.forEach(function(u) {
        if (u.client !== (utVue.charAt(0) === 'c')) return;
        var g = utGroupe(u);
        totaux[g] = (totaux[g] || 0) + 1;
        if (utDansVue(u, utVue)) (groupes[g] = groupes[g] || []).push(u);
    });
    var noms = Object.keys(groupes).sort(function(a, b) { return groupes[b].length - groupes[a].length || a.localeCompare(b, 'fr'); });
    liste.innerHTML = '';
    if (!noms.length) { liste.innerHTML = '<p class="mu-gris">' + escHtml(i18n.t('ut.vide')) + '</p>'; return; }
    noms.forEach(function(g) {
        // Jamais venus d'abord, puis du plus longtemps absent au plus recent
        var rang = function(u) { var j = muJours(u); return j === null ? 1e9 : j; };
        var us = groupes[g].sort(function(a, b) { return rang(b) - rang(a) || String(a.name).localeCompare(String(b.name), 'fr'); });
        var c = us[0].client, tete = document.createElement('div');
        tete.className = 'ut-groupe';
        tete.innerHTML = '<h3>' + escHtml(g) + '</h3><span>' + escHtml(i18n.t('ut.sur', { n: us.length, total: totaux[g] })) + '</span>' +
            '<button type="button" class="mu-vue">' + escHtml(i18n.t('ut.copier')) + '</button>';
        tete.querySelector('button').addEventListener('click', function() { utCopier(g + ' — ' + i18n.t('ut.vue_' + utVue), us); });
        liste.appendChild(tete);
        var bloc = document.createElement('div');
        bloc.className = 'admin-table-wrap';
        var th = function(k, nb) { return '<th' + (nb ? ' class="mu-nb"' : '') + '>' + escHtml(i18n.t(k)) + '</th>'; };
        bloc.innerHTML = '<table class="admin-table mu-table ut-table"><thead><tr>' + th('admin.th_name') + th('mu.th_last') +
            (c ? th('ut.th_jours3', 1) + th('ut.th_soum3', 1) : '') + '</tr></thead><tbody>' +
            us.map(function(u) {
                var j = muJours(u), n = utNouveau(u);
                return '<tr><td><strong>' + escHtml(u.name) + '</strong><div class="mu-sous">' + escHtml(u.email) + '</div></td>' +
                    '<td><span class="' + (j === null ? 'mu-gris' : j <= 30 ? 'mu-vert' : 'mu-orange') + '">' + escHtml(muTexteActivite(j)) + '</span>' +
                        (n ? '<div class="ut-nouveau">' + escHtml(n) + '</div>' : '') + '</td>' +
                    (c ? '<td class="mu-nb">' + u.stats.j90.jours + '</td><td class="mu-nb">' + u.stats.j90.soum + '</td>' : '') + '</tr>';
            }).join('') + '</tbody></table>';
        liste.appendChild(bloc);
    });
}

// Copie un vrai tableau (Outlook, Word, Excel gardent les cases) et, pour les endroits qui
// n'acceptent que du texte, les memes colonnes alignees avec des espaces.
// Styles en ligne et bordures sur chaque case : Outlook ignore les feuilles de style.
function utCopier(titre, us) {
    var cols = [i18n.t('admin.th_name'), i18n.t('admin.th_email'), i18n.t('mu.th_last')];
    var lignes = us.map(function(u) {
        var n = utNouveau(u);
        return [String(u.name || ''), String(u.email || ''), muTexteActivite(muJours(u)) + (n ? ' (' + n + ')' : '')];
    });
    var police = 'font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#000000;';
    var cellule = function(tag, v, fond) {
        return '<' + tag + ' align="left" style="' + police + 'border:1px solid #8a8a8a;padding:4px 10px;text-align:left;white-space:nowrap;' +
            'background:' + fond + ';font-weight:' + (tag === 'th' ? 'bold' : 'normal') + '">' + escHtml(v) + '</' + tag + '>';
    };
    var html = '<p style="' + police + 'margin:0 0 6px"><b>' + escHtml(titre) + '</b></p>' +
        '<table cellspacing="0" cellpadding="0" style="border-collapse:collapse"><thead><tr>' +
        cols.map(function(c) { return cellule('th', c, '#d9e6f5'); }).join('') + '</tr></thead><tbody>' +
        lignes.map(function(l, i) {
            return '<tr>' + l.map(function(v) { return cellule('td', v, i % 2 ? '#f3f3f3' : '#ffffff'); }).join('') + '</tr>';
        }).join('') + '</tbody></table>';
    var large = cols.map(function(c, k) { return Math.max.apply(null, [c.length].concat(lignes.map(function(l) { return l[k].length; }))); });
    var rang = function(l) { return l.map(function(v, k) { return k < 2 ? v.padEnd(large[k]) : v; }).join('   '); };
    var texte = [titre, '', rang(cols), large.map(function(n) { return '-'.repeat(n); }).join('   ')].concat(lignes.map(rang)).join('\r\n');

    var fini = function() { showToast(i18n.t('ut.copie', { n: us.length })); };
    var echec = function() { alert(i18n.t('ut.copie_echec')); };
    if (!navigator.clipboard) return echec();
    if (!window.ClipboardItem || !navigator.clipboard.write) { navigator.clipboard.writeText(texte).then(fini, echec); return; }
    navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([texte], { type: 'text/plain' })
    })]).then(fini, echec);
}

document.addEventListener('DOMContentLoaded', function() {
    var v = document.getElementById('ut-vues');
    if (v) v.addEventListener('click', function(e) {
        var b = e.target.closest('[data-vue]');
        if (b) { utVue = b.dataset.vue; utRendre(); }
    });
});

// Contenu genere en JS : retraduit au changement de langue
window.addEventListener('langchange', utRendre);
