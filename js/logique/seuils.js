// Estimation empirique des seuils SV1 et SV2 (lot LS : F-170 à F-172, D-83). Fonctions pures.
// Ce sont des estimations INDIRECTES : la fréquence cardiaque (FC) et les performances ne mesurent pas la ventilation.
// Chaque résultat porte donc une marge et une confiance, et la liste des indices qui l'ont produit.
// "x" désigne l'intensité : puissance (W) à vélo, vitesse (m/s) en course et en natation.

import { ajouterJours } from './dates.js';

export const VERSION_SEUILS = 1; // un changement du résumé fait relire toutes les séances
export const JOURS_FENETRE = 90; // séances prises en compte pour une estimation

// Repères par sport. ratioSv1 : SV1 / SV2 en intensité, moyenne et écart type entre personnes.
//   Course : 82 % de la vitesse critique (méta-analyse de 26 études, 527 coureurs, uhra.herts.ac.uk/handle/2299/28184).
//   Vélo : 195 / 282 W et 253 / 370 W aux deux seuils ventilatoires (PMC6172780, PMC5143771), soit 0,69.
//   Natation : 0,96 chez des nageurs d'élite (Pla 2024, Physiologia 4(3):18) ; abaissé et élargi pour un amateur.
// fatigue : exposant de baisse de l'intensité avec la durée (loi de Riegel).
export const PARAMS = {
  CAP: { grandeur: 'allure', flux: 'velocity_smooth', min: 1.8, max: 7.5, cv: 0.06, cvLong: 0.07, etendue: 0.12, ratioSv1: 0.82, ecartRatio: 0.05, fatigue: 0.06, reserve: [30, 500], tranche: 0.05, sous: [0.9, 1.06] },
  VELO: { grandeur: 'puissance', flux: 'watts', min: 50, max: 2000, cv: 0.1, cvLong: 0.12, etendue: 0.2, ratioSv1: 0.7, ecartRatio: 0.07, fatigue: 0.07, reserve: [3000, 45000], tranche: 5, sous: [0.8, 1.1] },
  NATATION: { grandeur: 'allure', flux: 'velocity_smooth', min: 0.4, max: 2.3, cv: 0.06, cvLong: 0.07, etendue: 0.12, ratioSv1: 0.93, ecartRatio: 0.04, fatigue: 0.06, reserve: [4, 80], tranche: 0.02, sous: [0.94, 1.04] },
};

// FC aux seuils en part de la FC max : une étude de coureurs donne 82 +/- 4 % et 93 +/- 3 % (Mielke 2011, cité dans
// PMC7241631) ; arrondi vers le bas par prudence et élargi. Sert de garde-fou, jamais de preuve.
const FC_SV1 = 0.8;
const FC_SV2 = 0.91;

const DUREES_EFFORT = [180, 300, 480, 720, 1200, 1800, 2400, 3600, 4500, 5400];
const PAUSE_S = 15;
const PAUSE_MAX_S = 600; // une longue pause ne compte que 10 min dans la grille
const DERIVE_LIMITE = 5; // %, repère d'usage des entraîneurs, sans validation solide contre une mesure de SV1

