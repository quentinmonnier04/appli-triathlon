// Emploi du temps à côté de ce qu'on règle (F-155) : cours et travail derrière la semaine type d'un bloc, semaine par
// semaine, avec les alertes de chevauchement ; journée en bande dans l'éditeur de séance.

import { GRILLE } from '../logique/grille.js';
import {
  occupationsDuJour, fusionnerOccupations, conflits, placeOccupation, chevauchementsDuBloc, aDesDisponibilites,
} from '../logique/disponibilites.js';
import { volumeSeance_s } from '../logique/plan.js';
import { ajouterJours, lundiDe, joursEntre } from '../logique/dates.js';
import { echapperHtml } from '../logique/format.js';
import { message } from './composants.js';

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const jjmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
let semaineChoisie = null; // lundi affiché, gardé quand l'écran se réaffiche après un déplacement

// Le plan ajoute le numéro de semaine au titre ("Seuil S3", logique/plan.js) : retiré pour retrouver la case de la semaine type.
const sansNumero = (x) => (x.sport === 'REPOS' ? x.titre : x.titre.replace(/ S\d+$/, ''));

// Semaines réelles du bloc, sans celles déjà passées : [{ rang, lundi, seances }]. Séances du plan calculé si elles existent
// (durée de chaque semaine), sinon celles de la semaine type. Sans objectif, le bloc n'a pas de dates : semaine en cours.
export function semainesReelles({ vue, plan, indexBloc, grille, allures, aujourdhui }) {
  const courant = lundiDe(aujourdhui);
  const type = grille.map((s) => ({ ...s, duree_s: volumeSeance_s(s, allures) }));
  const toutes = vue.semaines.filter((s) => s.bloc === indexBloc && s.lundi).map((s, i) => ({ rang: i + 1, lundi: s.lundi }));
  if (!toutes.length) return [{ rang: null, lundi: courant, seances: type }];
  const aVenir = toutes.filter((s) => s.lundi >= courant);
  return (aVenir.length ? aVenir : toutes).map((s) => {
    const calculee = plan.find((p) => p.lundi === s.lundi && p.bloc === indexBloc);
    return {
      ...s,
      seances: calculee
        ? calculee.seances.map((x) => ({ ...x, titre: sansNumero(x), jour: joursEntre(s.lundi, x.date) + 1, duree_s: volumeSeance_s(x, allures) }))
        : type,
    };
  });
}

function texteAlerte(c, semaines) {
  const quand = c.lundis.length === semaines.length && semaines.length > 1
    ? 'toutes les semaines du bloc'
    : `semaine${c.lundis.length > 1 ? 's' : ''} du ${c.lundis.map(jjmm).join(', ')}`;
  const avec = c.avec.length > 3 ? `${c.avec.slice(0, 3).join(', ')} et ${c.avec.length - 3} autres` : c.avec.join(', ');
  return `${JOURS[c.jour - 1]} ${c.heure}, ${c.titre} : chevauche ${avec} (${quand}).`; // texte, pas du HTML : échappé par message()
}

// À placer au-dessus de la grille d'un bloc : choix de la semaine et alertes.
export function sectionEmploiDuTemps(semaines, disponibilites) {
  if (!aDesDisponibilites(disponibilites)) {
    return '<p class="doux"><a href="#/disponibilites">Ajoute tes cours et ton travail</a> pour les voir dans cette grille.</p>';
  }
  const alertes = chevauchementsDuBloc(semaines, disponibilites);
  return `${alertes.length ? message('erreur', `${alertes.length} séance${alertes.length > 1 ? 's' : ''} sur un créneau occupé`)
    + alertes.map((c) => message('info', texteAlerte(c, semaines))).join('') : message('succes', 'Aucune séance sur un créneau occupé.')}
    <div class="champ"><span class="etiquette-champ" id="etiquette-semaine-dispo">Emploi du temps affiché</span>
      <div class="choix-semaine" role="group" aria-labelledby="etiquette-semaine-dispo">
        ${semaines.map((s) => `<button type="button" class="filtre" data-semaine-dispo="${echapperHtml(s.lundi)}" aria-pressed="false">${s.rang ? `S${s.rang} · ` : ''}${echapperHtml(jjmm(s.lundi))}</button>`).join('')}</div></div>`;
}

