// Écran E-19 "Importer des captures" (F-157) : consigne à donner à Claude avec les captures de l'emploi du temps, réponse à
// coller, aperçu où l'on décoche ce qui est faux, puis enregistrement dans Mes disponibilités. L'appli n'envoie rien à
// Claude (ENF-12) : les captures sont jointes dans Claude par l'utilisateur. Tout reste sur l'appareil, utilisable hors ligne.

import { enregistrerCaptures } from '../api/disponibilites.js';
import { consigneCaptures, lireCaptures } from '../logique/import-captures.js';
import { TEXTE_MAX } from '../logique/import-plan.js';
import { jourISO, libelleJourCourt } from '../logique/dates.js';
import { echapperHtml, formaterDate } from '../logique/format.js';
import { boutonIcone, message } from './composants.js';

const JOURS = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
const creneaux = (n) => `${n} créneau${n > 1 ? 'x' : ''}`;

// Texte en cours de saisie, gardé si l'on quitte l'écran pour aller sur Claude (perdu à la fermeture de l'appli).
let brouillon = '';

const caseCreneau = (sorte, i, x, detail) => `<li><label class="case-creneau"><input type="checkbox" checked data-sorte="${sorte}" data-rang="${i}">
    <span><strong>${echapperHtml(x.debut)} à ${echapperHtml(x.fin)}</strong> ${echapperHtml(x.titre)}${detail ? ` <span class="doux">${echapperHtml(detail)}</span>` : ''}</span></label></li>`;

function periodeHoraire({ periodes: [p] }) { // texte, échappé à l'affichage
  if (!p) return '';
  if (p.du && p.au) return `, du ${formaterDate(p.du)} au ${formaterDate(p.au)}`;
  return p.du ? `, à partir du ${formaterDate(p.du)}` : `, jusqu'au ${formaterDate(p.au)}`;
}

function sectionApercu({ evenements, horaires, du, au, illisibles, horsPeriode }) {
  const jours = [...new Set(evenements.map((e) => e.date))];
  return `<div class="carte" id="apercu-captures"><h2>3. Vérifie</h2>
    <p class="doux">Compare avec tes captures et décoche ce qui est faux.</p>
    ${illisibles.length ? message('info', `${creneaux(illisibles.length)} illisible${illisibles.length > 1 ? 's' : ''}, laissé${illisibles.length > 1 ? 's' : ''} de côté : ${illisibles.slice(0, 5).join(' ; ')}${illisibles.length > 5 ? '...' : ''}`) : ''}
    ${horsPeriode ? message('info', `Créneaux trop loin d'aujourd'hui, laissés de côté : ${horsPeriode}.`) : ''}
    ${jours.map((date) => `<h3 class="jour-captures">${echapperHtml(libelleJourCourt(date))}</h3>
      <ul class="liste-captures">${evenements.map((e, i) => (e.date === date ? caseCreneau('evenements', i, e, '') : '')).join('')}</ul>`).join('')}
    ${horaires.length ? `<h3 class="jour-captures">Chaque semaine</h3>
      <ul class="liste-captures">${horaires.map((h, i) => caseCreneau('horaires', i, h, h.jours.map((j) => JOURS[j - 1]).join(', ') + periodeHoraire(h))).join('')}</ul>` : ''}
    ${du ? `<p class="doux petit-texte">Du ${formaterDate(du)} au ${formaterDate(au)}, ces créneaux remplacent ceux de tes captures précédentes.</p>` : ''}
    <div class="pile"><button type="button" class="bouton principal" id="enregistrer-captures"></button></div></div>`;
}

