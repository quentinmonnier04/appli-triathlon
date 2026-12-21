// Montée en charge choisie à la main (F-82, F-83, F-88, D-59) : temps par sport et par semaine, coupure par bloc, ordre des blocs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ajusterGrille, volumesParSport, lireTemps, formaterTemps, remplirProgression, redimensionnerTemps, tempsAGarder, tableauTemps,
  totauxTableau, ecartsGrille,
} from '../js/logique/progression.js';
import { genererPlanBlocs, vueDuPlan, deplacerBloc, reglerBloc, validerBlocs } from '../js/logique/blocs.js';
import { volumeSemaine_s } from '../js/logique/plan.js';
import { heureGlissee } from '../js/logique/grille.js';
import { geometriePlan } from '../js/logique/montee-charge.js';

const R = { hausse: 8, coupure: 70, affutage: [50], plafond_h: null };
const EF = { id: 'a', sport: 'CAP', titre: 'EF', duree_s: 3600, distance_m: null, description: null, blocs: null };
const VELO = { id: 'v', sport: 'VELO', titre: 'Sortie', duree_s: 7200, distance_m: null, description: null, blocs: null };
const FRAC = {
  id: 'f', sport: 'CAP', titre: 'Fractionné', duree_s: null, distance_m: null, description: null,
  blocs: [{ type: 'ECHAUFFEMENT', etape: { duree_s: 900, zone: 2 } },
    { type: 'REPETITIONS', repetitions: 5, effort: { duree_s: 240, zone: 4 }, recup: { duree_s: 120, zone: 1 } },
    { type: 'RETOUR_CALME', etape: { duree_s: 600, zone: 1 } }],
};
const place = (seanceId, jour, heure = null) => ({ seanceId, jour, heure });
const manuel = (nom, temps, plus = {}) => ({ nom, semaines: 4, coupures: 1, coupure_pct: 60, progression: 'VOLUME', temps, emplacements: [place('a', 1), place('f', 3), place('v', 6)], ...plus });

test("VOLUME : l'endurance s'allonge, le fractionné ne change pas, le temps voulu est atteint", () => {
  const grille = [EF, FRAC, VELO];
  assert.deepEqual(volumesParSport(grille), { CAP: 3600 + 3300, VELO: 7200 });
  const g = ajusterGrille(grille, { CAP: 9000, VELO: 7200 }, 'VOLUME');
  assert.equal(g[1].blocs[1].repetitions, 5);
  assert.deepEqual(g[1], FRAC);
  assert.equal(g[0].duree_s, 5700);
  assert.deepEqual(g[2], VELO);
  assert.equal(EF.duree_s, 3600); // entrée non modifiée
});

test('MIXTE : les répétitions augmentent aussi ; sous le temps placé, tout est réduit', () => {
  const plus = ajusterGrille([FRAC], { CAP: 6600 }, 'MIXTE');
  assert.equal(plus[0].blocs[1].repetitions, 10);
  assert.equal(volumeSemaine_s(plus), 6600);
  const moins = ajusterGrille([EF, FRAC], { CAP: 3450 }, 'VOLUME');
  assert.equal(moins[1].blocs[1].repetitions, 3);
  assert.ok(Math.abs(volumeSemaine_s(moins) - 3450) <= 60);
});

test('VOLUME sans sortie facile : échauffement et retour au calme ; 0 = pas de séance de ce sport', () => {
  const g = ajusterGrille([FRAC], { CAP: 4200 }, 'VOLUME');
  assert.equal(g[0].blocs[1].repetitions, 5);
  assert.equal(volumeSemaine_s(g), 4200);
  assert.deepEqual(ajusterGrille([EF, VELO], { CAP: 0, VELO: 7200 }, 'VOLUME').map((s) => s.sport), ['VELO']);
});

test('distances : temps voulu approché avec les arrondis de distance', () => {
  const nage = { sport: 'NATATION', titre: 'N', blocs: [{ type: 'CONTINU', etape: { distance_m: 1500, zone: 2 } }] };
  const g = ajusterGrille([nage], { NATATION: 2000 }, 'VOLUME', { NATATION: 1 });
  assert.equal(g[0].blocs[0].etape.distance_m, 2000);
});

