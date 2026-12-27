// Périodes d'un horaire dans l'écran Mes disponibilités (F-156) : semaines à cocher et dates à saisir, au choix.

import { basculerSemaine, semaineCochee, semainesParMois } from '../logique/periodes.js';
import { ajouterJours, numeroSemaine } from '../logique/dates.js';
import { echapperHtml, formaterDate } from '../logique/format.js';
import { boutonIcone } from './composants.js';

const jjmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

const ligne = (p, i) => `<li class="ligne-periode">
    <div class="champ"><label for="periode-du-${i}">Du</label><input type="date" id="periode-du-${i}" data-rang="${i}" data-borne="du" value="${echapperHtml(p.du ?? '')}"></div>
    <div class="champ"><label for="periode-au-${i}">Au</label><input type="date" id="periode-au-${i}" data-rang="${i}" data-borne="au" value="${echapperHtml(p.au ?? '')}"></div>
    ${boutonIcone('fermer', `Retirer la période ${i + 1}`).replace('<button', `<button data-retirer-periode="${i}"`)}</li>`;

const semaine = (lundi) => `<button type="button" class="filtre" data-lundi="${lundi}"
    aria-label="Semaine ${numeroSemaine(lundi)}, du ${formaterDate(lundi)} au ${formaterDate(ajouterJours(lundi, 6))}">${jjmm(lundi)}</button>`;

// Remplit la zone et renvoie une fonction qui donne les périodes saisies.
export function brancherPeriodes(zone, depart, aujourdhui) {
  let periodes = structuredClone(depart);
  zone.innerHTML = `<span class="etiquette-champ">Périodes</span>
    <p class="aide" id="resume-periodes" aria-live="polite"></p>
    <ul class="liste-periodes"></ul>
    <button type="button" class="bouton" id="ajouter-periode">Ajouter une période</button>
    <details class="aide-dispo"><summary class="bouton">Cocher des semaines</summary>
      <p class="doux">Touche chaque semaine concernée. La date est celle du lundi.</p>
      ${semainesParMois(aujourdhui).map((m) => `<div class="mois-semaines"><span class="doux">${echapperHtml(m.mois)}</span>
        <div class="choix-semaines">${m.lundis.map(semaine).join('')}</div></div>`).join('')}</details>`;
  const liste = zone.querySelector('.liste-periodes');

  const marquer = () => {
    const pleines = periodes.filter((p) => p.du || p.au);
    zone.querySelector('#resume-periodes').textContent = pleines.length
      ? `${pleines.length} période${pleines.length > 1 ? 's' : ''}, avec les mêmes jours et les mêmes heures.` : "Sans période, l'horaire vaut toute l'année.";
    zone.querySelectorAll('[data-lundi]').forEach((b) => {
      const cochee = semaineCochee(pleines, b.dataset.lundi);
      b.classList.toggle('actif', cochee);
      b.setAttribute('aria-pressed', String(cochee));
    });
  };
  const dessiner = () => { liste.innerHTML = periodes.map(ligne).join(''); marquer(); };

  liste.addEventListener('change', (ev) => {
    const { rang, borne } = ev.target.dataset;
    if (!borne) return;
    periodes[Number(rang)][borne] = ev.target.value || null;
    marquer();
  });
  liste.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-retirer-periode]');
    if (!b) return;
    periodes.splice(Number(b.dataset.retirerPeriode), 1);
    dessiner();
    zone.querySelector('#ajouter-periode').focus();
  });
  zone.querySelector('#ajouter-periode').addEventListener('click', () => {
    periodes.push({ du: null, au: null });
    dessiner();
    zone.querySelector(`#periode-du-${periodes.length - 1}`).focus();
  });
  zone.querySelectorAll('[data-lundi]').forEach((b) => b.addEventListener('click', () => {
    periodes = basculerSemaine(periodes.filter((p) => p.du || p.au), b.dataset.lundi);
    dessiner();
  }));
  dessiner();
  return () => periodes;
}
