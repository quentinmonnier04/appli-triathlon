// Périodes d'un horaire répété toutes les semaines (F-156), dans l'écran Mes disponibilités.

import { echapperHtml } from '../logique/format.js';
import { boutonIcone } from './composants.js';

const ligne = (p, i) => `<li class="ligne-periode">
    <div class="champ"><label for="periode-du-${i}">Du</label><input type="date" id="periode-du-${i}" data-rang="${i}" data-borne="du" value="${echapperHtml(p.du ?? '')}"></div>
    <div class="champ"><label for="periode-au-${i}">Au</label><input type="date" id="periode-au-${i}" data-rang="${i}" data-borne="au" value="${echapperHtml(p.au ?? '')}"></div>
    ${boutonIcone('fermer', `Retirer la période ${i + 1}`).replace('<button', `<button data-retirer-periode="${i}"`)}</li>`;

// Remplit la zone ; surChange(periodes) à chaque modification.
export function brancherPeriodes(zone, depart, surChange) {
  const periodes = structuredClone(depart);
  zone.innerHTML = `<span class="etiquette-champ">Périodes (facultatif)</span>
    <p class="aide" id="resume-periodes" aria-live="polite"></p>
    <ul class="liste-periodes"></ul>
    <button type="button" class="bouton" id="ajouter-periode">Ajouter une période</button>`;
  const liste = zone.querySelector('.liste-periodes');
  const marquer = () => {
    const n = periodes.filter((p) => p.du || p.au).length;
    zone.querySelector('#resume-periodes').textContent = n ? `${n} période${n > 1 ? 's' : ''}, avec les mêmes heures.` : "Sans période, l'horaire vaut toute l'année.";
    surChange(structuredClone(periodes));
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
  dessiner();
}
