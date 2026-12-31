// Zones tirées de SV1 et SV2, répartition des intensités et progression (lot LS : F-173 à F-175, D-83). Fonctions pures.

import { ajouterJours, joursEntre, lundiDe } from './dates.js';
import { PARAMS, estimerSeuils, mediane } from './seuils.js';
import { allureDepuisVitesse } from './profil.js';

// --- F-173 : zones ---

// Bornes des 5 zones : Z1 et Z2 sous SV1 (zone basse), Z3 entre les seuils, Z4 et Z5 au-dessus de SV2 (zone haute).
// En FC, Z1 s'arrête à 90 % de SV1 et Z5 commence à mi-chemin entre SV2 et la FC max ; en intensité, parts de PARAMS.sous.
// Renvoie { fc: [4 bornes] | null, x: [4 bornes] | null }.
export function bornesCinqZones(e) {
  const { sv1, sv2, fcMax } = e;
  const [bas, haut] = PARAMS[e.sport].sous;
  const fc = sv1?.fc && sv2?.fc ? [
    Math.round(0.9 * sv1.fc), sv1.fc, sv2.fc,
    Math.round(fcMax?.fc > sv2.fc ? (sv2.fc + fcMax.fc) / 2 : 1.04 * sv2.fc),
  ] : null;
  const x = sv1?.x && sv2?.x ? [bas * sv1.x, sv1.x, sv2.x, haut * sv2.x] : null;
  return { fc, x };
}

export const ZONES_CINQ = [
  { numero: 1, nom: 'Récupération', groupe: 1 },
  { numero: 2, nom: 'Endurance', groupe: 1 },
  { numero: 3, nom: 'Tempo', groupe: 2 },
  { numero: 4, nom: 'Seuil haut', groupe: 3 },
  { numero: 5, nom: 'Intensité', groupe: 3 },
];
export const ZONES_TROIS = [
  { numero: 1, nom: 'Facile', detail: 'sous SV1' },
  { numero: 2, nom: 'Modérée', detail: 'entre SV1 et SV2' },
  { numero: 3, nom: 'Difficile', detail: 'au-dessus de SV2' },
];

// --- F-174 : temps par zone et répartition ---

// Secondes dans les 3 zones pour une séance. Natation : allure (la FC est peu fiable dans l'eau) ; ailleurs : FC, sinon
// puissance ou allure. null si rien ne permet de classer la séance.
export function tempsTroisZones(resume, e) {
  const compter = (histo, sv1, sv2, valeur) => {
    const secs = [0, 0, 0];
    for (const [k, s] of Object.entries(histo)) {
      const v = valeur(Number(k));
      secs[v <= sv1 ? 0 : v <= sv2 ? 1 : 2] += s;
    }
    return secs.some((s) => s) ? secs : null;
  };
  const pas = PARAMS[e.sport].tranche;
  const parFc = () => (e.sv1?.fc && e.sv2?.fc ? compter(resume.histo_fc ?? {}, e.sv1.fc, e.sv2.fc, (k) => k) : null);
  const parX = () => (e.sv1?.x && e.sv2?.x ? compter(resume.histo_x ?? {}, e.sv1.x, e.sv2.x, (k) => (k + 0.5) * pas) : null);
  return e.sport === 'NATATION' ? parX() ?? parFc() : parFc() ?? parX();
}

// Forme de la répartition et indice de polarisation (Treff 2019, PMC6582670) : log10(Z1 / Z2 x Z3 x 100), polarisé
// au-dessus de 2. Z2 vide : 1 % ; Z3 vide : 0 ; sans objet si Z3 dépasse Z1.
export function repartition(secs) {
  const total = secs.reduce((a, b) => a + b, 0);
  if (!total) return null;
  const [z1, z2, z3] = secs.map((s) => s / total);
  const indice = z3 > z1 ? null : z3 === 0 ? 0 : Math.log10((z1 / Math.max(z2, 0.01)) * z3 * 100);
  let forme = 'melange';
  if (z1 >= 0.95) forme = 'facile';
  else if (indice !== null && indice > 2 && z3 > z2) forme = 'polarise';
  else if (z1 > z2 && z2 >= z3) forme = 'pyramidal';
  else if (z2 >= z1) forme = 'seuil';
  const p1 = Math.round(z1 * 100);
  const p3 = Math.round(z3 * 100);
  return { secs, total, pct: [p1, Math.max(0, 100 - p1 - p3), p3], indice: indice === null ? null : Math.round(indice * 100) / 100, forme };
}

// Répartition par semaine, de la plus ancienne à la semaine en cours. estimations : { sport: estimation }.
// Seules les séances de ces sports comptent ; nonClassees : séances sans FC ni intensité utilisable.
export function repartitionSemaines(seances, estimations, jour, nb = 12) {
  const lundi = lundiDe(jour);
  const semaines = Array.from({ length: nb }, (_, k) => ({ lundi: ajouterJours(lundi, -7 * (nb - 1 - k)), secs: [0, 0, 0], nb: 0 }));
  let nonClassees = 0;
  for (const s of seances) {
    const e = estimations[s.sport];
    if (!e || s.date > jour) continue;
    const semaine = semaines.find((w) => w.lundi === lundiDe(s.date));
    if (!semaine) continue;
    const secs = s.resume ? tempsTroisZones(s.resume, e) : null;
    if (!secs) { nonClassees += 1; continue; }
    secs.forEach((v, i) => { semaine.secs[i] += v; });
    semaine.nb += 1;
  }
  return { semaines: semaines.map((w) => ({ ...w, repartition: repartition(w.secs) })), nonClassees };
}