const valide = (v) => v !== null && v !== undefined && Number.isFinite(v);
const moyenne = (t) => (t.length ? t.reduce((s, v) => s + v, 0) / t.length : null);
export function mediane(t) {
  if (!t.length) return null;
  const a = [...t].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
const ecartType = (t) => { const m = moyenne(t); return Math.sqrt(moyenne(t.map((v) => (v - m) ** 2))); };
const arrondi = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

// --- F-170 : nettoyage et résumé d'une séance ---

// Séries ramenées à un point par seconde ; pause (plus de 15 s sans point) = trous (null).
function grille(temps, serie, n) {
  if (!serie) return null;
  if (!temps) return serie.slice();
  const sortie = [];
  for (let i = 0; i < n; i += 1) {
    const dt = i ? temps[i] - temps[i - 1] : 1;
    if (i && !(dt > 0)) continue;
    const vides = Math.min(Math.round(dt) - 1, PAUSE_MAX_S);
    for (let k = 0; k < vides; k += 1) sortie.push(dt > PAUSE_S ? null : serie[i - 1]);
    sortie.push(serie[i]);
  }
  return sortie;
}

// FC nettoyée : hors 40 à 225 bpm, à plus de 10 bpm de ses voisines, ou figée plus de 3 min = trou.
export function nettoyerFc(fc) {
  const s = fc.map((v) => (valide(v) && v >= 40 && v <= 225 ? v : null));
  const net = s.map((v, i) => {
    if (v === null) return null;
    const voisins = s.slice(Math.max(0, i - 3), i + 4).filter((w) => w !== null);
    return Math.abs(v - mediane(voisins)) > 10 ? null : v;
  });
  for (let i = 0; i < net.length;) {
    let j = i;
    while (j < net.length && net[j] === net[i]) j += 1;
    if (net[i] !== null && j - i > 180) net.fill(null, i, j);
    i = j;
  }
  return net;
}

// Un capteur au poignet peut suivre la cadence des pas au lieu du coeur : FC égale à la cadence (ou à son double) à
// 2 près pendant plus de 70 % de la séance.
export function fcSuitCadence(fc, cadence) {
  if (!cadence) return false;
  let egaux = 0;
  let total = 0;
  for (let i = 0; i < fc.length; i += 1) {
    if (!valide(fc[i]) || !(cadence[i] > 40)) continue;
    total += 1;
    if (Math.abs(fc[i] - cadence[i]) <= 2 || Math.abs(fc[i] - 2 * cadence[i]) <= 2) egaux += 1;
  }
  return total > 600 && egaux / total > 0.7;
}

// Sommes cumulées, pour une moyenne de fenêtre immédiate : moy(i, j) sur [i, j[, part(i, j) de points valides.
function cumuls(serie) {
  const n = serie.length;
  const somme = new Float64Array(n + 1);
  const nb = new Int32Array(n + 1);
  for (let i = 0; i < n; i += 1) {
    const ok = valide(serie[i]);
    somme[i + 1] = somme[i] + (ok ? serie[i] : 0);
    nb[i + 1] = nb[i] + (ok ? 1 : 0);
  }
  return {
    moy: (i, j) => (nb[j] > nb[i] ? (somme[j] - somme[i]) / (nb[j] - nb[i]) : null),
    avecTrousNuls: (i, j) => (somme[j] - somme[i]) / (j - i),
    part: (i, j) => (nb[j] - nb[i]) / (j - i),
  };
}

const variation = (cx, i, j, pas) => {
  const blocs = [];
  for (let k = i; k + pas <= j; k += pas) blocs.push(cx.moy(k, k + pas) ?? 0);
  const m = moyenne(blocs);
  return m > 0 ? ecartType(blocs) / m : Infinity;
};

// Pente nette (m/m) d'une fenêtre de course ; 0 si l'altitude manque.
function pente(alt, x, i, j) {
  if (!alt) return 0;
  const a = mediane(alt.slice(i, i + 10).filter(valide));
  const b = mediane(alt.slice(Math.max(i, j - 10), j).filter(valide));
  const d = (x.moy(i, j) ?? 0) * (j - i);
  return a === null || b === null || !(d > 0) ? 0 : (b - a) / d;
}

// Paliers : 3 min d'intensité stable, FC lue sur la dernière minute (le temps que le coeur s'adapte). [[x, fc, minute]]
function paliers(cx, cf, alt, n, p) {
  const liste = [];
  for (let i = 300; i + 180 <= n && i < 75 * 60;) {
    const j = i + 180;
    const x = cx.moy(i, j);
    const ok = x >= p.min && cx.part(i, j) > 0.95 && cf.part(j - 120, j) > 0.9
      && variation(cx, i, j, 30) <= p.cv
      && Math.abs(cf.moy(j - 60, j) - cf.moy(j - 120, j - 60)) <= 4
      && Math.abs(pente(alt, cx, i, j)) <= 0.015;
    if (ok) { liste.push([arrondi(x), Math.round(cf.moy(j - 60, j)), Math.round(i / 60)]); i = j; } else i += 30;
  }
  return liste;
}

// Dérive cardiaque : sur au moins 40 min régulières après 10 min d'échauffement, baisse en % du rapport
// intensité / FC entre la première et la seconde moitié. fc : FC de la première moitié, avant la dérive.
function deriveCardiaque(cx, cf, n, p) {
  const i = 600;
  const j = Math.min(n - 120, i + 5400);
  if (j - i < 2400 || cx.part(i, j) < 0.95 || cf.part(i, j) < 0.9) return null;
  if (cx.moy(i, j) < p.min || variation(cx, i, j, 300) > p.cvLong) return null;
  const m = (i + j) >> 1;
  const pct = ((cx.moy(i, m) / cf.moy(i, m)) / (cx.moy(m, j) / cf.moy(m, j)) - 1) * 100;
  return { minutes: Math.round((j - i) / 60), pct: arrondi(pct, 1), x: arrondi(cx.moy(i, j)), fc: Math.round(cf.moy(i, m)) };
}

// Meilleure intensité moyenne tenue sur chaque durée, avec la FC des deux derniers tiers ; une descente nette de plus de
// 1 % est écartée en course. Les arrêts comptent (un repos n'aide pas la moyenne).
function meilleursEfforts(cx, cf, alt, n, p) {
  const efforts = {};
  for (const d of DUREES_EFFORT) {
    let meilleur = null;
    for (let i = 0; i + d <= n; i += 5) {
      const x = cx.avecTrousNuls(i, i + d);
      if (x < p.min || (meilleur && x <= meilleur.x) || pente(alt, cx, i, i + d) < -0.01) continue;
      meilleur = { x, i };
    }
    if (!meilleur) continue;
    const debut = meilleur.i + Math.round(d / 3);
    const fin = meilleur.i + d;
    const fc = cf && cf.part(debut, fin) > 0.8 ? Math.round(cf.moy(debut, fin)) : null;
    efforts[d] = { x: arrondi(meilleur.x), fc };
  }
  return efforts;
}

// Résumé léger d'une séance, seul gardé sur l'appareil. flux : { time, heartrate, watts, velocity_smooth, altitude, cadence }.
export function resumeSeuils(flux, sport) {
  const p = PARAMS[sport];
  const brutX = flux?.[p?.flux];
  const n0 = Math.max(brutX?.length ?? 0, flux?.heartrate?.length ?? 0);
  if (!p || !n0) return null;
  const temps = flux.time?.length >= n0 ? flux.time : null;
  const g = (s) => grille(temps, s && s.length >= n0 ? s : null, n0);
  const x = g(brutX)?.map((v) => (valide(v) && v >= 0 && v <= p.max ? v : null)) ?? null;
  let fc = g(flux.heartrate);
  if (fc) fc = nettoyerFc(fc);
  const suitCadence = Boolean(fc && sport === 'CAP' && fcSuitCadence(fc, g(flux.cadence)));
  if (suitCadence || (fc && !fc.some((v) => v !== null))) fc = null;
  const n = (x ?? fc)?.length ?? 0;
  const cx = x && x.some((v) => v > 0) ? cumuls(x) : null;
  const cf = fc ? cumuls(fc) : null;
  const alt = sport === 'CAP' ? g(flux.altitude) : null;

  let fcHaute = null;
  const histoFc = {};
  if (cf) {
    for (let i = 0; i + 30 <= n; i += 1) if (cf.part(i, i + 30) > 0.9) fcHaute = Math.max(fcHaute ?? 0, Math.round(cf.moy(i, i + 30)));
    for (const v of fc) if (v !== null) histoFc[Math.round(v)] = (histoFc[Math.round(v)] ?? 0) + 1;
  }
  // Intensité lissée sur 30 s ; à vélo la roue libre compte (0 W), ailleurs l'arrêt ne compte pas.
  const histoX = {};
  if (cx) {
    for (let i = 0; i < n; i += 1) {
      if (x[i] === null) continue;
      const v = cx.moy(Math.max(0, i - 29), i + 1);
      if (sport !== 'VELO' && v < p.min * 0.7) continue;
      const k = Math.floor(v / p.tranche + 1e-9);
      histoX[k] = (histoX[k] ?? 0) + 1;
    }
  }
  return {
    fc_haute: fcHaute, suit_cadence: suitCadence,
    paliers: cx && cf ? paliers(cx, cf, alt, n, p) : [],
    derive: cx && cf ? deriveCardiaque(cx, cf, n, p) : null,
    efforts: cx ? meilleursEfforts(cx, cf, alt, n, p) : {},
    histo_fc: histoFc, histo_x: histoX,
  };
}

// --- F-171 : relation entre FC et intensité ---

// Droite FC = a + b x, robuste aux points isolés (médiane des pentes, Theil-Sen). null si les points sont trop peu
// nombreux, trop groupés ou trop dispersés pour être fiables. points : [[x, fc]].
export function relationFc(points, p) {
  if (points.length < 8) return null;
  const xs = points.map((q) => q[0]).sort((a, b) => a - b);
  const bas = xs[Math.floor(xs.length * 0.1)];
  const haut = xs[Math.floor(xs.length * 0.9)];
  if ((haut - bas) / mediane(xs) < p.etendue) return null;
  const pas = Math.max(1, Math.ceil(points.length / 300));
  const pts = points.filter((_, i) => i % pas === 0);
  const pentes = [];
  for (let i = 0; i < pts.length; i += 1) {
    for (let j = i + 1; j < pts.length; j += 1) {
      const dx = pts[j][0] - pts[i][0];
      if (Math.abs(dx) > (haut - bas) * 0.15) pentes.push((pts[j][1] - pts[i][1]) / dx);
    }
  }
  const b = mediane(pentes);
  if (!(b > 0)) return null;
  const a = mediane(pts.map(([x, f]) => f - b * x));
  const residu = 1.48 * mediane(pts.map(([x, f]) => Math.abs(f - a - b * x)));
  if (residu > 8 || b * (haut - bas) < 1.2 * residu) return null;
  return { a, b, residu: Math.max(1.5, residu), bas, haut, nb: points.length };
}

// Erreur (bpm) de la droite en x : dispersion, plus une part qui grandit hors des intensités observées.
const erreurRelation = (r, x) => {
  const dehors = Math.max(0, r.bas - x, x - r.haut);
  return Math.hypot(Math.max(2, 0.6 * r.residu), 0.35 * r.b * dehors);
};

// --- F-172 : indices et estimation ---

// Intensité critique : droite entre distance (ou travail) et durée des efforts de 3 à 20 min. { cv, reserve } ou null.
export function intensiteCritique(efforts, p) {
  const pts = efforts.filter((e) => e.duree >= 180 && e.duree <= 1200).map((e) => [e.duree, e.x * e.duree]);
  if (pts.length < 3 || Math.max(...pts.map((q) => q[0])) / Math.min(...pts.map((q) => q[0])) < 2.5) return null;
  const mt = moyenne(pts.map((q) => q[0]));
  const mw = moyenne(pts.map((q) => q[1]));
  const cv = pts.reduce((s, [t, w]) => s + (t - mt) * (w - mw), 0) / pts.reduce((s, [t]) => s + (t - mt) ** 2, 0);
  const reserve = mw - cv * mt;
  if (!(cv > 0) || reserve < p.reserve[0] || reserve > p.reserve[1]) return null;
  return { cv, reserve };
}

// Meilleur effort par durée sur la fenêtre : { maximaux, tous }. Maximal = FC moyenne d'au moins 93 % de la FC max (90 %
// jusqu'à 5 min, le coeur n'a pas le temps de monter). FC plus basse = effort peut-être retenu : écarté, car un tempo pris
// pour un effort à fond donnerait un SV2 trop bas. De même si la séance a continué à la même intensité (moins de 1,5 % de
// baisse sur la durée suivante) ou au-delà d'une heure. Sans FC on ne peut pas le savoir : gardé (verifie = false) faute de mieux.
function effortsFenetre(seances, fcMax) {
  const maximaux = [];
  const tous = [];
  for (const [k, d] of DUREES_EFFORT.entries()) {
    let maxi = null;
    let tout = null;
    for (const s of seances) {
      const e = s.resume.efforts?.[d];
      if (!e) continue;
      if (!tout || e.x > tout.x) tout = { duree: d, x: e.x, fc: e.fc, date: s.date };
      const suite = s.resume.efforts[DUREES_EFFORT[k + 1]];
      if (d > 3600 || (suite && suite.x > 0.985 * e.x)) continue;
      const verifie = Boolean(e.fc && fcMax);
      if (verifie && e.fc < (d <= 300 ? 0.9 : 0.93) * fcMax) continue;
      if (!maxi || (verifie && !maxi.verifie) || (verifie === maxi.verifie && e.x > maxi.x)) maxi = { duree: d, x: e.x, fc: e.fc, date: s.date, verifie };
    }
    if (maxi) maximaux.push(maxi);
    if (tout) tous.push(tout);
  }
  return { maximaux, tous };
}

// SV1 d'après la dérive : FC qui sépare le mieux les sorties stables (5 % au plus) des sorties qui dérivent.
export function limiteDerive(derives) {
  const stables = derives.filter((d) => d.pct <= DERIVE_LIMITE).map((d) => d.fc);
  const fortes = derives.filter((d) => d.pct > DERIVE_LIMITE).map((d) => d.fc);
  if (stables.length && fortes.length && derives.length >= 3) {
    const fcs = [...new Set(derives.map((d) => d.fc))].sort((a, b) => a - b);
    let choix = null;
    for (let i = 0; i + 1 < fcs.length; i += 1) {
      const t = (fcs[i] + fcs[i + 1]) / 2;
      const erreurs = stables.filter((f) => f > t).length + fortes.filter((f) => f < t).length;
      if (!choix || erreurs < choix.erreurs) choix = { fc: t, erreurs };
    }
    // Trop de contradictions (chaleur, fatigue, capteur) : l'indice n'est pas retenu.
    if (choix && choix.erreurs / derives.length <= 0.25) return { type: 'croisement', fc: choix.fc, ecart: 7 + (12 * choix.erreurs) / derives.length, stables: stables.length, fortes: fortes.length };
    return null;
  }
  if (stables.length >= 2 && !fortes.length) return { type: 'minimum', fc: Math.max(...stables), stables: stables.length, fortes: 0 };
  return null;
}

// Moyenne pondérée par la précision. La marge ne descend pas sous 80 % du meilleur indice (ils ne sont pas
// indépendants) et grandit quand ils se contredisent. indices : [{ v, s }].
export function combiner(indices) {
  if (!indices.length) return null;
  const poids = indices.map((i) => 1 / i.s ** 2);
  const total = poids.reduce((a, b) => a + b, 0);
  const v = indices.reduce((t, i, k) => t + i.v * poids[k], 0) / total;
  const desaccord = Math.sqrt(indices.reduce((t, i, k) => t + poids[k] * (i.v - v) ** 2, 0) / total);
  return { v, s: Math.max(1 / Math.sqrt(total), 0.8 * Math.min(...indices.map((i) => i.s)), desaccord) };
}

// Réunit des indices donnés en FC ou en intensité ; la relation permet de passer de l'un à l'autre.
function reunir(indices, relation) {
  if (relation) {
    const enX = indices.map((i) => {
      if (i.x) return { v: i.x, s: i.s };
      const v = (i.fc - relation.a) / relation.b;
      return { v, s: Math.hypot(i.s, erreurRelation(relation, v)) / relation.b };
    });
    const r = combiner(enX);
    return r && { x: r.v, sx: r.s, fc: relation.a + relation.b * r.v, sfc: Math.hypot(relation.b * r.s, erreurRelation(relation, r.v)) };
  }
  const x = combiner(indices.filter((i) => i.x).map((i) => ({ v: i.x, s: i.s })));
  const fc = combiner(indices.filter((i) => i.fc).map((i) => ({ v: i.fc, s: i.s })));
  return x || fc ? { x: x?.v ?? null, sx: x?.s ?? null, fc: fc?.v ?? null, sfc: fc?.s ?? null } : null;
}

// FC max : réglage du profil, sauf si une séance l'a dépassée ; sinon la plus haute observée (sans doute sous-estimée).
export function fcMaxRetenue(seances, reglage) {
  // Deuxième plus haute valeur quand c'est possible : une seule séance peut venir d'une erreur de capteur.
  const hautes = seances.map((s) => s.resume.fc_haute).filter(Boolean).sort((a, b) => b - a);
  const vue = hautes[1] ?? hautes[0] ?? null;
  if (reglage > 0 && !(vue > reglage)) return { fc: reglage, source: 'profil' };
  return vue ? { fc: vue, source: 'observee' } : null;
}

const MARGE = 1.3; // environ 8 chances sur 10 si les écarts types sont justes ; ordre de grandeur, pas une garantie

function mettreEnForme(r, p, indices, confiance) {
  const mx = r.x ? MARGE * Math.max(r.sx, 0.03 * r.x) : null;
  return {
    x: r.x ? arrondi(r.x) : null, marge_x: mx ? arrondi(mx) : null,
    fc: r.fc ? Math.round(r.fc) : null, marge_fc: r.fc ? Math.round(MARGE * Math.max(r.sfc, 3)) : null,
    confiance, indices,
  };
}

// Estimation d'un sport au jour donné. seances : [{ date, sport, resume }] (tous sports et dates acceptés) ;
// fcMaxReglage : FC max du profil. Renvoie { sport, grandeur, nb, fcMax, relation, derives, points, sv1, sv2 } ;
// sv1 et sv2 à null si rien ne permet de les estimer.
export function estimerSeuils(seances, sport, jour, fcMaxReglage = null) {
  const p = PARAMS[sport];
  // 12 mois avant ce jour au plus : la FC max baisse avec l'âge, et l'estimation du jour ne dépend pas de l'historique lu.
  const passees = seances.filter((s) => s.sport === sport && s.resume && s.date <= jour && s.date > ajouterJours(jour, -365));
  const fenetre = passees.filter((s) => s.date > ajouterJours(jour, -JOURS_FENETRE));
  const fcMax = fcMaxRetenue(passees, fcMaxReglage);
  const points = fenetre.flatMap((s) => s.resume.paliers ?? []);
  const relation = relationFc(points, p);
  const derives = fenetre.filter((s) => s.resume.derive).map((s) => ({ date: s.date, ...s.resume.derive }));
  const base = { sport, grandeur: p.grandeur, nb: fenetre.length, fcMax, relation, derives, points, sv1: null, sv2: null };
  if (!fenetre.length) return base;
  const { maximaux, tous } = effortsFenetre(fenetre, fcMax?.fc);

  // SV2 (FC max seulement observée : tous les contrôles sont moins sûrs, marges élargies)
  const prudence = fcMax?.source === 'observee' ? 1.4 : 1;
  const i2 = [];
  const critique = intensiteCritique(maximaux, p);
  if (critique) {
    const verifie = maximaux.filter((e) => e.duree <= 1200).every((e) => e.verifie);
    i2.push({ code: 'critique', x: critique.cv, s: critique.cv * (verifie ? 0.05 : 0.09) * prudence, verifie });
  }
  const longs = maximaux.filter((e) => e.duree >= 1200).map((e) => ({ ...e, sv2: e.x * (e.duree / 2400) ** p.fatigue })).sort((a, b) => b.sv2 - a.sv2);
  if (longs.length) {
    const e = longs[0];
    i2.push({ code: 'performance', x: e.sv2, s: e.sv2 * (e.verifie ? 0.06 : 0.1) * prudence, verifie: e.verifie, duree: e.duree, effort: e.x, date: e.date });
    if (e.verifie) i2.push({ code: 'fc_effort', fc: e.fc, s: 5, duree: e.duree, date: e.date, verifie: true });
  }
  if (fcMax) i2.push({ code: 'repere', fc: FC_SV2 * fcMax.fc, s: 0.04 * fcMax.fc * prudence });
  const r2 = reunir(i2, relation);
  if (!r2) return base;
  // Une intensité déjà tenue 30 min ou plus est un minimum pour SV2, même sans effort maximal.
  const tenue = tous.filter((e) => e.duree >= 1800).map((e) => e.x * (e.duree / 2400) ** p.fatigue).sort((a, b) => b - a)[0];
  if (r2.x && tenue > r2.x) {
    r2.sx = Math.max(r2.sx, (tenue - r2.x) / 2);
    r2.x = tenue;
    if (relation) r2.fc = Math.min(relation.a + relation.b * tenue, 0.97 * (fcMax?.fc ?? 230));
  }
  const preuves2 = i2.filter((i) => i.verifie);
  const confiance2 = preuves2.some((i) => i.code === 'critique') && preuves2.some((i) => i.code === 'performance') && r2.sx / r2.x <= 0.06 ? 'bonne'
    : preuves2.length ? 'moyenne' : 'faible';

  // SV1
  const i1 = [];
  if (r2.x) i1.push({ code: 'ratio', x: p.ratioSv1 * r2.x, s: Math.hypot(p.ecartRatio * r2.x, p.ratioSv1 * r2.sx), part: p.ratioSv1 });
  const derive = limiteDerive(derives);
  if (derive?.type === 'croisement') i1.push({ code: 'derive', fc: derive.fc, s: derive.ecart, ...derive });
  if (fcMax) i1.push({ code: 'repere', fc: FC_SV1 * fcMax.fc, s: 0.055 * fcMax.fc * prudence });
  // Longues sorties toutes stables : SV1 est sans doute au moins à cette FC. Indice faible (la limite de 5 % n'est qu'un
  // repère d'usage) : il tire l'estimation vers le haut sans la fixer, pour ne pas rendre l'endurance trop dure.
  if (derive?.type === 'minimum') {
    const seul = reunir(i1, relation);
    const utile = Boolean(seul?.fc && derive.fc > seul.fc);
    i1.push({ code: 'derive_minimum', fc: derive.fc, s: 18, stables: derive.stables, utile });
  }
  const r1 = reunir(i1.filter((i) => i.utile !== false), relation);
  // SV1 reste sous SV2.
  if (r1?.x && r2.x) r1.x = Math.min(r1.x, 0.97 * r2.x);
  if (r1?.fc && r2.fc) r1.fc = Math.min(r1.fc, r2.fc - 4);
  const croise = i1.some((i) => i.code === 'derive');
  const confiance1 = croise && confiance2 === 'bonne' ? 'bonne' : croise || confiance2 !== 'faible' ? 'moyenne' : 'faible';
  return {
    ...base,
    sv1: r1 ? mettreEnForme(r1, p, i1, confiance1) : null,
    sv2: mettreEnForme(r2, p, i2, confiance2),
  };
}

// Tests de terrain à proposer quand il manque un indice (F-172). Renvoie des codes, du plus utile au moins utile.
export function testsUtiles(e) {
  const a = (seuil, code) => Boolean(e[seuil]?.indices.some((i) => i.code === code && (i.verifie ?? true)));
  const tests = [];
  if (e.sport === 'NATATION') tests.push('css'); // la FC dans l'eau ne prouve pas un effort maximal : test à refaire
  else {
    if (!a('sv2', 'performance')) tests.push('contre_la_montre');
    if (!a('sv2', 'critique')) tests.push('trois_douze');
    if (!a('sv1', 'derive')) tests.push('derive');
  }
  return tests;
}
