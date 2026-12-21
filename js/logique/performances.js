// Courbes de performance (lots LA et LP : F-105, F-110 à F-114, D-34). Fonctions pures.
// Les courbes viennent d'Intervals.icu (spécification OpenAPI, schémas DataCurve, PowerCurve et PaceCurve) :
//   puissance et FC : "secs" (durée en s) et "values" (W ou bpm) alignés ;
//   allure : "distance" (m) et "values" (entier : temps en s pour couvrir la distance) alignés ;
//   "activity_id", "start_index", "end_index" : un élément par point (activité et morceau de séance du record).
// Ici on lit seulement les points demandés ; rien n'est recalculé.

import { ajouterJours } from './dates.js';

// Périodes de l'écran Performances (E-12) et code "curves" de l'API (description de l'endpoint :
// 42d = 42 derniers jours, all = tout, r.AAAA-MM-JJ.AAAA-MM-JJ = période).
export const PERIODES_PERF = [
  { code: '42j', libelle: '42 jours' },
  { code: '90j', libelle: '90 jours' },
  { code: 'annee', libelle: 'Cette année' },
  { code: 'tout', libelle: 'Tout' },
];

// Records calculés par l'appli : séances des 12 derniers mois (D-48). Ce qui est plus ancien ("avant12mois") est lu dans
// les courbes d'Intervals.icu, pour des records depuis toujours sans retélécharger des années de séances (D-57).
export const JOURS_RECORDS = 365;

export function codeCourbe(code, jour) {
  if (code === 'avant12mois') return `r.2000-01-01.${ajouterJours(jour, -JOURS_RECORDS)}`;
  if (code === '42j') return '42d';
  if (code === '90j') return '90d';
  if (code === 'annee') return `r.${jour.slice(0, 4)}-01-01.${jour}`;
  return 'all';
}

// Code de période de l'adresse vérifié (42 jours par défaut).
export function periodeValide(code) {
  return PERIODES_PERF.some((p) => p.code === code) ? code : '42j';
}

// Sports de l'écran Performances : type Intervals.icu des courbes, mesures proposées.
export const SPORTS_PERF = [
  { code: 'VELO', type: 'Ride', puissance: true, allure: false },
  { code: 'CAP', type: 'Run', puissance: true, allure: true },
  { code: 'NATATION', type: 'Swim', puissance: false, allure: true },
];

export const DUREES_RECORDS = [1, 5, 15, 30, 60, 300, 600, 1200, 3600, 7200];
export const DISTANCES_RECORDS = {
  CAP: [400, 1000, 5000, 10000, 21097],
  NATATION: [100, 200, 400, 1500],
};

const element = (tableau, i) => (Array.isArray(tableau) ? tableau[i] ?? null : null);

// Points d'une courbe de puissance (ou de FC) aux durées demandées : le point à cette durée exacte, sinon le premier
// point au-delà (la courbe peut sauter des durées). Durées absentes de la courbe ignorées.
export function pointsAuxDurees(courbe, durees) {
  const secs = courbe?.secs ?? [];
  const valeurs = courbe?.values ?? courbe?.watts ?? [];
  const resultat = [];
  for (const d of durees) {
    const i = secs.findIndex((s) => s >= d);
    if (i === -1 || secs[i] > d * 1.1 || !Number.isFinite(valeurs[i]) || valeurs[i] <= 0) continue;
    resultat.push({
      duree: d, valeur: valeurs[i], activite_id: element(courbe.activity_id, i),
      debut_i: element(courbe.start_index, i), fin_i: element(courbe.end_index, i),
    });
  }
  return resultat;
}

// Meilleurs temps d'une courbe d'allure aux distances demandées (à 1 % près). Un temps invraisemblable
// (moins de 50 s ou plus de 60 min au km) est écarté : il signalerait une donnée d'un autre format.
export function tempsAuxDistances(courbe, distances) {
  const ds = courbe?.distance ?? [];
  const valeurs = courbe?.values ?? [];
  const resultat = [];
  for (const cible of distances) {
    const i = ds.findIndex((m) => Math.abs(m - cible) <= cible * 0.01);
    if (i === -1) continue;
    const t = valeurs[i];
    if (!Number.isFinite(t) || t / cible < 0.05 || t / cible > 3.6) continue;
    resultat.push({
      distance: cible, temps_s: t, activite_id: element(courbe.activity_id, i),
      debut_i: element(courbe.start_index, i), fin_i: element(courbe.end_index, i),
    });
  }
  return resultat;
}

// Date (AAAA-MM-JJ) et titre de l'activité d'un record, lus dans la table "activities" renvoyée avec les courbes.
export function activiteDuRecord(activites, id) {
  const a = activites?.[id];
  if (!a) return { date: null, titre: null };
  return { date: (a.start_date_local ?? '').slice(0, 10) || null, titre: a.name || null };
}

// Premier jour d'une période (pour l'afficher) ; null pour "tout".
export function debutPeriode(code, jour) {
  if (code === '42j') return ajouterJours(jour, -41);
  if (code === '90j') return ajouterJours(jour, -89);
  if (code === 'annee') return `${jour.slice(0, 4)}-01-01`;
  return null;
}

// --- Courbe de la séance comparée à la courbe all time (F-105, D-37, D-61) ---

// Courbe de puissance d'une activité dans la réponse de activity-power-curves (secs commun, une courbe par
// activité : id, watts alignés sur secs). Renvoie [{ x: durée s, y: W }] (valeurs nulles retirées) ou [].
export function courbeDeLActivite(reponse, id) {
  const secs = reponse?.secs ?? [];
  const courbe = (reponse?.curves ?? []).find((c) => String(c.id) === String(id));
  if (!courbe) return [];
  return secs.map((s, i) => ({ x: s, y: courbe.watts?.[i] })).filter((p) => Number.isFinite(p.y) && p.y > 0);
}

