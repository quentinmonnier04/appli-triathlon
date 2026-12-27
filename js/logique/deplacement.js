// Déplacement des séances prévues dans l'agenda, en les glissant (F-167). Fonctions pures.

import { ajouterJours, libelleJourCourt } from './dates.js';

// Une séance déjà faite reste à sa date ; la course objectif se change dans Objectif et plan.
export function estDeplacable(seance) {
  return !seance.objectif && !seance.faite;
}

// Séances prévues après un déplacement : [{ id, date, heure }]. L'ordre et les autres séances ne changent pas.
export function appliquerDeplacements(prevues, changements) {
  return prevues.map((p) => {
    const c = changements.find((x) => x.id === p.id);
    return c ? { ...p, date: c.date, heure: c.heure ?? null } : p;
  });
}

// Date visée : jour de la semaine affichée (1 = lundi), ou même jour dans la semaine d'à côté (semaine = -1 ou 1).
export function dateVisee(lundi, { jour, semaine = 0 }) {
  return ajouterJours(lundi, jour - 1 + 7 * semaine);
}

// "Mardi 29 déc. à 18:15", "Mardi 29 déc., sans heure" ; un repos n'a jamais d'heure, on ne le dit pas.
export function libelleCreneau(date, heure, { repos = false } = {}) {
  const jour = libelleJourCourt(date);
  if (heure) return `${jour} à ${heure}`;
  return repos ? jour : `${jour}, sans heure`;
}
