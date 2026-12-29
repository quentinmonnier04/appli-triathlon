// Lot LCO Coach (F-140 à F-146, D-52) : fonctions pures pour l'écran Coach (moi) et l'écran Entraîneur (l'athlète).

import { ajouterJours, lundiDe } from './dates.js';

// Seuil de hausse de charge, le même que le bilan de la semaine (F-131).
export const HAUSSE_MAX = 1.3;
// Fraîcheur en dessous de laquelle la fatigue est élevée (9.4).
export const TSB_FATIGUE = -30;

// Identifiant Intervals.icu comparable ("i123" et "123" désignent le même athlète).
const sansI = (id) => String(id ?? '').replace(/^i/, '');

// F-140 : réponse de GET /athletes -> [{ id, nom }] sans moi, triée par nom. Tous les autres champs (e-mail, clé...)
// sont jetés ici : rien d'autre n'est gardé ni mis en cache (D-52, ENF-13).
export function athletesCoaches(liste, monId) {
  return (liste ?? [])
    .filter((a) => a && a.id && sansI(a.id) !== sansI(monId))
    .map((a) => ({ id: String(a.id), nom: a.name || [a.firstname, a.lastname].filter(Boolean).join(' ') || String(a.id) }))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}

// E-15 : identifiant d'athlète lu dans l'adresse (D-21) : "i" facultatif puis des chiffres ; null sinon.
export function idAthleteValide(valeur) {
  return /^i?\d+$/.test(valeur ?? '') ? valeur : null;
}

// F-145 : séance mise dans le calendrier de l'athlète par son coach (créée par quelqu'un d'autre ou étiquetée par l'appli).
export function estSeanceDuCoach(brut, monId) {
  if (typeof brut?.external_id === 'string' && brut.external_id.startsWith('coach-')) return true;
  return Boolean(brut?.created_by_id) && sansI(brut.created_by_id) !== sansI(monId);
}

// F-144 : étiquette invisible (external_id) d'une séance créée depuis l'écran Coach.
export function externalIdCoach(date, hasard = Math.random) {
  return `coach-${date}-${Math.floor(hasard() * 36 ** 6).toString(36)}`;
}

const somme = (liste, debut, fin) => liste
  .filter((x) => x.date >= debut && x.date <= fin)
  .reduce((t, x) => t + (x.charge ?? 0), 0);

// F-142 : charge de 6 semaines (lundi à dimanche) : 4 semaines passées (réalisé), semaine en cours (réalisé + prévu
// restant, à partir d'aujourd'hui) et semaine suivante (prévu). Une séance prévue passée n'est plus comptée.
export function chargesParSemaine({ realisees = [], prevues = [], jour }) {
  const lundi = lundiDe(jour);
  const aVenir = prevues.filter((p) => p.date >= jour);
  return [-4, -3, -2, -1, 0, 1].map((k) => {
    const debut = ajouterJours(lundi, 7 * k);
    const fin = ajouterJours(debut, 6);
    return {
      lundi: debut,
      realisee: Math.round(somme(realisees, debut, fin)),
      prevue: Math.round(somme(aVenir, debut, fin)),
      statut: k < 0 ? 'passee' : k === 0 ? 'en-cours' : 'suivante',
    };
  });
}

// F-143 : alertes de surcharge (phrases simples). semaines : résultat de chargesParSemaine ; tsb : fraîcheur du jour.
export function alertesCoach({ semaines, tsb = null }) {
  const alertes = [];
  if (tsb !== null && tsb !== undefined && tsb < TSB_FATIGUE) {
    alertes.push(`Fatigue élevée (TSB ${tsb}) : allège les prochains jours.`);
  }
  const passees = semaines.filter((s) => s.statut === 'passee');
  const moyenne = passees.reduce((t, s) => t + s.realisee, 0) / (passees.length || 1);
  if (!moyenne) return alertes;
  const libelles = { 'en-cours': 'semaine en cours (réalisé + prévu)', suivante: 'semaine prochaine (prévu)' };
  for (const s of semaines.filter((x) => x.statut !== 'passee')) {
    const total = s.realisee + s.prevue;
    if (total > moyenne * HAUSSE_MAX) {
      const pct = Math.round((total / moyenne - 1) * 100);
      alertes.push(`Charge de la ${libelles[s.statut]} à +${pct} % de sa moyenne des 4 dernières semaines : risque de surcharge.`);
    }
  }
  return alertes;
}

// F-145 : séances du coach réparties en "à venir" (aujourd'hui compris, dans l'ordre) et "passées" (la plus récente
// d'abord), chacune marquée faite si une activité lui correspond (idsFaites, D-82) ; celle du jour passe avec elles une fois faite.
export function seancesEntraineur(seances, idsFaites, jour) {
  const faites = new Set((idsFaites ?? []).map(String));
  const triees = [...seances].sort((a, b) => a.date.localeCompare(b.date));
  return {
    a_venir: triees.filter((s) => s.date >= jour && !faites.has(String(s.id))),
    passees: triees.map((s) => ({ ...s, faite: faites.has(String(s.id)) })).filter((s) => s.date < jour || s.faite).reverse(),
  };
}

// F-146 : prochaine séance du coach entre aujourd'hui et dans 6 jours, pas encore faite, ou null.
export function prochaineSeanceCoach(seances, jour, idsFaites = []) {
  const fin = ajouterJours(jour, 6);
  return [...seances].filter((s) => s.date >= jour && s.date <= fin && !idsFaites.includes(String(s.id))).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}