test('plan : temps choisis semaine par semaine, coupure et affûtage tirés de la dernière semaine de travail', () => {
  const blocs = [manuel('A', { VELO: [120, 150, 180] })];
  const plan = genererPlanBlocs({ seances: [EF, VELO, FRAC], blocs, reglages: R, dateCourse: '2027-05-23', objectifId: 'o' });
  assert.deepEqual(plan.map((s) => s.type), ['HAUSSE', 'HAUSSE', 'HAUSSE', 'COUPURE', 'COURSE']);
  const velo = plan.map((s) => s.seances.find((x) => x.sport === 'VELO')?.duree_s);
  assert.deepEqual(velo.slice(0, 4), [7200, 9000, 10800, 6600]); // 60 % de 3 h = 1 h 48, arrondi à 5 min
  const cap = plan.map((s) => s.seances.find((x) => x.sport === 'CAP').duree_s);
  assert.deepEqual(cap.slice(0, 3), [3600, 3600, 3600]); // sport non réglé : la semaine type
  assert.equal(plan[3].seances.find((x) => x.titre.startsWith('Frac')).blocs[1].repetitions, 3);
  assert.deepEqual(plan[0].seances.map((s) => s.external_id), ['plan-o-s1-2027-04-19-0', 'plan-o-s1-2027-04-21-1', 'plan-o-s1-2027-04-24-2']);
});

test('vue du plan : blocs, dates, coupures ; possible sans objectif et avec un bloc sans séance', () => {
  const blocs = [manuel('A', { VELO: [120, 150, 180] }), manuel('B', { VELO: [200, 200] }, { semaines: 2, coupures: 0, emplacements: [] })];
  const vue = vueDuPlan({ seances: [EF, VELO, FRAC], blocs, reglages: R, dateCourse: '2027-05-23' });
  assert.equal(vue.semaines.length, 7);
  assert.equal(vue.semaines.at(-1).lundi, '2027-05-17');
  assert.deepEqual(vue.blocs.map((b) => [b.nom, b.travail, b.coupures, b.debut, b.fin]), [['A', 3, 1, '2027-04-05', '2027-05-02'], ['B', 2, 0, '2027-05-03', '2027-05-16']]);
  assert.equal(vue.blocs[0].derniere_s, 10800 + 6900);
  assert.equal(vue.semaines[3].total_s, (10800 + 6900) * 0.6);
  assert.equal(vue.blocs[1].premiere_s, 12000);
  const sans = vueDuPlan({ seances: [], blocs: [manuel('A', {}, { emplacements: [] })], reglages: R });
  assert.equal(sans.semaines[0].lundi, null);
  assert.ok(sans.semaines.every((s) => s.total_s === 0));
  assert.deepEqual(vueDuPlan({ seances: [], blocs: [], reglages: { ...R, affutage: [] } }), { semaines: [], blocs: [] });
});

test("bloc d'avant D-59 après un bloc réglé à la main : il repart du temps de la dernière semaine de travail", () => {
  const ancien = { nom: 'B', semaines: 2, emplacements: [place('v', 6)] };
  const vue = vueDuPlan({ seances: [EF, VELO, FRAC], blocs: [manuel('A', { CAP: [120], VELO: [120, 150, 180] }), ancien], reglages: R });
  assert.equal(vue.blocs[1].manuel, false);
  assert.ok(Math.abs(vue.blocs[1].premiere_s - 18000) < 60);
});

test('ordre des blocs et réglages', () => {
  const blocs = ['A', 'B', 'C'].map((n) => ({ nom: n, semaines: 4, emplacements: [place('a', 1)] }));
  assert.deepEqual(deplacerBloc(blocs, 0, 2).map((b) => b.nom), ['B', 'C', 'A']);
  assert.deepEqual(deplacerBloc(blocs, 2, 0).map((b) => b.nom), ['C', 'A', 'B']);
  const r = reglerBloc([{ ...blocs[0], coupure: true }], 0, { nom: 'Z', travail: 5, coupures: 2, coupure_pct: 50, progression: 'MIXTE', temps: { CAP: [60] } });
  assert.deepEqual(r[0], { nom: 'Z', semaines: 7, coupures: 2, coupure_pct: 50, progression: 'MIXTE', temps: { CAP: [60] }, emplacements: [place('a', 1)] });
  assert.deepEqual(validerBlocs(r), {});
  const e = validerBlocs([{ ...r[0], coupures: 7, coupure_pct: 10, progression: null, temps: { CAP: [NaN] } }]);
  assert.deepEqual(Object.keys(e), ['blocs.0.coupures', 'blocs.0.coupure_pct', 'blocs.0.progression', 'blocs.0.temps']);
});

