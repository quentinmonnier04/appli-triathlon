// Lot LCO Coach (F-140 à F-146, D-52) : données inventées.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  athletesCoaches, idAthleteValide, estSeanceDuCoach, externalIdCoach, chargesParSemaine, alertesCoach,
  seancesEntraineur, prochaineSeanceCoach,
} from '../js/logique/coach.js';

test('F-140 : athlètes coachés = liste sans moi, triée, seuls id et nom gardés', () => {
  const liste = [
    { id: 'i100', name: 'Moi Même', email: 'x@exemple.test', icu_api_key: 'secret' },
    { id: 'i300', name: '', firstname: 'Paul', lastname: 'Test', icu_api_key: 'secret' },
    { id: 'i200', name: 'Albert Essai', city: 'Ville' },
  ];
  assert.deepEqual(athletesCoaches(liste, 'i100'), [{ id: 'i200', nom: 'Albert Essai' }, { id: 'i300', nom: 'Paul Test' }]);
  assert.deepEqual(athletesCoaches(null, 'i100'), []);
  // Mon id peut être enregistré sans le "i" : il est quand même exclu.
  assert.deepEqual(athletesCoaches([{ id: 'i100', name: 'Moi' }], '100'), []);
});

test('E-15 : identifiant d\'athlète de l\'adresse vérifié', () => {
  assert.equal(idAthleteValide('i12345'), 'i12345');
  assert.equal(idAthleteValide('12345'), '12345');
  for (const v of [undefined, '', 'i', 'abc', 'i12 3', '<b>', 'i123/../x']) assert.equal(idAthleteValide(v), null);
});

test('F-145 : séance du coach = créée par quelqu\'un d\'autre, ou étiquetée coach-', () => {
  assert.equal(estSeanceDuCoach({ created_by_id: 'i100' }, 'i200'), true);
  assert.equal(estSeanceDuCoach({ created_by_id: 'i200' }, 'i200'), false);
  assert.equal(estSeanceDuCoach({ created_by_id: 'i200' }, '200'), false);
  assert.equal(estSeanceDuCoach({ external_id: 'coach-2026-12-01-ab' }, 'i200'), true);
  assert.equal(estSeanceDuCoach({ external_id: 'plan-1-2' }, 'i200'), false);
  assert.equal(estSeanceDuCoach({}, 'i200'), false);
});

test('F-144 : étiquette des séances créées par le coach', () => {
  const e = externalIdCoach('2026-12-01', () => 0.5);
  assert.match(e, /^coach-2026-12-01-[a-z0-9]+$/);
});

test('F-142 : charge par semaine, 4 réalisées, semaine en cours (réalisé + prévu) et suivante', () => {
  const jour = '2026-12-02'; // mercredi ; lundi = 2026-11-30
  const realisees = [
    { date: '2026-11-02', charge: 100 }, { date: '2026-11-10', charge: 200 }, { date: '2026-11-17', charge: 300 },
    { date: '2026-11-24', charge: 400 }, { date: '2026-11-30', charge: 50 },
    { date: '2026-10-01', charge: 999 }, // trop ancienne
  ];
  const prevues = [
    { date: '2026-12-01', charge: 70 }, // passée, non faite : ignorée
    { date: '2026-12-03', charge: 60 }, { date: '2026-12-08', charge: 80 }, { date: '2026-12-09', charge: null },
  ];
  const s = chargesParSemaine({ realisees, prevues, jour });
  assert.deepEqual(s.map((x) => x.lundi), ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
  assert.deepEqual(s.map((x) => x.realisee), [100, 200, 300, 400, 50, 0]);
  assert.deepEqual(s.map((x) => x.prevue), [0, 0, 0, 0, 60, 80]);
  assert.deepEqual(s.map((x) => x.statut), ['passee', 'passee', 'passee', 'passee', 'en-cours', 'suivante']);
});

test('F-143 : alertes de surcharge (TSB et hausse de plus de 30 %)', () => {
  const semaines = (cours, suivante) => [
    ...[100, 100, 100, 100].map((r, i) => ({ lundi: `2026-11-0${i + 1}`, realisee: r, prevue: 0, statut: 'passee' })),
    { lundi: '2026-11-30', realisee: cours[0], prevue: cours[1], statut: 'en-cours' },
    { lundi: '2026-12-07', realisee: 0, prevue: suivante, statut: 'suivante' },
  ];
  assert.deepEqual(alertesCoach({ semaines: semaines([50, 70], 120), tsb: -5 }), []);
  const a = alertesCoach({ semaines: semaines([90, 50], 131), tsb: -31 });
  assert.equal(a.length, 3);
  assert.match(a[0], /Fatigue élevée/);
  assert.match(a[1], /semaine en cours.*\+40 %/);
  assert.match(a[2], /semaine prochaine.*\+31 %/);
  // Sans historique, pas de comparaison possible.
  const vide = semaines([50, 50], 300).map((x) => (x.statut === 'passee' ? { ...x, realisee: 0 } : x));
  assert.deepEqual(alertesCoach({ semaines: vide, tsb: null }), []);
});

test('F-145 : séances de l\'écran Entraîneur, passées (faite ou non) et à venir', () => {
  const seances = [
    { id: '1', date: '2026-11-28', titre: 'A' }, { id: '2', date: '2026-11-30', titre: 'B' },
    { id: '3', date: '2026-12-01', titre: 'C' }, { id: '4', date: '2026-12-05', titre: 'D' },
  ];
  const r = seancesEntraineur(seances, ['1'], '2026-12-01');
  assert.deepEqual(r.a_venir.map((s) => s.id), ['3', '4']);
  assert.deepEqual(r.passees.map((s) => [s.id, s.faite]), [['2', false], ['1', true]]);
});

test('D-82 : la séance du jour déjà faite n\'est plus à venir', () => {
  const seances = [{ id: '3', date: '2026-12-01' }, { id: '4', date: '2026-12-03' }];
  const r = seancesEntraineur(seances, ['3'], '2026-12-01');
  assert.deepEqual([r.a_venir.map((s) => s.id), r.passees.map((s) => s.id)], [['4'], ['3']]);
  assert.equal(prochaineSeanceCoach(seances, '2026-12-01', ['3']).id, '4');
});

test('F-146 : prochaine séance du coach dans les 7 jours', () => {
  const seances = [{ id: '9', date: '2026-12-09' }, { id: '4', date: '2026-12-03' }, { id: '1', date: '2026-11-30' }];
  assert.equal(prochaineSeanceCoach(seances, '2026-12-01').id, '4');
  assert.equal(prochaineSeanceCoach([{ id: '9', date: '2026-12-09' }], '2026-12-01'), null);
});

test('F-144 : corps de création, étiquette coach- seulement pour la séance d\'un athlète ; chemin par athlète', async () => {
  const { corpsCreation, cheminAthlete } = await import('../js/api/evenements.js');
  const s = { date: '2026-12-03', sport: 'CAP', titre: 'Footing', duree_s: 1800, distance_m: null, description: '', blocs: [] };
  assert.equal(corpsCreation(s).external_id, undefined);
  assert.match(corpsCreation(s, 'i42', () => 0.25).external_id, /^coach-2026-12-03-/);
  assert.equal(corpsCreation(s, 'i42').name, 'Footing');
  assert.equal(cheminAthlete(), '/athlete/0');
  assert.equal(cheminAthlete(null), '/athlete/0');
  assert.equal(cheminAthlete('i42'), '/athlete/i42');
});
