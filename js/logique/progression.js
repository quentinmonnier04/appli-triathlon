// Temps par sport et par semaine d'un bloc (F-82, F-83, F-88, D-59) : c'est l'utilisateur qui choisit la montée en
// charge, l'appli ne l'invente plus. Un bloc réglé à la main porte "temps" ({ SPORT: [minutes de la semaine 1, 2...] }) ;
// un sport absent de "temps" garde le volume des séances placées. Un bloc sans "temps" (enregistré avant D-59) garde
// l'ancien calcul automatique (logique/blocs.js) tant qu'il n'est pas modifié. Fonctions pures.

import { zoneEtape } from './allures.js';
import { surchargerSeance, surchargerEtape, volumeSeance_s, volumeSemaine_s } from './plan.js';

// Ordre d'affichage des sports ; les trois du triathlon sont toujours proposés, les autres seulement s'ils servent.
export const ORDRE_SPORTS = ['NATATION', 'VELO', 'CAP', 'ENCHAINEMENT', 'RENFO', 'AUTRE'];
const TOUJOURS = ['NATATION', 'VELO', 'CAP'];

// Ce qui augmente quand le temps dépasse celui des séances placées : VOLUME = endurance plus longue, répétitions
// inchangées ; MIXTE = tout augmente, répétitions comprises.
export const PROGRESSIONS = ['VOLUME', 'MIXTE'];
export const BLOC_PAR_DEFAUT = { semaines: 4, coupures: 1, coupure_pct: 70, progression: 'VOLUME' };
export const TEMPS_MAX_MIN = 40 * 60;

export const estManuel = (bloc) => Boolean(bloc?.temps);

// Semaines de travail d'un bloc réglé à la main (les semaines de coupure sont à la fin).
export const semainesTravail = (bloc) => bloc.semaines - (bloc.coupures ?? 0);

// Volume (s) des séances d'une grille, par sport ; les repos ne comptent pas.
export function volumesParSport(grille, allures = {}) {
  const total = {};
  for (const s of grille) {
    const v = volumeSeance_s(s, allures);
    if (v > 0) total[s.sport] = (total[s.sport] ?? 0) + v;
  }
  return total;
}

export const sommeTemps = (parSport) => Object.values(parSport).reduce((t, v) => t + v, 0);

export const multiplier = (parSport, pct) => Object.fromEntries(Object.entries(parSport).map(([s, v]) => [s, (v * pct) / 100]));

// Temps voulu (s) par sport pour la semaine de travail j (0 = la première) ; au-delà de la liste, la dernière valeur.
export function ciblesSemaine(bloc, parSport, j) {
  const cibles = { ...parSport };
  for (const [sport, minutes] of Object.entries(bloc.temps ?? {})) {
    if (minutes.length) cibles[sport] = minutes[Math.min(j, minutes.length - 1)] * 60;
  }
  return cibles;
}

// --- Adapter les séances de la semaine au temps voulu ---

const facile = (e, seuil_ms) => Boolean(e) && (zoneEtape(e, seuil_ms) ?? (e.allure_s ? 5 : 1)) <= 2; // F-169 : allure sans seuil connu, jamais allongée

// Étapes continues d'une séance ; une séance simple est sa propre étape.
function etapesContinues(seance) {
  if (!seance.blocs?.length) return [{ type: 'CONTINU', etape: seance }];
  return seance.blocs.filter((b) => b.type !== 'REPETITIONS' && b.etape);
}

// Étapes qui s'allongent en mode VOLUME : le corps de séance en endurance ; à défaut l'échauffement et le retour au calme.
function etapesEndurance(seances, seuil_ms) {
  const toutes = seances.flatMap(etapesContinues).filter((b) => facile(b.etape, seuil_ms));
  const corps = toutes.filter((b) => b.type === 'CONTINU');
  return (corps.length ? corps : toutes).map((b) => b.etape);
}

// Séances d'un même sport amenées au temps voulu. 0 : aucune séance cette semaine-là. Sous le temps des séances
// placées, tout est réduit (répétitions comprises).
function ajusterSport(seances, cible_s, progression, allures) {
  if (cible_s <= 0) return seances.map((s) => (volumeSeance_s(s, allures) > 0 ? null : structuredClone(s)));
  const volume = volumeSemaine_s(seances, allures);
  let resultat = seances.map((s) => structuredClone(s));
  if (!volume || Math.abs(cible_s - volume) < 60) return resultat;
  const sport = seances[0].sport;
  const volumeEtape = (e) => volumeSeance_s({ sport, duree_s: e.duree_s, distance_m: e.distance_m, allure_s: e.allure_s }, allures);
  let etapes = progression === 'VOLUME' && cible_s > volume ? etapesEndurance(resultat, allures[sport]).filter((e) => volumeEtape(e) > 0) : [];
  if (etapes.length) {
    const endurance = etapes.reduce((t, e) => t + volumeEtape(e), 0);
    const k = (endurance + cible_s - volume) / endurance;
    for (const e of etapes) {
      const { duree_s, distance_m } = surchargerEtape({ duree_s: e.duree_s, distance_m: e.distance_m }, k, sport);
      Object.assign(e, { duree_s, distance_m });
    }
  } else {
    resultat = resultat.map((s) => surchargerSeance(s, (cible_s / volume) * 100));
    etapes = resultat.flatMap(etapesContinues).map((b) => b.etape);
  }
  // Les arrondis laissent un petit écart : il va sur l'étape la plus longue, sans la réduire de plus de moitié.
  const ecart = Math.round((cible_s - volumeSemaine_s(resultat, allures)) / 60) * 60;
  const longue = etapes.filter((e) => e.duree_s > 0 && !e.distance_m).sort((a, b) => b.duree_s - a.duree_s)[0];
  if (ecart && longue) longue.duree_s = Math.max(300, Math.round(longue.duree_s / 120) * 60, longue.duree_s + ecart);
  return resultat;
}

