// Séances de renforcement (F-160 à F-162), mes sports (F-163), programme sans course (F-164)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normaliserBloc, validerBlocExercices, blocExercicesVersTexte, detailExercice, dureeBlocExercices_s, surchargerBlocExercices,
  lireDureeExercice, lireCharge, estSeanceExercices,
} from '../js/logique/renforcement.js';
import { blocsVersTexte, texteVersBlocs, validerSeance, dureeTotaleBlocs } from '../js/logique/seance.js';
import { volumeSeance_s, surchargerSeance, validerObjectif, reglagesPourObjectif } from '../js/logique/plan.js';
import { ajusterGrille, tableauTemps } from '../js/logique/progression.js';
import { genererPlanBlocs } from '../js/logique/blocs.js';
import { barresSeance } from '../js/logique/graphique-seance.js';
import { versEvenement, convertirSeancePrevue } from '../js/api/evenements.js';
import { versSeanceBibliotheque, convertirSeanceBibliotheque } from '../js/api/preparation.js';
import { normaliserMesSports, sportsObjectif, SPORTS_CHOIX } from '../js/logique/sports.js';
import { lireObjectifsSaisis, tempsTotal } from '../js/logique/objectifs-course.js';

const ex = (o) => ({ nom: 'Squat', series: 4, repetitions: 10, duree_s: null, charge_kg: null, repos_s: 90, par_cote: false, ...o });
const FORCE = { type: 'EXERCICES', nom: 'Jambes', tours: 1, repos_tours_s: null, exercices: [ex({ charge_kg: 62.5 }), ex({ nom: 'Fentes : arrière', series: 3, par_cote: true, repos_s: null })] };
const CIRCUIT = { type: 'EXERCICES', nom: '', tours: 3, repos_tours_s: 120, exercices: [ex({ nom: 'Gainage', series: 1, repetitions: null, duree_s: 90, repos_s: 0 })] };
const SEANCE = { sport: 'RENFO', titre: 'Force', date: '2027-01-04', heure: null, blocs: [FORCE, CIRCUIT] };

test('exercices -> texte lisible, sans ligne en "- ", puis relecture à l\'identique', () => {
  const texte = blocsVersTexte(SEANCE.blocs, 'RENFO');
  assert.equal(texte, 'Exercices : Jambes\nSquat : 4 x 10, 62,5 kg, repos 1m30s\nFentes : arrière : 3 x 10 par côté\n\nExercices (3 tours, repos 2m)\nGainage : 1 x 1m30s, repos 0s');
  assert.ok(!/^\s*-/m.test(texte));
  assert.deepEqual(texteVersBlocs(texte), SEANCE.blocs);
  assert.equal(texteVersBlocs('Exercices : Jambes\nfaire des squats'), null);
  assert.equal(texteVersBlocs('Exercices\nSquat : 4 x '), null);
});

test('champs facultatifs complétés et noms nettoyés', () => {
  const b = normaliserBloc({ type: 'EXERCICES', nom: 'Dos (3 tours)', exercices: [{ nom: '- Rowing\nbarre', series: 3, repetitions: 8 }] });
  assert.deepEqual(b, { type: 'EXERCICES', nom: 'Dos', tours: 1, repos_tours_s: null, exercices: [ex({ nom: 'Rowing barre', series: 3, repetitions: 8, repos_s: null })] });
  assert.equal(validerBlocExercices(b), null);
  assert.equal(blocExercicesVersTexte(b), 'Exercices : Dos\nRowing barre : 3 x 8');
});

test('contrôles', () => {
  const avec = (o) => validerBlocExercices({ ...FORCE, exercices: [ex(o)] });
  assert.equal(avec({}), null);
  assert.match(avec({ nom: ' ' }), /nom/);
  for (const o of [{ series: 0 }, { series: NaN }, { repetitions: null }, { duree_s: 30 }, { charge_kg: NaN }, { repos_s: NaN }, { repos_s: 901 }]) assert.match(avec(o), /^Squat :/, JSON.stringify(o));
  assert.match(validerBlocExercices({ ...FORCE, tours: 0 }), /Tours/);
  assert.match(validerBlocExercices({ ...FORCE, exercices: [] }), /exercice/);
  assert.deepEqual(validerSeance(SEANCE), {});
  assert.ok(validerSeance({ ...SEANCE, sport: 'CAP' })['blocs.0']);
  assert.ok(validerSeance({ ...SEANCE, blocs: [FORCE, { type: 'CONTINU', cible: 'HR', etape: { duree_s: 600, zone: 2 } }] })['blocs.0']);
});

