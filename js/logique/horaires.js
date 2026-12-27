// Indisponibilités choisies au doigt (F-158) : dates sur un calendrier, heures peintes sur une grille. Fonctions pures.
// Horaire enregistré : { titre, heures: [{ jours, debut, fin }], dates: [AAAA-MM-JJ] ou null, periodes }.
//   dates : seulement ces jours-là ; null : toutes les semaines, pendant les périodes (vide = toute l'année).
// Avant la v2.6.0, et pour un horaire lu sur une capture : { titre, jours, debut, fin, periodes }.
// Saisie en cours : { titre, mode: 'DATES' | 'SEMAINE', dates, jours, periodes, pareil, heures } ; heures donne pour chaque
// jour (1 = lundi ... 7 = dimanche, 0 = tous les jours pareil) des intervalles [début, fin] en minutes.

import { ajouterJours, joursEntre, lundiDe } from './dates.js';
import { dansPeriodes, periodesDe, validerPeriodes } from './periodes.js';

export const PAS_MIN = 30; // minutes : précision du doigt
const SEMAINE = [1, 2, 3, 4, 5, 6, 7];
const JOUR_MIN = 1440;

export const enMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const enHeure = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const jourSemaine = (date) => joursEntre(lundiDe(date), date) + 1; // 1 = lundi

// --- Lecture d'un horaire enregistré ---

export function heuresDe(plage) {
  return plage.heures ?? [{ jours: plage.jours, debut: plage.debut, fin: plage.fin }];
}

// Heures occupées par un horaire à une date : [{ debut, fin }].
export function heuresDuJour(plage, date) {
  if (plage.dates ? !plage.dates.includes(date) : !dansPeriodes(periodesDe(plage), date)) return [];
  const jour = jourSemaine(date);
  return heuresDe(plage).filter((h) => h.jours.includes(jour)).map(({ debut, fin }) => ({ debut, fin }));
}

// Dates triées -> suites de jours qui se suivent : [{ du, au }].
export function suitesDeDates(dates) {
  const suites = [];
  for (const d of [...dates].sort()) {
    const derniere = suites[suites.length - 1];
    if (derniere && ajouterJours(derniere.au, 1) === d) derniere.au = d;
    else suites.push({ du: d, au: d });
  }
  return suites;
}

// --- Dates du calendrier ---

// Toutes les dates entre a et b, dans un sens ou dans l'autre.
export function datesEntre(a, b) {
  const [du, au] = a <= b ? [a, b] : [b, a];
  return Array.from({ length: joursEntre(du, au) + 1 }, (_, i) => ajouterJours(du, i));
}

// Ajoute des dates à la sélection, ou les en retire.
export function changerDates(selection, dates, ajouter) {
  const s = new Set(selection);
  for (const d of dates) { if (ajouter) s.add(d); else s.delete(d); }
  return [...s].sort();
}

// Groupe entier touché (semaine, colonne) : ajouté, ou retiré s'il était déjà complet.
export function basculerDates(selection, dates) {
  return changerDates(selection, dates, !dates.every((d) => selection.includes(d)));
}

// --- Heures peintes ---

// Ajoute ou retire [debut, fin] à des intervalles ; ceux qui se touchent sont réunis.
export function changerHeures(intervalles, debut, fin, ajouter) {
  if (!ajouter) {
    return intervalles.flatMap(([a, b]) => [[a, Math.min(b, debut)], [Math.max(a, fin), b]].filter(([x, y]) => x < y));
  }
  const reunis = [];
  for (const [a, b] of [...intervalles, [debut, fin]].sort((x, y) => x[0] - y[0])) {
    const dernier = reunis[reunis.length - 1];
    if (dernier && a <= dernier[1]) dernier[1] = Math.max(dernier[1], b);
    else reunis.push([a, b]);
  }
  return reunis;
}

export const estPris = (intervalles, minute) => intervalles.some(([a, b]) => minute >= a && minute < b);

// Heures couvertes par un geste, de la minute touchée à la minute atteinte, arrondies à la demi-heure.
export function heuresDuGeste(depart, arrivee) {
  const [a, b] = depart <= arrivee ? [depart, arrivee] : [arrivee, depart];
  const debut = Math.max(0, Math.min(JOUR_MIN - PAS_MIN, Math.floor(a / PAS_MIN) * PAS_MIN));
  return [debut, Math.min(JOUR_MIN, Math.max(debut + PAS_MIN, Math.ceil(b / PAS_MIN) * PAS_MIN))];
}

