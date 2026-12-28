// Volume prévu par sport d'une semaine à venir (F-33, D-79)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vitessesMoyennes, distancePrevue, volumePrevu } from '../js/logique/volume-prevu.js';
import { totauxParSport } from '../js/logique/profil.js';

const vitesses = { CAP: 3, VELO: 8 };
const fractionne = [
  { type: 'ECHAUFFEMENT', etape: { duree_s: 600, zone: 2 } },
  { type: 'REPETITIONS', repetitions: 5, effort: { distance_m: 1000, zone: 4 }, recup: { duree_s: 60, zone: 1 } },
];

test('vitesse moyenne réelle par sport : sans distance ou trop court, pas de moyenne', () => {
  assert.deepEqual(vitessesMoyennes([
    { sport: 'CAP', duree_s: 3000, distance_m: 9000 }, { sport: 'CAP', duree_s: 1000, distance_m: 3000 },
    { sport: 'CAP', duree_s: 5000, distance_m: null }, { sport: 'NATATION', duree_s: 600, distance_m: 600 },
    { sport: 'RENFO', duree_s: 3600, distance_m: null },
  ]), { CAP: 3 });
});

test('distance prévue : connue, estimée depuis la durée, ou absente', () => {
  assert.deepEqual(distancePrevue({ sport: 'VELO', distance_m: 40000, duree_s: 5000 }, vitesses), { distance_m: 40000, estimee: false });
  assert.deepEqual(distancePrevue({ sport: 'VELO', duree_s: 3600 }, vitesses), { distance_m: 28800, estimee: true });
  assert.deepEqual(distancePrevue({ sport: 'NATATION', duree_s: 1800 }, vitesses), { distance_m: 1800, estimee: true }); // vitesse par défaut
  assert.deepEqual(distancePrevue({ sport: 'RENFO', duree_s: 1800 }, vitesses), { distance_m: 0, estimee: false });
});

test('séance par étapes : distances et durées additionnées, répétitions comptées', () => {
  const attendu = 5000 + (600 + 5 * 60) * 3;
  assert.deepEqual(distancePrevue({ sport: 'CAP', blocs: fractionne }, vitesses), { distance_m: attendu, estimee: true });
  // Total en ligne qui oublie les étapes en durée : ignoré ; total complet : gardé.
  assert.equal(distancePrevue({ sport: 'CAP', blocs: fractionne, distance_m: 5000 }, vitesses).distance_m, attendu);
  assert.deepEqual(distancePrevue({ sport: 'CAP', blocs: fractionne, distance_m: 7400 }, vitesses), { distance_m: 7400, estimee: false });
  const nage = [{ type: 'REPETITIONS', repetitions: 10, effort: { distance_m: 100 }, recup: null }];
  assert.deepEqual(distancePrevue({ sport: 'NATATION', blocs: nage, distance_m: 1000 }), { distance_m: 1000, estimee: false });
});

test('natation : la récupération au bord ne compte pas de mètres, et une durée qui oublie les distances est complétée', () => {
  const blocs = [{ type: 'REPETITIONS', repetitions: 10, effort: { distance_m: 100 }, recup: { duree_s: 20 } }];
  assert.deepEqual(distancePrevue({ sport: 'NATATION', blocs }), { distance_m: 1000, estimee: false });
  assert.equal(volumePrevu([{ sport: 'NATATION', blocs, duree_s: 200 }]).seances[0].duree_s, 1200);
  assert.equal(volumePrevu([{ sport: 'NATATION', blocs, duree_s: 1500 }]).seances[0].duree_s, 1500);
});

test('semaine à venir : sans le repos ni la course, totaux par sport', () => {
  const v = volumePrevu([
    { sport: 'CAP', duree_s: 3600 }, { sport: 'CAP', duree_s: 1800, distance_m: 6000 }, { sport: 'RENFO', duree_s: 1800 },
    { sport: 'REPOS', duree_s: null }, { sport: 'ENCHAINEMENT', objectif: true, duree_s: null },
  ], vitesses);
  assert.equal(v.estimee, true);
  assert.deepEqual(totauxParSport(v.seances).map((l) => [l.sport, l.duree_s, l.distance_m]), [['CAP', 5400, 16800], ['RENFO', 1800, 0]]);
  assert.deepEqual(volumePrevu([]), { seances: [], estimee: false });
});
