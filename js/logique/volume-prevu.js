// Volume prévu par sport d'une période à venir (F-33, D-79). Fonctions pures.
// Une étape ou une séance en durée n'a pas de distance : ses kilomètres sont estimés avec la vitesse moyenne du sport.

import { estBlocExercices } from './renforcement.js';
import { ALLURES_PAR_DEFAUT } from './graphique-seance.js';
import { dureeOccupee_s } from './plan.js';

const SPORTS_EN_KM = ['NATATION', 'VELO', 'CAP'];
const DUREE_MINI_S = 1800; // en dessous, la moyenne d'un sport ne veut rien dire

// Vitesse moyenne réelle par sport (m/s) : { CAP: 2.9, ... }, activités avec une durée et une distance seulement.
export function vitessesMoyennes(activites) {
  const vitesses = {};
  for (const code of SPORTS_EN_KM) {
    const utiles = activites.filter((a) => a.sport === code && a.distance_m > 0 && a.duree_s > 0);
    const duree_s = utiles.reduce((t, a) => t + a.duree_s, 0);
    if (duree_s >= DUREE_MINI_S) vitesses[code] = utiles.reduce((t, a) => t + a.distance_m, 0) / duree_s;
  }
  return vitesses;
}

// Étapes d'une séance, répétitions comptées : [{ etape, fois, arret }] ; une séance simple est une seule étape.
// arret : en natation, une récupération en durée se passe au bord du bassin, sans distance.
function etapes(seance) {
  if (!seance.blocs?.length) return [{ etape: seance, fois: 1 }];
  return seance.blocs.filter((b) => !estBlocExercices(b)).flatMap((b) => (b.type === 'REPETITIONS'
    ? [{ etape: b.effort, fois: b.repetitions ?? 0 }, { etape: b.recup, fois: b.repetitions ?? 0, arret: seance.sport === 'NATATION' }]
    : [{ etape: b.etape, fois: 1 }])).filter((x) => x.etape);
}

// Ce que disent les étapes : distance connue, et durée des étapes sans distance (total, et part où l'on avance).
function sommeEtapes(seance) {
  const somme = { distance_m: 0, duree_s: 0, mouvement_s: 0 };
  for (const { etape, fois, arret } of etapes(seance)) {
    if (etape.distance_m > 0) somme.distance_m += fois * etape.distance_m;
    else {
      somme.duree_s += fois * (etape.duree_s ?? 0);
      if (!arret) somme.mouvement_s += fois * (etape.duree_s ?? 0);
    }
  }
  return somme;
}

// Durée prévue : celle d'Intervals.icu, sauf si elle oublie les étapes en distance (sport sans allure seuil).
function dureePrevue_s(seance, vitesses) {
  const connues = seance.blocs?.length ? sommeEtapes(seance) : null;
  const incomplete = connues?.distance_m > 0 && !(seance.duree_s > connues.duree_s * 1.01);
  return seance.duree_s && !incomplete ? seance.duree_s : dureeOccupee_s(seance, vitesses);
}

// Distance prévue d'une séance : { distance_m, estimee }. Sans distance connue, un sport hors natation, vélo et course
// reste à 0 (il garde sa durée à l'écran, D-67).
export function distancePrevue(seance, vitesses = {}) {
  const { distance_m: connue_m, mouvement_s: enTemps_s } = sommeEtapes(seance);
  // Total déjà calculé en ligne : gardé s'il compte aussi les étapes en durée, pas s'il ne compte que les distances.
  if (seance.distance_m > connue_m * 1.01) return { distance_m: seance.distance_m, estimee: false };
  if (!SPORTS_EN_KM.includes(seance.sport) || !enTemps_s) return { distance_m: connue_m, estimee: false };
  const vitesse = vitesses[seance.sport] ?? ALLURES_PAR_DEFAUT[seance.sport];
  return { distance_m: Math.round(connue_m + enTemps_s * vitesse), estimee: true };
}

// Séances prévues -> { seances: [{ sport, duree_s, distance_m }], estimee }, à passer à totauxPeriode et totauxParSport.
// Le repos et la course objectif ne sont pas un volume d'entraînement (F-46, F-80).
export function volumePrevu(prevues, vitesses = {}) {
  let estimee = false;
  const seances = prevues.filter((s) => s.sport !== 'REPOS' && !s.objectif).map((s) => {
    const d = distancePrevue(s, vitesses);
    estimee ||= d.estimee;
    return { sport: s.sport, duree_s: dureePrevue_s(s, vitesses), distance_m: d.distance_m };
  });
  return { seances, estimee };
}
