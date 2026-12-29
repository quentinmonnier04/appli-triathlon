// Athlète inventé dont les seuils sont connus : sert à vérifier que l'estimation les retrouve (F-172, 0.3 : aucune vraie
// donnée). FC = repos + pente x intensité, avec inertie de 35 s, bruit, et dérive lente au-dessus de SV1.
import { ajouterJours } from '../../js/logique/dates.js';

// Hasard reproductible.
export function hasard(graine) {
  let s = graine;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 - 0.5; };
}

export const PROFILS = {
  CAP: { sv1: 3.1, sv2: 3.8, a: 40, b: 34, reserve: 180, fcMax: 188, flux: 'velocity_smooth' },
  VELO: { sv1: 170, sv2: 245, a: 78, b: 0.36, reserve: 16000, fcMax: 184, flux: 'watts' },
  NATATION: { sv1: 1.02, sv2: 1.1, a: 40, b: 105, reserve: 18, fcMax: 175, flux: 'velocity_smooth' },
};

// etapes : [[secondes, intensité]]. chaleur : dérive supplémentaire (bpm par heure).
export function flux(p, etapes, rnd, { fc = true, chaleur = 0 } = {}) {
  const time = [];
  const x = [];
  const hr = [];
  const distance = [];
  let f = 95;
  let derive = 0;
  let d = 0;
  for (const [duree, cible] of etapes) {
    for (let i = 0; i < duree; i += 1) {
      const v = Math.max(0, cible * (1 + 0.05 * rnd()));
      const exces = Math.max(0, cible - p.sv1) / (p.sv2 - p.sv1);
      derive += (2.5 + 14 * exces + chaleur) / 3600;
      f += (Math.min(p.fcMax, p.a + p.b * cible + derive) - f) / 35;
      d += v;
      time.push(time.length);
      x.push(v);
      hr.push(Math.round(f + 2 * rnd()));
      distance.push(d);
    }
  }
  return { time, [p.flux]: x, distance, ...(fc ? { heartrate: hr } : {}) };
}

// Durée tenable à fond : intensité critique + réserve / durée ; critique placée à SV2.
export const maximal = (p, duree) => p.sv2 + p.reserve / duree;

// 12 semaines d'entraînement : footings, sorties longues, tempo, fractionné et, si demandé, efforts à fond.
export function entrainement(sport, jour, { tests = true, fc = true, facteur = 1, semaines = 12 } = {}) {
  const base = PROFILS[sport];
  const p = { ...base, sv1: base.sv1 * facteur, sv2: base.sv2 * facteur, b: base.b / facteur };
  const rnd = hasard(7);
  const seances = [];
  const ajouter = (j, etapes, o) => seances.push({ id: `s${seances.length}`, date: ajouterJours(jour, -j), sport, flux: flux(p, etapes, rnd, { fc, ...o }) });
  for (let s = 0; s < semaines; s += 1) {
    const j = 7 * s + 1;
    ajouter(j, [[3000, p.sv1 * (0.82 + 0.02 * (s % 4))]]);
    ajouter(j + 2, [[900, p.sv1 * 0.85], ...Array.from({ length: 5 }, () => [[240, p.sv2 * 1.04], [150, p.sv1 * 0.7]]).flat(), [600, p.sv1 * 0.8]]);
    ajouter(j + 4, [[600, p.sv1 * 0.8], [4500, s % 3 === 2 ? (p.sv1 + p.sv2) / 2 : p.sv1 * 0.95]]);
  }
  if (tests) {
    ajouter(10, [[900, p.sv1 * 0.9], [180, maximal(p, 180) * 0.98], [900, p.sv1 * 0.7], [720, maximal(p, 720) * 0.98], [300, p.sv1 * 0.7]]);
    ajouter(24, [[900, p.sv1 * 0.9], [1800, maximal(p, 1800) * 0.97], [300, p.sv1 * 0.7]]);
  }
  return { seances, p };
}