test('tableau des temps : départ, semaines ajoutées, remplissage, totaux, sports à garder, écarts', () => {
  const t = tableauTemps([{ CAP: 3600, VELO: 7200 }, { CAP: 3900, VELO: 7200 }], { CAP: 3600, VELO: 7200 }, 2);
  assert.deepEqual(t, { NATATION: [0, 0], VELO: [120, 120], CAP: [60, 65] });
  assert.deepEqual(redimensionnerTemps(t, 3).CAP, [60, 65, 65]);
  assert.deepEqual(redimensionnerTemps(t, 1).CAP, [60]);
  const tous = remplirProgression(redimensionnerTemps(t, 3), null, 15);
  assert.deepEqual(tous, { NATATION: [0, 0, 0], VELO: [120, 135, 150], CAP: [60, 75, 90] });
  assert.deepEqual(remplirProgression(tous, 'VELO', 0).VELO, [120, 120, 120]);
  assert.deepEqual(totauxTableau(tous, 3), [180, 210, 240]);
  assert.deepEqual(tempsAGarder({ NATATION: [0, 0], VELO: [120, 120], CAP: [60, 65] }, { CAP: 3600, VELO: 7200 }), { CAP: [60, 65] });
  assert.deepEqual(ecartsGrille({ NATATION: [60], VELO: [120, 200], CAP: [60, 65] }, { CAP: 3600, VELO: 7200 }).map((x) => [x.sport, x.type]), [['NATATION', 'SANS_SEANCE'], ['VELO', 'ALLONGE']]);
});

test('saisie et affichage des temps', () => {
  const cas = { '3h30': 210, '3:30': 210, '3 h': 180, '45 min': 45, "45'": 45, '3,5': 210, 3: 180, 45: 45, 90: 90, '': 0, 0: 0, '1h5': 65 };
  for (const [texte, minutes] of Object.entries(cas)) assert.equal(lireTemps(texte), minutes, texte);
  for (const texte of ['abc', '3h75', '41h', '-3', '9999']) assert.equal(lireTemps(texte), null, texte);
  assert.deepEqual([0, 45, 60, 210].map(formaterTemps), ['0', "45'", '1h00', '3h30']);
  for (const m of [0, 5, 45, 60, 605, 2400]) assert.equal(lireTemps(formaterTemps(m)), m);
});

test('séance glissée : quart d\'heure, bornes de la grille', () => {
  assert.equal(heureGlissee(0), '05:00');
  assert.equal(heureGlissee(48 * 13.5 + 3), '18:30');
  assert.equal(heureGlissee(-50), '05:00');
  assert.equal(heureGlissee(5000), '22:30');
});

test('graphique du plan : barres empilées par sport, un groupe par bloc', () => {
  const semaines = [
    { type: 'HAUSSE', bloc: 0, total_s: 3600, cibles: { CAP: 3600 } },
    { type: 'HAUSSE', bloc: 1, total_s: 7200, cibles: { CAP: 3600, VELO: 3600 } },
    { type: 'COURSE', bloc: 1, total_s: 0, cibles: {} },
  ];
  const g = geometriePlan(semaines, ['VELO', 'CAP'], { largeur: 300, hauteur: 140, haut: 20, bas: 20 });
  assert.deepEqual(g.groupes.map((x) => x.bloc), [0, 1, null]);
  assert.deepEqual(g.colonnes[1].segments, [{ sport: 'VELO', y: 70, hauteur: 50 }, { sport: 'CAP', y: 20, hauteur: 50 }]);
  assert.equal(g.colonnes[0].segments[0].hauteur, 50);
  assert.equal(geometriePlan([], []).colonnes.length, 0);
});
