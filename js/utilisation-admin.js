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
        resume.innerHTML = vues.innerHTML = '';
        liste.innerHTML = '<p class="' + (utErreur ? 'mu-orange' : 'mu-gris') + '">' + escHtml(i18n.t(utErreur ? 'ut.erreur' : 'ut.charge')) + '</p>';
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
        tete.querySelector('button').addEventListener('click', function() { utCopier(us); });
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

// Une ligne par personne, a coller dans un courriel au vendeur
function utCopier(us) {
    var texte = us.map(function(u) { return u.name + ' (' + u.email + ') : ' + muTexteActivite(muJours(u)); }).join('\r\n');
    var echec = function() { alert(i18n.t('ut.copie_echec')); };
    if (!navigator.clipboard) return echec();
    navigator.clipboard.writeText(texte).then(function() { showToast(i18n.t('ut.copie', { n: us.length })); }, echec);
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
