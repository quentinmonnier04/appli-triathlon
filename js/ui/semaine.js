// Agenda, vue semaine (F-152) : grille de 5 h à 23 h avec les créneaux occupés, les séances prévues (contour) et
// réalisées (plein). Toucher une heure ouvre l'éditeur à ce moment-là ; toucher une séance l'ouvre, la
// tenir appuyée la déplace (F-167, ui/deplacement.js).

import { GRILLE, dispositionSemaine, heureDepuisPosition } from '../logique/grille.js';
import { occupationsDuJour, fusionnerOccupations, conflits, placeOccupation } from '../logique/disponibilites.js';
import { dureeOccupee_s } from '../logique/plan.js';
import { ajouterJours, libelleJourCourt } from '../logique/dates.js';
import { echapperHtml } from '../logique/format.js';
import { message, flecheLien } from './composants.js';
import { icone, iconeSport } from './icones.js';
import { ouvrir } from './navigation.js';

function lienElement(x) {
  if (x.objectif) return '#/objectif';
  return x.realise ? `#/activite/${encodeURIComponent(x.id)}` : `#/seance/${encodeURIComponent(x.id)}`;
}

export function grilleSemaine({ lundi, parJour, disponibilites, allures = {}, aujourdhui }) {
  const jours = Array.from({ length: 7 }, (_, i) => {
    const date = ajouterJours(lundi, i);
    return { date, jour: i + 1, libelle: libelleJourCourt(date), occupations: occupationsDuJour(disponibilites, date) };
  });
  const elements = jours.flatMap(({ date, jour }) => [
    ...(parJour[date]?.prevues ?? []).map((s) => ({ ...s, jour })),
    ...(parJour[date]?.activites ?? []).map((a) => ({ ...a, jour, realise: true })),
  ]);
  const { blocs, sansHeure } = dispositionSemaine(elements, allures);
  const heures = Array.from({ length: GRILLE.heureFin - GRILLE.heureDebut }, (_, i) => GRILLE.heureDebut + i);
  const attributs = (x, classe) => `class="${classe} sport-${x.sport}${x.realise ? '' : ' prevue'}" href="${lienElement(x)}"${x.realise ? '' : ` data-prevue="${echapperHtml(x.id)}" data-jour="${x.jour}"`}
    aria-label="${echapperHtml(`${jours[x.jour - 1].libelle} ${x.heure ?? ''} ${x.titre}, ${x.realise ? 'réalisé' : 'prévu'}`)}"`;

  const alertes = jours.flatMap(({ date, libelle, occupations }) => (parJour[date]?.prevues ?? [])
    .filter((s) => !s.objectif && s.sport !== 'REPOS')
    .map((s) => ({ s, libelle, genes: conflits(s.heure, dureeOccupee_s(s, allures), occupations) }))
    .filter((x) => x.genes.length)
    .map((x) => `${x.libelle}, ${x.s.titre} (${x.s.heure}) chevauche ${x.genes[0].titre}`)); // texte, pas du HTML : échappé par message()

  return `<div class="carte semaine-grille"><div class="grille">
      <div class="grille-ligne grille-entete"><span></span>${jours.map((j) => `<span class="${j.date === aujourdhui ? 'jour-courant' : ''}">${echapperHtml(j.libelle.slice(0, 3))}<b>${Number(j.date.slice(8, 10))}</b></span>`).join('')}</div>
      <div class="grille-ligne grille-sans-heure"><span class="grille-libelle">Sans heure</span>
        ${jours.map((j) => `<div class="grille-cellule">${sansHeure.filter((x) => x.jour === j.jour)
    .map((x) => `<a ${attributs(x, 'grille-puce')}>${iconeSport(x.sport, 18)}</a>`).join('')}
          <a class="grille-ajout" href="#/seance/nouvelle?date=${encodeURIComponent(j.date)}" aria-label="Programmer une séance : ${echapperHtml(j.libelle)}">${icone('plus', 18)}</a></div>`).join('')}</div>
      <div class="grille-corps" data-hauteur="${(GRILLE.heureFin - GRILLE.heureDebut) * GRILLE.pxParHeure}">
        <div class="grille-heures" aria-hidden="true">${heures.map((h) => `<span data-haut="${(h - GRILLE.heureDebut) * GRILLE.pxParHeure}">${h} h</span>`).join('')}</div>
        ${jours.map((j) => `<div class="grille-jour" data-date="${echapperHtml(j.date)}">
          ${fusionnerOccupations(j.occupations).map((o) => ({ o, place: placeOccupation(o, GRILLE) })).filter((x) => x.place)
    .map(({ o, place }) => `<div class="grille-occupe" data-haut="${place.haut_px}" data-hauteur="${place.hauteur_px}"><span class="lecteur">Occupé de ${echapperHtml(o.debut)} à ${echapperHtml(o.fin)} : </span>${echapperHtml(o.titre)}</div>`).join('')}
          ${blocs.filter((b) => b.jour === j.jour).map((b) => `<a ${attributs(b.seance, 'grille-bloc')} data-haut="${b.toucher_haut_px}" data-hauteur="${b.toucher_hauteur_px}" data-colonne="${b.colonne}" data-nb="${b.nbColonnes}">
            <span class="grille-bloc-visuel" data-decalage="${b.haut_px - b.toucher_haut_px}" data-hauteur-visuel="${b.hauteur_px}">${iconeSport(b.seance.sport, 16)}
            <span class="grille-bloc-heure">${echapperHtml(b.seance.heure)}</span><span class="grille-bloc-titre">${echapperHtml(b.seance.titre)}</span></span></a>`).join('')}</div>`).join('')}
      </div></div>
      <div class="legende"><span class="legende-plein">Réalisé</span><span class="legende-contour">Prévu</span><span class="legende-occupe">Occupé</span></div>
      <p class="doux">Garde le doigt appuyé sur une séance prévue pour la déplacer. Touche une heure pour en programmer une, ou en ajouter une déjà faite si le jour est passé.</p></div>
    ${alertes.length ? message('info', `${alertes.join('. ')}.`) : ''}
    <a class="carte carte-lien" href="#/disponibilites"><div class="etiquette-carte">Mes disponibilités</div>${flecheLien()}
      <p class="doux">Travail, cours et calendriers importés.</p></a>`;
}