// Simple appui : l'heure entière touchée.
export function heureTouchee(minute) {
  const debut = Math.max(0, Math.min(23, Math.floor(minute / 60))) * 60;
  return [debut, debut + 60];
}

// --- Saisie ---

export function saisieVide() {
  return { titre: '', mode: 'DATES', dates: [], jours: [], periodes: [], pareil: true, heures: Object.fromEntries([0, ...SEMAINE].map((j) => [j, []])) };
}

// Horaire enregistré -> saisie, pour le modifier.
export function saisieDepuis(plage) {
  const saisie = { ...saisieVide(), titre: plage.titre, mode: plage.dates ? 'DATES' : 'SEMAINE', dates: plage.dates ?? [], periodes: periodesDe(plage) };
  const heures = heuresDe(plage);
  const poser = (jour, h) => { saisie.heures[jour] = changerHeures(saisie.heures[jour], enMinutes(h.debut), enMinutes(h.fin), true); };
  saisie.jours = SEMAINE.filter((j) => heures.some((h) => h.jours.includes(j)));
  const concernes = plage.dates ? joursConcernes(saisie) : saisie.jours;
  saisie.pareil = heures.every((h) => concernes.every((j) => h.jours.includes(j)));
  for (const h of heures) (saisie.pareil ? [0] : h.jours).forEach((j) => poser(j, h));
  return saisie;
}

// Jours de la semaine à montrer quand les heures changent d'un jour à l'autre.
export function joursConcernes({ mode, dates }) {
  return mode === 'SEMAINE' ? SEMAINE : SEMAINE.filter((j) => dates.some((d) => jourSemaine(d) === j));
}

// Passe de "tous les jours pareil" à "selon le jour", ou l'inverse, en gardant les heures déjà peintes.
export function changerPareil(saisie, pareil) {
  if (pareil === saisie.pareil) return saisie;
  const heures = structuredClone(saisie.heures);
  if (pareil) {
    heures[0] = heures[joursConcernes(saisie).find((j) => heures[j].length)] ?? [];
    const jours = saisie.mode === 'SEMAINE' ? SEMAINE.filter((j) => heures[j].length) : saisie.jours;
    return { ...saisie, pareil, heures, jours };
  }
  const cibles = saisie.mode === 'SEMAINE' ? saisie.jours : SEMAINE;
  for (const j of SEMAINE) heures[j] = cibles.includes(j) ? structuredClone(heures[0]) : [];
  return { ...saisie, pareil, heures };
}

// Saisie -> { plage, erreurs }.
export function validerSaisie(saisie) {
  const { periodes, erreur } = saisie.mode === 'SEMAINE' ? validerPeriodes(saisie.periodes) : { periodes: [], erreur: null };
  const erreurs = {};
  if (erreur) erreurs.periode = erreur;
  const parHeures = new Map(); // mêmes heures sur plusieurs jours : une seule ligne
  const jours = saisie.pareil ? [0] : joursConcernes(saisie);
  for (const j of jours) {
    const reunies = saisie.heures[j].reduce((liste, [a, b]) => changerHeures(liste, a, b, true), []);
    for (const [a, b] of reunies) {
      const cle = `${enHeure(a)}|${enHeure(b)}`;
      parHeures.set(cle, [...(parHeures.get(cle) ?? []), ...(j ? [j] : saisie.mode === 'SEMAINE' ? [...saisie.jours].sort() : SEMAINE)]);
    }
  }
  if (saisie.mode === 'DATES' && !saisie.dates.length) erreurs.jours = 'Choisis au moins une date sur le calendrier.';
  if (saisie.mode === 'SEMAINE' && saisie.pareil && !saisie.jours.length) erreurs.jours = 'Choisis au moins un jour.';
  if (!parHeures.size) erreurs.heures = "Choisis au moins une heure sur la grille.";
  const heures = [...parHeures].map(([cle, js]) => ({ jours: js, debut: cle.slice(0, 5), fin: cle.slice(6) })).sort((x, y) => x.jours[0] - y.jours[0] || x.debut.localeCompare(y.debut));
  return {
    plage: { titre: String(saisie.titre ?? '').trim().slice(0, 40) || 'Occupé', heures, dates: saisie.mode === 'DATES' ? [...saisie.dates].sort() : null, periodes },
    erreurs,
  };
}
