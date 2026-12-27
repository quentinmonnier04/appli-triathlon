// Calendrier où l'on choisit des dates au doigt (F-158) : un appui prend ou retire un jour, un glissement prend tous les
// jours entre deux dates. Le numéro prend la semaine (lundi à vendredi), l'initiale prend la colonne du mois.
// Un geste vertical fait défiler la page (CSS touch-action: pan-y) : la sélection commence par un geste horizontal.

import { basculerDates, changerDates, datesEntre } from '../logique/horaires.js';
import { ajouterJours, debutMois, grilleMois, libelleJourCourt, libelleMois, lundiDe, numeroSemaine } from '../logique/dates.js';
import { echapperHtml } from '../logique/format.js';
import { boutonIcone } from './composants.js';

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const SEUIL = 8; // px avant qu'un appui devienne un glissement
const MOIS_MAX = 13;

export function brancherCalendrierDates(zone, depart, aujourdhui, surChange) {
  let selection = [...depart];
  const premierMois = debutMois(aujourdhui);
  const moisSuivant = (m, n) => { let d = m; for (let i = 0; i < Math.abs(n); i += 1) d = n > 0 ? debutMois(ajouterJours(d, 31)) : debutMois(ajouterJours(d, -1)); return d; };
  const dernierMois = moisSuivant(premierMois, MOIS_MAX);
  const premiere = selection.find((d) => d >= aujourdhui);
  let mois = premiere && debutMois(premiere) <= dernierMois ? debutMois(premiere) : premierMois;
  let geste = null; // { date, x, y, avant, ajouter, actif }
  let ignorerClic = false;

  zone.innerHTML = `<div class="choix-mois">${boutonIcone('precedent', 'Mois précédent', { id: 'mois-avant' })}
      <strong id="mois-affiche" aria-live="polite"></strong>${boutonIcone('suivant', 'Mois suivant', { id: 'mois-apres' })}</div>
    <div class="calendrier-dates"></div>`;
  const grille = zone.querySelector('.calendrier-dates');

  const marquer = () => {
    const pris = new Set(selection);
    grille.querySelectorAll('[data-date]').forEach((b) => {
      const oui = pris.has(b.dataset.date);
      b.classList.toggle('actif', oui);
      b.setAttribute('aria-pressed', String(oui));
    });
  };
  const changer = (nouvelle) => { selection = nouvelle; marquer(); surChange(selection); };

  const dessiner = () => {
    zone.querySelector('#mois-affiche').textContent = libelleMois(mois);
    zone.querySelector('#mois-avant').disabled = mois <= premierMois;
    zone.querySelector('#mois-apres').disabled = mois >= dernierMois;
    grille.innerHTML = `<span></span>${JOURS.map((nom, i) => `<button type="button" class="tete-calendrier" data-colonne="${i}" aria-label="Tous les ${nom.toLowerCase()}s du mois">${nom.slice(0, 1)}</button>`).join('')}
      ${grilleMois(mois).map((semaine) => {
    const lundi = lundiDe(semaine.find(Boolean));
    return `<button type="button" class="tete-calendrier" data-semaine="${lundi}" aria-label="Semaine ${numeroSemaine(lundi)}, du lundi au vendredi">S${numeroSemaine(lundi)}</button>
        ${semaine.map((d) => (d ? `<button type="button" class="jour-calendrier${d === aujourdhui ? ' jour-courant' : ''}" data-date="${d}" aria-label="${echapperHtml(libelleJourCourt(d))}">${Number(d.slice(8))}</button>` : '<span></span>')).join('')}`;
  }).join('')}`;
    marquer();
  };

  zone.querySelector('#mois-avant').addEventListener('click', () => { mois = moisSuivant(mois, -1); dessiner(); });
  zone.querySelector('#mois-apres').addEventListener('click', () => { mois = moisSuivant(mois, 1); dessiner(); });

  // Appui simple, clavier compris.
  grille.addEventListener('click', (ev) => {
    if (ignorerClic) { ignorerClic = false; return; }
    const b = ev.target.closest('button');
    if (!b) return;
    const { date, semaine, colonne } = b.dataset;
    if (date) changer(basculerDates(selection, [date]));
    else if (semaine) changer(basculerDates(selection, datesEntre(semaine, ajouterJours(semaine, 4))));
    else changer(basculerDates(selection, grilleMois(mois).map((s) => s[Number(colonne)]).filter(Boolean)));
  });

  // Glissement.
  grille.addEventListener('pointerdown', (ev) => {
    ignorerClic = false;
    const date = ev.target.closest('[data-date]')?.dataset.date;
    if (!date || ev.button !== 0 || geste) return;
    geste = { id: ev.pointerId, date, x: ev.clientX, y: ev.clientY, avant: selection, ajouter: !selection.includes(date), actif: false };
  });
  grille.addEventListener('pointermove', (ev) => {
    if (!geste || ev.pointerId !== geste.id) return;
    if (!geste.actif) {
      const [dx, dy] = [Math.abs(ev.clientX - geste.x), Math.abs(ev.clientY - geste.y)];
      if (Math.hypot(dx, dy) < SEUIL) return;
      if (ev.pointerType !== 'mouse' && dy > dx) { geste = null; return; } // le doigt fait défiler la page
      geste.actif = true;
      grille.setPointerCapture(ev.pointerId);
    }
    const date = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-date]')?.dataset.date;
    if (date && grille.contains(grille.querySelector(`[data-date="${date}"]`))) changer(changerDates(geste.avant, datesEntre(geste.date, date), geste.ajouter));
  });
  const finir = (annule) => (ev) => {
    if (!geste || ev.pointerId !== geste.id) return;
    if (geste.actif) {
      ignorerClic = !annule;
      setTimeout(() => { ignorerClic = false; }, 50);
      if (annule) changer(geste.avant); // la page a défilé : rien n'est changé
    }
    geste = null;
  };
  grille.addEventListener('pointerup', finir(false));
  grille.addEventListener('pointercancel', finir(true));
  grille.addEventListener('touchmove', (ev) => { if (geste?.actif && ev.cancelable) ev.preventDefault(); }, { passive: false });
  dessiner();
}