// Dessine la semaine choisie derrière la grille et marque les séances gênées. Renvoie gene(jour, heure, duree_s), utilisé
// pendant qu'une séance est glissée.
export function brancherEmploiDuTemps(zone, semaines, disponibilites) {
  const alertes = chevauchementsDuBloc(semaines, disponibilites);
  let lundi = semaines.some((s) => s.lundi === semaineChoisie) ? semaineChoisie : semaines[0].lundi;
  function dessiner() {
    zone.querySelectorAll('.grille-occupe').forEach((x) => x.remove());
    zone.querySelectorAll('.grille-jour[data-jour]').forEach((colonne) => {
      const occupations = fusionnerOccupations(occupationsDuJour(disponibilites, ajouterJours(lundi, Number(colonne.dataset.jour) - 1)));
      for (const o of [...occupations].reverse()) {
        const place = placeOccupation(o, GRILLE);
        if (!place) continue;
        const el = document.createElement('div');
        el.className = 'grille-occupe';
        el.style.top = `${place.haut_px}px`;
        el.style.height = `${place.hauteur_px}px`;
        el.textContent = o.titre;
        el.insertAdjacentHTML('afterbegin', `<span class="lecteur">Occupé de ${echapperHtml(o.debut)} à ${echapperHtml(o.fin)} : </span>`);
        colonne.prepend(el); // derrière les séances
      }
    });
    zone.querySelectorAll('.grille-bloc[data-case]').forEach((lien) => {
      lien.classList.toggle('chevauche', alertes.some((c) => [c.jour, c.heure, c.titre].join('|') === lien.dataset.case && c.lundis.includes(lundi)));
    });
    zone.querySelectorAll('[data-semaine-dispo]').forEach((b) => {
      const actif = b.dataset.semaineDispo === lundi;
      b.classList.toggle('actif', actif);
      b.setAttribute('aria-pressed', String(actif));
    });
  }
  zone.querySelectorAll('[data-semaine-dispo]').forEach((b) => b.addEventListener('click', () => {
    lundi = b.dataset.semaineDispo;
    semaineChoisie = lundi;
    dessiner();
  }));
  dessiner();
  return (jour, heure, duree_s) => conflits(heure, duree_s, occupationsDuJour(disponibilites, ajouterJours(lundi, jour - 1))).length > 0;
}

// --- Éditeur de séance : la journée de 6 h à 22 h en bande, et la liste des créneaux occupés ---

const BANDE = { heureDebut: 6, heureFin: 22, pxParHeure: 1000 / 16 }; // positions en millièmes de la largeur
const enHeure = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export function bandeJour(occupations, { sport, heure, duree_s }) {
  const barre = (o, classe) => {
    const p = placeOccupation(o, BANDE);
    return p ? `<span class="${classe}" data-gauche="${p.haut_px}" data-largeur="${p.hauteur_px}"></span>` : '';
  };
  const debut = heure ? Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3, 5)) : 0;
  const seance = heure ? { debut: heure, fin: enHeure(Math.min(1440, debut + Math.round((duree_s || 3600) / 60))) } : null;
  return `<div class="bande-jour" aria-hidden="true">${fusionnerOccupations(occupations).map((o) => barre(o, 'bande-occupe')).join('')}
      ${seance ? barre(seance, `bande-seance sport-${sport}`) : ''}</div>
    <div class="bande-heures" aria-hidden="true">${[6, 10, 14, 18, 22].map((h) => `<span>${h} h</span>`).join('')}</div>
    ${occupations.length ? `<ul class="liste-occupe">${occupations.map((o) => `<li><b>${echapperHtml(o.debut)} à ${echapperHtml(o.fin)}</b> ${echapperHtml(o.titre)}</li>`).join('')}</ul>`
    : '<p class="doux">Rien dans ton emploi du temps ce jour-là.</p>'}`;
}

// Positions (CSP : element.style est permis, pas les styles dans le HTML).
export function placerBande(zone) {
  zone.querySelectorAll('[data-gauche]').forEach((el) => {
    el.style.left = `${el.dataset.gauche / 10}%`;
    el.style.width = `${el.dataset.largeur / 10}%`;
  });
}