// Courbe d'une période (DataCurve) : puissance [{ x: s, y: W }] ou allure [{ x: m, y: vitesse m/s }].
export function pointsCourbe(courbe, mesure) {
  if (!courbe) return [];
  const valeurs = courbe.values ?? [];
  if (mesure === 'allure') {
    return (courbe.distance ?? []).map((m, i) => ({ x: m, y: valeurs[i] > 0 ? m / valeurs[i] : null }))
      .filter((p) => Number.isFinite(p.y) && p.y > 0);
  }
  return (courbe.secs ?? []).map((s, i) => ({ x: s, y: valeurs[i] })).filter((p) => Number.isFinite(p.y) && p.y > 0);
}

// Valeur d'une courbe [{ x, y }] à une durée (exacte ou juste au-delà, à 10 % près) ou à une distance (à 1 % près) ; sinon null.
export function valeurCourbe(points, x, mesure) {
  const p = mesure === 'allure'
    ? points.find((q) => Math.abs(q.x - x) <= x * 0.01)
    : points.find((q) => q.x >= x);
  return p && (mesure === 'allure' || p.x <= x * 1.1) ? p.y : null;
}

// Meilleure de deux courbes, aux durées ou distances demandées (records depuis toujours, D-57).
// Un repère absent de b au milieu de sa courbe est écarté : a seule y ferait croire à un creux ou à un faux record.
export function meilleureCourbe(a, b, reperes, mesure) {
  const absent = (x) => valeurCourbe(b, x, mesure) === null && b.some((p) => p.x < x) && b.some((p) => p.x > x);
  return reperes.filter((x) => !absent(x)).map((x) => ({ x, y: Math.max(valeurCourbe(a, x, mesure) ?? 0, valeurCourbe(b, x, mesure) ?? 0) })).filter((p) => p.y > 0);
}

// Meilleurs efforts de la séance comparés au record all time (F-105, D-61).
// liste : [{ duree, moyenne }] (W) ou [{ distance, temps_s }] ; courbe all time de pointsCourbe. Ajoute record
// (W ou s, null si inconnu) et est_record. La séance compte dans le record, même si la courbe en cache date d'avant elle.
export function comparerEfforts(liste, courbe, mesure) {
  const allure = mesure === 'allure';
  const meilleur = allure ? Math.min : Math.max;
  return liste.map((e) => {
    const seance = Math.round(allure ? e.temps_s : e.moyenne);
    const y = valeurCourbe(courbe, allure ? e.distance : e.duree, mesure);
    if (y === null) return { ...e, record: null, est_record: false };
    const record = meilleur(Math.round(allure ? e.distance / y : y), seance);
    return { ...e, record, est_record: record === seance };
  });
}

// Records de deux périodes réunis : meilleure valeur par durée, meilleur temps par distance (F-130, D-57).
export function fusionnerRecords(a, b) {
  const cle = (r) => r.distance ?? r.duree;
  const mieux = (x, y) => (x.distance ? x.temps_s < y.temps_s : x.valeur > y.valeur);
  const parCle = new Map();
  for (const r of [...a, ...b]) if (!parCle.has(cle(r)) || mieux(r, parCle.get(cle(r)))) parCle.set(cle(r), r);
  return [...parCle.values()].sort((x, y) => cle(x) - cle(y));
}

// Échelle logarithmique de l'axe x (durées ou distances) : position en pixels entre gauche et droite.
export function echelleLog(min, max, gauche, droite) {
  const a = Math.log(Math.max(min, 1e-9));
  const b = Math.log(Math.max(max, min * 1.0001));
  return (x) => gauche + ((Math.log(Math.max(x, 1e-9)) - a) / (b - a)) * (droite - gauche);
}

// Repères de l'axe x : durées (1 s à 2 h) ou distances (100 m au semi) comprises dans l'étendue.
export function reperesCourbe(min, max, mesure) {
  const reperes = mesure === 'allure' ? [100, 400, 1000, 5000, 10000, 21097] : [1, 5, 15, 60, 300, 1200, 3600, 7200];
  return reperes.filter((r) => r >= min && r <= max);
}

// --- W/kg (F-105, F-110 ; correction de la recette LA : calcul sorti de ui/) ---
export function formaterWkg(watts, poids_kg) {
  if (!Number.isFinite(watts) || !(poids_kg > 0)) return null;
  return String(Math.round((watts / poids_kg) * 100) / 100).replace('.', ',');
}

// --- F-113 : FC maximale tenue selon la durée ---
export const DUREES_FC = [60, 300, 1200, 3600];

// --- F-115 : évolution de l'eFTP (wellness, sportInfo : type, eftp) ---
// Wellness[] -> [{ date, eftp }] pour un type de sport (Ride, Run), jours sans eFTP retirés, ordre chronologique.
export function serieEftp(wellness, type) {
  return (wellness ?? [])
    .map((w) => ({ date: w.id, eftp: (w.sportInfo ?? []).find((s) => s.type === type)?.eftp }))
    .filter((p) => p.date && Number.isFinite(p.eftp) && p.eftp > 0)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

// Résumé de l'eFTP (F-115) : valeur la plus récente, première valeur de la période et écart (W, arrondis).
export function resumeEftp(serie) {
  if (!serie.length) return null;
  const actuel = Math.round(serie[serie.length - 1].eftp);
  const debut = Math.round(serie[0].eftp);
  return { actuel, debut, ecart: actuel - debut, depuis: serie[0].date, max: Math.round(Math.max(...serie.map((p) => p.eftp))) };
}