// Positions (CSP : pas de style dans le HTML, element.style est permis) et toucher d'une heure libre ou occupée.
export function brancherGrilleSemaine(zone) {
  const corps = zone.querySelector('.semaine-grille .grille-corps');
  if (!corps) return;
  corps.style.height = `${corps.dataset.hauteur}px`;
  corps.querySelectorAll('[data-haut]').forEach((el) => {
    el.style.top = `${el.dataset.haut}px`;
    if (el.dataset.hauteur) el.style.height = `${el.dataset.hauteur}px`;
    if (el.dataset.nb) {
      el.style.left = `${(Number(el.dataset.colonne) / Number(el.dataset.nb)) * 100}%`;
      el.style.width = `${100 / Number(el.dataset.nb)}%`;
    }
  });
  corps.querySelectorAll('.grille-bloc-visuel').forEach((v) => {
    v.style.marginTop = `${v.dataset.decalage}px`;
    v.style.height = `${v.dataset.hauteurVisuel}px`;
  });
  corps.querySelectorAll('.grille-jour').forEach((colonne) => colonne.addEventListener('click', (ev) => {
    if (ev.target !== colonne) return; // une séance a été touchée (les créneaux occupés laissent passer le toucher)
    const y = ev.clientY - colonne.getBoundingClientRect().top;
    ouvrir(`#/seance/nouvelle?date=${encodeURIComponent(colonne.dataset.date)}&heure=${heureDepuisPosition(y)}`);
  }));
}