export async function afficherImportCaptures(conteneur) {
  const aujourdhui = jourISO();
  conteneur.innerHTML = `<div class="entete entete-retour">${boutonIcone('retour', 'Retour', { href: '#/disponibilites' })}
      <span class="titre-petit">Importer des captures</span><span class="espace-bouton"></span></div>
    <div class="carte"><h2>1. Donne tes captures à Claude</h2>
      <p class="doux">Fais une capture de chaque semaine de ton emploi du temps, avec les dates et les heures visibles. Dans Claude, joins tes captures et colle la consigne.</p>
      <div class="pile"><button type="button" class="bouton principal" id="copier-consigne">Copier la consigne</button></div>
      <div id="resultat-copie" aria-live="polite"></div>
      <details class="aide-dispo"><summary>Voir la consigne</summary><div class="champ"><textarea id="consigne" rows="10" readonly aria-label="Consigne pour Claude"></textarea></div></details></div>
    <div class="carte"><h2>2. Colle sa réponse ici</h2>
      <div class="champ"><textarea id="texte-captures" rows="6" maxlength="${TEXTE_MAX}" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Réponse de Claude" placeholder="Toute la réponse de Claude"></textarea></div>
      <div id="resultat-lecture" aria-live="polite"></div>
      <div class="pile"><button type="button" class="bouton principal" id="lire-captures">Voir les créneaux</button></div></div>
    <div id="zone-apercu"></div>`;
  const $ = (sel) => conteneur.querySelector(sel);
  $('#consigne').value = consigneCaptures(aujourdhui);
  $('#texte-captures').value = brouillon;
  $('#texte-captures').addEventListener('input', (ev) => { brouillon = ev.target.value; $('#zone-apercu').innerHTML = ''; });

  $('#copier-consigne').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('#consigne').value);
      $('#resultat-copie').innerHTML = message('succes', 'Consigne copiée. Colle-la dans Claude avec tes captures, puis reviens ici avec sa réponse.');
    } catch { // copie refusée par le navigateur : le texte est montré et sélectionné
      $('#consigne').closest('details').open = true;
      $('#consigne').select();
      $('#resultat-copie').innerHTML = message('info', "La copie n'a pas marché. Le texte est sélectionné : copie-le à la main.");
    }
  });

  $('#lire-captures').addEventListener('click', () => {
    const lus = lireCaptures($('#texte-captures').value, aujourdhui);
    $('#resultat-lecture').innerHTML = lus.erreur ? message('erreur', lus.erreur) : '';
    $('#zone-apercu').innerHTML = lus.erreur ? '' : sectionApercu(lus);
    if (!lus.erreur) brancherApercu(lus);
  });

  function brancherApercu(lus) {
    const carte = $('#apercu-captures');
    const bouton = carte.querySelector('#enregistrer-captures');
    const coches = (sorte) => [...carte.querySelectorAll(`[data-sorte="${sorte}"]:checked`)].map((c) => lus[sorte][Number(c.dataset.rang)]);
    const compter = () => {
      const n = carte.querySelectorAll('[data-sorte]:checked').length;
      bouton.disabled = !n;
      bouton.textContent = n ? `Ajouter ${n > 1 ? `ces ${n} créneaux` : 'ce créneau'}` : 'Aucun créneau choisi';
    };
    carte.addEventListener('change', compter);
    compter();
    carte.scrollIntoView({ block: 'start' });
    bouton.addEventListener('click', async () => {
      bouton.disabled = true;
      const choisis = { ...lus, evenements: coches('evenements'), horaires: coches('horaires') };
      await enregistrerCaptures(choisis);
      brouillon = '';
      const n = choisis.evenements.length + choisis.horaires.length;
      const semaine = choisis.evenements[0]?.date ?? aujourdhui;
      conteneur.querySelectorAll('.carte').forEach((c) => c.remove());
      $('#zone-apercu').innerHTML = `<div class="carte"><h2>Emploi du temps ajouté</h2>
        ${message('succes', `${creneaux(n)} dans tes disponibilités.`)}
        <div class="pile"><a class="bouton principal" href="#/agenda?vue=semaine&date=${encodeURIComponent(semaine)}">Voir ma semaine</a>
          <button type="button" class="bouton" id="autres-captures">Importer d'autres captures</button>
          <a class="bouton" href="#/disponibilites">Mes disponibilités</a></div></div>`;
      $('#autres-captures').addEventListener('click', () => afficherImportCaptures(conteneur));
      window.scrollTo(0, 0);
    });
  }
}