// Total des dernières semaines d'une liste (4 par défaut) : l'indice d'une seule semaine varie trop pour conclure.
export function repartitionRecente(semaines, nb = 4) {
  return repartition(semaines.slice(-nb).reduce((t, w) => t.map((v, i) => v + w.secs[i]), [0, 0, 0]));
}

// --- F-175 : progression ---

// Estimations refaites à intervalle régulier depuis la première séance lue (D-85), chacune avec ses 90 jours de séances :
// tous les 30 jours, ou plus espacées pour garder 40 points au plus. Une estimation qui ne repose que sur les repères
// généraux n'apparaît pas : elle ne dirait rien de la progression.
export function evolutionSeuils(seances, sport, jour, fcMaxReglage = null, nbMax = 40) {
  const dates = seances.filter((s) => s.sport === sport && s.resume && s.date <= jour).map((s) => s.date).sort();
  if (!dates.length) return [];
  const mois = Math.floor(Math.max(0, joursEntre(dates[0], jour) - 60) / 30); // 60 jours de séances avant le premier point
  const pas = 30 * Math.max(1, Math.ceil((mois + 1) / nbMax));
  const nb = Math.floor((mois * 30) / pas) + 1;
  return Array.from({ length: nb }, (_, k) => ajouterJours(jour, -pas * (nb - 1 - k)))
    .map((date) => ({ date, e: estimerSeuils(seances, sport, date, fcMaxReglage) }))
    .filter(({ e }) => e.sv2?.indices.some((i) => i.code !== 'repere'))
    .map(({ date, e }) => ({ date, sv1: e.sv1, sv2: e.sv2 }));
}

// Points à tracer pour une unité : "x" (allure ou puissance) ou "fc". Seules les dates qui ont les deux seuils comptent.
export function pointsEvolution(evolution, unite) {
  const marge = unite === 'x' ? 'marge_x' : 'marge_fc';
  return evolution.filter((p) => p.sv1?.[unite] && p.sv2?.[unite])
    .map((p) => ({ jour: p.date, sv1: p.sv1[unite], sv2: p.sv2[unite], marge1: p.sv1[marge], marge2: p.sv2[marge] }));
}

// SV2 a-t-il vraiment bougé entre le premier et le dernier point ? Faux tant que les deux marges se recouvrent.
export function changementNet(points) {
  if (points.length < 2) return false;
  const [a, b] = [points[0], points[points.length - 1]];
  return Math.abs(b.sv2 - a.sv2) > a.marge2 + b.marge2;
}

// Intensité tenue à une même FC, par mois : chaque palier est ramené à la FC de référence avec la pente de la relation,
// puis on prend la médiane du mois (4 paliers au moins). Seuls les paliers à 15 bpm près de la référence comptent.
export function intensiteAFcEgale(seances, sport, relation, fcReference) {
  if (!relation || !fcReference) return [];
  const mois = new Map();
  for (const s of seances) {
    if (s.sport !== sport) continue;
    for (const [x, fc] of s.resume?.paliers ?? []) {
      if (Math.abs(fc - fcReference) > 15) continue;
      const cle = s.date.slice(0, 7);
      if (!mois.has(cle)) mois.set(cle, []);
      mois.get(cle).push(x + (fcReference - fc) / relation.b);
    }
  }
  return [...mois.entries()].filter(([, v]) => v.length >= 4).sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([m, v]) => ({ mois: m, x: mediane(v), nb: v.length }));
}

// --- Mise en forme (E-21) ---

// Intensité affichable : "245 W", "4:23 /km" ou "1:32 /100 m".
export function formaterIntensiteSport(x, sport) {
  if (!(x > 0)) return null;
  return sport === 'VELO' ? `${Math.round(x)} W` : allureDepuisVitesse(x, sport);
}

// Plage probable d'une intensité, de la plus facile à la plus dure : "230 à 254 W", "4:36 à 4:15 /km".
export function plageIntensite(x, marge, sport) {
  const [bas, haut] = [formaterIntensiteSport(x - marge, sport), formaterIntensiteSport(x + marge, sport)];
  return bas && haut ? `${bas.split(' ')[0]} à ${haut}` : null;
}

// Lignes des 5 zones, prêtes à afficher : [{ numero, nom, groupe, fc, intensite }].
export function lignesZones(e) {
  const b = bornesCinqZones(e);
  const ligne = (bornes, i, format, suivant) => {
    if (!bornes) return null;
    if (i === 0) return `jusqu'à ${format(bornes[0])}`;
    if (i === 4) return `plus de ${format(bornes[3])}`;
    return `${suivant(bornes[i - 1])} à ${format(bornes[i])}`;
  };
  const fc = (v) => `${v} bpm`;
  const x = (v) => formaterIntensiteSport(v, e.sport);
  const allure = e.grandeur === 'allure';
  return ZONES_CINQ.map((z, i) => {
    let intensite = ligne(b.x, i, x, (v) => x(v).split(' ')[0]);
    if (allure && intensite) intensite = intensite.replace("jusqu'à", 'plus lent que').replace('plus de', 'plus vite que');
    return { ...z, fc: ligne(b.fc, i, fc, (v) => v + 1), intensite };
  });
}
