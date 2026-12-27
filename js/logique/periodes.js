// Périodes d'un horaire (F-156) : plusieurs intervalles de dates pour la même plage horaire. Fonctions pures.
// Période { du, au }, dates incluses ; null = sans limite. Liste vide = toute l'année.

import { ajouterJours, lundiDe, libelleMois } from './dates.js';

const DEBUT = '0000-01-01';
const FIN = '9999-12-31';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const bornes = (p) => ({ du: p.du ?? DEBUT, au: p.au ?? FIN });
const rendre = (p) => ({ du: p.du === DEBUT ? null : p.du, au: p.au === FIN ? null : p.au });

// Périodes d'un horaire enregistré ; avant la v2.5.0, une seule période dans du et au.
export function periodesDe(plage) {
  return plage.periodes ?? (plage.du || plage.au ? [{ du: plage.du ?? null, au: plage.au ?? null }] : []);
}

export function dansPeriodes(periodes, date) {
  return !periodes.length || periodes.some((p) => { const b = bornes(p); return date >= b.du && date <= b.au; });
}

// Lignes saisies -> { periodes, erreur } : lignes vides ignorées, ordre des dates, périodes qui se touchent réunies.
export function validerPeriodes(lignes) {
  const pleines = (lignes ?? []).map((p) => ({ du: p.du || null, au: p.au || null })).filter((p) => p.du || p.au);
  if (pleines.some((p) => (p.du && !DATE.test(p.du)) || (p.au && !DATE.test(p.au)))) return { periodes: [], erreur: 'Date invalide.' };
  if (pleines.some((p) => p.du && p.au && p.au < p.du)) return { periodes: [], erreur: 'La fin de chaque période doit être après son début.' };
  return { periodes: reunir(pleines), erreur: null };
}

// Périodes triées ; celles qui se chevauchent ou se suivent sont réunies.
export function reunir(periodes) {
  const suite = [];
  for (const p of periodes.map(bornes).sort((a, b) => a.du.localeCompare(b.du))) {
    const dernier = suite[suite.length - 1];
    if (dernier && (dernier.au === FIN || p.du <= ajouterJours(dernier.au, 1))) {
      if (p.au > dernier.au) dernier.au = p.au;
    } else suite.push({ ...p });
  }
  return suite.map(rendre);
}

// Semaine (lundi) entièrement couverte par une période. Aucune période : aucune semaine cochée.
export function semaineCochee(periodes, lundi) {
  const dimanche = ajouterJours(lundi, 6);
  return periodes.map(bornes).some((p) => p.du <= lundi && p.au >= dimanche);
}

// Coche une semaine, ou la retire si elle était cochée (une période plus longue est alors coupée en deux).
export function basculerSemaine(periodes, lundi) {
  const dimanche = ajouterJours(lundi, 6);
  if (!semaineCochee(periodes, lundi)) return reunir([...periodes, { du: lundi, au: dimanche }]);
  return periodes.map(bornes).flatMap((p) => {
    if (p.au < lundi || p.du > dimanche) return [p];
    return [{ du: p.du, au: ajouterJours(lundi, -1) }, { du: ajouterJours(dimanche, 1), au: p.au }].filter((x) => x.du <= x.au);
  }).map(rendre);
}

// Semaines à cocher, rangées par mois du lundi : [{ mois, lundis }].
export function semainesParMois(aujourdhui, nombre = 52) {
  const mois = [];
  for (let i = 0; i < nombre; i += 1) {
    const lundi = ajouterJours(lundiDe(aujourdhui), 7 * i);
    const libelle = libelleMois(lundi);
    if (mois[mois.length - 1]?.mois !== libelle) mois.push({ mois: libelle, lundis: [] });
    mois[mois.length - 1].lundis.push(lundi);
  }
  return mois;
}