// Grille d'une semaine de travail amenée au temps voulu par sport ({ SPORT: s }), dans le même ordre.
export function ajusterGrille(grille, cibles, progression, allures = {}) {
  const resultat = grille.map((s) => s);
  for (const sport of new Set(grille.map((s) => s.sport))) {
    if (sport === 'REPOS' || cibles[sport] === undefined) continue;
    const rangs = grille.map((s, i) => (s.sport === sport ? i : -1)).filter((i) => i >= 0);
    ajusterSport(rangs.map((i) => grille[i]), cibles[sport], progression, allures)
      .forEach((s, n) => { resultat[rangs[n]] = s; });
  }
  return resultat.filter(Boolean);
}

// --- Saisie du tableau (sport en lignes, semaines en colonnes), en minutes ---

// Tableau de départ : { SPORT: [minutes] } sur "travail" semaines ; semaines = temps voulus (s) déjà calculés, par sport.
// toujours : sports proposés même sans temps prévu (Mes sports, F-163).
export function tableauTemps(semaines, parSport, travail, toujours = TOUJOURS) {
  const utiles = new Set([...toujours, ...Object.keys(parSport), ...semaines.flatMap((c) => Object.keys(c))]);
  return Object.fromEntries(ORDRE_SPORTS.filter((s) => utiles.has(s)).map((sport) => [
    sport,
    Array.from({ length: travail }, (_, j) => Math.round((semaines[Math.min(j, semaines.length - 1)]?.[sport] ?? parSport[sport] ?? 0) / 60)),
  ]));
}

// Nombre de semaines changé : la dernière semaine est recopiée, ou les semaines en trop retirées.
export function redimensionnerTemps(temps, travail) {
  return Object.fromEntries(Object.entries(temps).map(([s, l]) => [s, Array.from({ length: travail }, (_, j) => l[Math.min(j, l.length - 1)] ?? 0)]));
}

// "Ajouter chaque semaine" : la semaine 1 ne change pas, puis +pas minutes par semaine. sport null = tous ceux déjà
// prévus en semaine 1.
export function remplirProgression(temps, sport, pas) {
  return Object.fromEntries(Object.entries(temps).map(([s, l]) => [
    s, (sport ? s === sport : l[0] > 0) ? l.map((_, j) => Math.min(TEMPS_MAX_MIN, l[0] + j * pas)) : [...l],
  ]));
}

// Temps à enregistrer : un sport laissé au volume de ses séances placées n'est pas gardé (il suivra la semaine type).
export function tempsAGarder(temps, parSport) {
  return Object.fromEntries(Object.entries(temps).filter(([s, l]) => l.some((m) => m !== Math.round((parSport[s] ?? 0) / 60))));
}

// Totaux (minutes) de chaque semaine de travail.
export function totauxTableau(temps, travail) {
  return Array.from({ length: travail }, (_, j) => Object.values(temps).reduce((t, l) => t + (l[j] || 0), 0));
}

// Sports dont le temps voulu ne va pas avec les séances placées : [{ sport, type: 'SANS_SEANCE' | 'ALLONGE', voulu_min, place_min }].
// ALLONGE : au moins une semaine demande plus d'une fois et demie le temps placé.
export function ecartsGrille(temps, parSport) {
  return Object.entries(temps).map(([sport, l]) => {
    const voulu = Math.max(0, ...l);
    const place = Math.round((parSport[sport] ?? 0) / 60);
    if (!voulu) return null;
    if (!place) return { sport, type: 'SANS_SEANCE', voulu_min: voulu, place_min: 0 };
    return voulu > place * 1.5 ? { sport, type: 'ALLONGE', voulu_min: voulu, place_min: place } : null;
  }).filter(Boolean);
}

// Texte saisi -> minutes ; "3h30", "3:30", "3 h", "45 min", "3,5" (heures) ; nombre seul : heures sous 10, minutes au-delà.
// Vide = 0 ; null si illisible ou au-delà de 40 h.
export function lireTemps(texte) {
  const t = String(texte ?? '').trim().toLowerCase().replace(/\s+/g, '').replace(',', '.');
  if (t === '' || t === '-') return 0;
  let minutes = null;
  let m;
  if ((m = t.match(/^(\d{1,2})[h:]([0-5]?\d)?$/))) minutes = Number(m[1]) * 60 + Number(m[2] ?? 0);
  else if ((m = t.match(/^(\d{1,4})(?:min|mn|m|')$/))) minutes = Number(m[1]);
  else if ((m = t.match(/^\d{1,4}(\.\d+)?$/))) minutes = m[1] || Number(t) < 10 ? Math.round(Number(t) * 60) : Number(t);
  return minutes !== null && minutes <= TEMPS_MAX_MIN ? minutes : null;
}

// Minutes -> texte court du tableau : "3h30", "45'", "0".
export function formaterTemps(minutes) {
  const m = Math.round(minutes || 0);
  if (!m) return '0';
  return m < 60 ? `${m}'` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}