test('durée estimée : même valeur partout', () => {
  assert.equal(dureeBlocExercices_s(FORCE), 4 * (30 + 90) + 3 * (60 + 60)); // repos non précisé : 1 min
  assert.equal(dureeBlocExercices_s(CIRCUIT), 3 * 90 + 2 * 120);
  const total = 840 + 510;
  assert.equal(dureeTotaleBlocs(SEANCE.blocs), total);
  assert.equal(volumeSeance_s(SEANCE), total);
  assert.equal(barresSeance(SEANCE).total_s, total);
});

test('plan : séries ou tours changent, jamais les répétitions ni la charge', () => {
  assert.deepEqual(surchargerBlocExercices(FORCE, 0.5).exercices.map((e) => [e.series, e.repetitions, e.charge_kg]), [[2, 10, 62.5], [2, 10, null]]);
  assert.equal(surchargerSeance(SEANCE, 70).blocs[1].tours, 2);
  assert.equal(surchargerBlocExercices(CIRCUIT, 0.01).tours, 1);
  const [plus] = ajusterGrille([SEANCE], { RENFO: 2 * 1350 }, 'VOLUME');
  assert.ok(volumeSeance_s(plus) > 1350);
  assert.equal(validerBlocExercices(plus.blocs[0]), null);
});

test('envoi et relecture : calendrier et Mes séances, avec la durée', () => {
  const corps = versEvenement(SEANCE);
  assert.equal(corps.type, 'WeightTraining');
  assert.equal(corps.moving_time, 1350);
  const lue = convertirSeancePrevue({ id: 1, ...corps, moving_time: undefined });
  assert.equal(lue.duree_s, 1350);
  assert.deepEqual(lue.blocs, SEANCE.blocs);
  const w = versSeanceBibliotheque({ ...SEANCE, type_seance: 'Force' }, 5);
  assert.equal(w.moving_time, 1350);
  assert.ok(estSeanceExercices(convertirSeanceBibliotheque({ id: 2, ...w })));
});

test('saisie : durée en secondes ou m:ss, charge avec virgule', () => {
  assert.deepEqual(['45', '45s', '1:30', '1m30', '2min', ''].map(lireDureeExercice), [45, 45, 90, 90, 120, null]);
  assert.ok(Number.isNaN(lireDureeExercice('abc')));
  assert.deepEqual(['62,5', '20 kg', ''].map(lireCharge), [62.5, 20, null]);
  assert.ok(Number.isNaN(lireCharge('lourd')));
  assert.equal(detailExercice(ex({ charge_kg: 20 })), '4 x 10, 20 kg, repos 1m30s');
});

test('mes sports : tous sans choix ; objectifs et tableau du plan suivent', () => {
  assert.deepEqual(normaliserMesSports(undefined), SPORTS_CHOIX);
  assert.deepEqual(normaliserMesSports([]), SPORTS_CHOIX);
  assert.deepEqual(normaliserMesSports(['RENFO', 'CAP', 'x']), ['CAP', 'RENFO']);
  assert.deepEqual(sportsObjectif(SPORTS_CHOIX), ['ENCHAINEMENT', 'CAP', 'VELO', 'NATATION', 'AUTRE']);
  assert.deepEqual(sportsObjectif(['CAP', 'RENFO']), ['CAP', 'AUTRE']);
  assert.deepEqual(sportsObjectif(['CAP'], 'ENCHAINEMENT'), ['ENCHAINEMENT', 'CAP', 'AUTRE']);
  assert.deepEqual(Object.keys(tableauTemps([], {}, 2, ['CAP', 'RENFO'])), ['CAP', 'RENFO']);
});

test('programme sans course : ni affûtage ni semaine de course, dernier jour inclus', () => {
  const objectif = { nom: 'Hiver', date: '2027-02-28', sport: 'AUTRE' }; // dimanche
  assert.deepEqual(validerObjectif(objectif, '2027-01-01'), {});
  assert.deepEqual(lireObjectifsSaisis({ format: '' }, 'AUTRE'), { objectifs: null, erreurs: {} });
  assert.equal(tempsTotal({ segments: {} }, 'AUTRE'), null);
  const reglages = { hausse: 8, coupure: 70, affutage: [70, 50], plafond_h: null };
  assert.equal(reglagesPourObjectif(reglages, { sport: 'CAP' }), reglages);
  const plan = genererPlanBlocs({
    seances: [{ id: '1', ...SEANCE }], blocs: [{ nom: 'A', semaines: 3, coupures: 1, coupure_pct: 70, progression: 'VOLUME', temps: {}, emplacements: [{ seanceId: '1', jour: 7, heure: null }] }],
    reglages: reglagesPourObjectif(reglages, objectif), dateCourse: objectif.date, objectifId: '9',
  });
  assert.deepEqual(plan.map((s) => [s.type, s.seances.length]), [['HAUSSE', 1], ['HAUSSE', 1], ['COUPURE', 1]]);
  assert.equal(plan.at(-1).seances[0].date, '2027-02-28');
});
