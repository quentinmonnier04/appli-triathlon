// Formulaire d'une indisponibilité dans Mes disponibilités (F-150, F-158) : les jours d'abord (calendrier, ou toutes les
// semaines), puis les heures, les mêmes chaque jour ou selon le jour de la semaine.

import { changerPareil, joursConcernes, saisieDepuis, saisieVide, suitesDeDates, validerSaisie } from '../logique/horaires.js';
import { jourISO, libelleJourCourt } from '../logique/dates.js';
import { echapperHtml } from '../logique/format.js';
import { groupeChoix, message } from './composants.js';
import { brancherCalendrierDates } from './calendrier-dates.js';
import { brancherGrilleHeures } from './grille-heures.js';
import { brancherPeriodes } from './periodes.js';

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

export function formulaireHoraire(plage) {
  const s = plage ? saisieDepuis(plage) : saisieVide();
  return `<form class="carte" id="form-plage" novalidate><h2>${plage ? 'Modifier une indisponibilité' : 'Ajouter une indisponibilité'}</h2>
    <div class="champ"><label for="plage-titre">Nom</label><input id="plage-titre" maxlength="40" placeholder="Travail, cours..." value="${echapperHtml(s.titre)}"></div>
    ${groupeChoix('mode-horaire', '1. Quels jours ?', [{ valeur: 'DATES', libelle: 'Des dates' }, { valeur: 'SEMAINE', libelle: 'Toutes les semaines' }], s.mode)}
    <div id="zone-jours"></div>
    ${groupeChoix('pareil', '2. Quelles heures ?', [{ valeur: 'OUI', libelle: 'Tous les jours pareil' }, { valeur: 'NON', libelle: 'Selon le jour' }], s.pareil ? 'OUI' : 'NON')}
    <div id="zone-heures"></div>
    <div id="erreurs-plage" aria-live="polite"></div>
    <div class="pile"><button type="submit" class="bouton principal">${plage ? 'Enregistrer les modifications' : 'Ajouter'}</button>
      ${plage ? '<button type="button" class="bouton" id="annuler-plage">Annuler</button>' : ''}</div></form>`;
}

function resumeDates(dates) { // texte, pas du HTML
  if (!dates.length) return 'Touche un jour, ou glisse le doigt sur plusieurs. S1, S2... prend la semaine, du lundi au vendredi.';
  const suites = suitesDeDates(dates);
  const textes = suites.slice(0, 4).map((x) => (x.du === x.au ? libelleJourCourt(x.du) : `${libelleJourCourt(x.du)} au ${libelleJourCourt(x.au)}`));
  return `${dates.length} jour${dates.length > 1 ? 's' : ''} : ${textes.join(', ')}${suites.length > 4 ? '...' : ''}`;
}

// surEnregistrer(plage) est appelé quand la saisie est complète.
export function brancherHoraire(form, plage, surEnregistrer) {
  let saisie = plage ? saisieDepuis(plage) : saisieVide();
  const zoneJours = form.querySelector('#zone-jours');
  const zoneHeures = form.querySelector('#zone-heures');

  const dessinerHeures = () => {
    const colonnes = saisie.pareil ? [0] : joursConcernes(saisie);
    if (!colonnes.length) { zoneHeures.innerHTML = "<p class=\"aide\">Choisis d'abord des dates.</p>"; return; }
    brancherGrilleHeures(zoneHeures, colonnes, saisie.heures, (heures) => { saisie.heures = heures; });
  };

  const dessinerJours = () => {
    if (saisie.mode === 'DATES') {
      zoneJours.innerHTML = '<div id="calendrier-saisie"></div><p class="aide" id="resume-dates" aria-live="polite"></p>';
      const resume = zoneJours.querySelector('#resume-dates');
      resume.textContent = resumeDates(saisie.dates);
      brancherCalendrierDates(zoneJours.querySelector('#calendrier-saisie'), saisie.dates, jourISO(), (dates) => {
        const avant = String(joursConcernes(saisie));
        saisie.dates = dates;
        resume.textContent = resumeDates(dates);
        if (!saisie.pareil && String(joursConcernes(saisie)) !== avant) dessinerHeures();
      });
      return;
    }
    zoneJours.innerHTML = `${saisie.pareil ? `<div class="champ"><div class="choix-jours" role="group" aria-label="Jours">
        ${JOURS.map((nom, i) => `<button type="button" class="filtre${saisie.jours.includes(i + 1) ? ' actif' : ''}" data-jour="${i + 1}" aria-label="${nom}" aria-pressed="${saisie.jours.includes(i + 1)}">${nom.slice(0, 1)}</button>`).join('')}</div></div>` : ''}
      <div class="champ" id="zone-periodes"></div>`;
    zoneJours.querySelectorAll('[data-jour]').forEach((b) => b.addEventListener('click', () => {
      const jour = Number(b.dataset.jour);
      const pris = b.classList.toggle('actif');
      b.setAttribute('aria-pressed', String(pris));
      saisie.jours = pris ? [...saisie.jours, jour].sort() : saisie.jours.filter((j) => j !== jour);
    }));
    brancherPeriodes(zoneJours.querySelector('#zone-periodes'), saisie.periodes, (periodes) => { saisie.periodes = periodes; });
  };

  // Deux choix toujours remplis : toucher l'option déjà choisie ne la retire pas.
  form.querySelectorAll('[role="radio"][data-champ]').forEach((bouton) => bouton.addEventListener('click', () => {
    const { champ, valeur } = bouton.dataset;
    form.querySelectorAll(`[data-champ="${champ}"]`).forEach((b) => b.setAttribute('aria-checked', String(b === bouton)));
    if (champ === 'mode-horaire') {
      if (valeur === saisie.mode) return;
      saisie.mode = valeur;
    } else saisie = changerPareil(saisie, valeur === 'OUI');
    if (champ === 'mode-horaire' || saisie.mode === 'SEMAINE') dessinerJours();
    dessinerHeures();
  }));

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const { plage: prete, erreurs } = validerSaisie({ ...saisie, titre: form.querySelector('#plage-titre').value });
    const textes = Object.values(erreurs);
    form.querySelector('#erreurs-plage').innerHTML = textes.length ? message('erreur', textes.join(' ')) : '';
    if (!textes.length) surEnregistrer(prete);
  });
  dessinerJours();
  dessinerHeures();
}
