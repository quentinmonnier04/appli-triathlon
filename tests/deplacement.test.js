// Tests du déplacement des séances dans l'agenda (F-167).
import test from 'node:test';
import assert from 'node:assert/strict';
import { estDeplacable, appliquerDeplacements, dateVisee, libelleCreneau } from '../js/logique/deplacement.js';

test('F-167 : une séance prévue se déplace, pas une séance faite ni la course', () => {
  assert.equal(estDeplacable({ id: '1', sport: 'CAP' }), true);
  assert.equal(estDeplacable({ id: '1', sport: 'REPOS' }), true);
  assert.equal(estDeplacable({ id: '1', faite: true }), false);
  assert.equal(estDeplacable({ id: '1', objectif: true }), false);
});

test('F-167 : seules la date et l\'heure de la séance visée changent, puis tout peut être remis', () => {
  const avant = [{ id: '1', date: '2027-01-04', heure: '18:00', titre: 'A', blocs: [1] }, { id: '2', date: '2027-01-04', heure: null, titre: 'B' }];
  const apres = appliquerDeplacements(avant, [{ id: '1', date: '2027-01-06', heure: '07:15' }]);
  assert.deepEqual(apres[0], { id: '1', date: '2027-01-06', heure: '07:15', titre: 'A', blocs: [1] });
  assert.equal(apres[1], avant[1]);
  assert.equal(avant[0].date, '2027-01-04');
  assert.deepEqual(appliquerDeplacements(apres, [{ id: '1', date: '2027-01-04', heure: '18:00' }]), avant);
  assert.equal(appliquerDeplacements(avant, [{ id: '1', date: '2027-01-05' }])[0].heure, null);
});

test('F-167 : jour visé dans la semaine affichée ou dans celle d\'à côté', () => {
  assert.equal(dateVisee('2026-12-28', { jour: 7 }), '2027-01-03');
  assert.equal(dateVisee('2026-12-28', { jour: 2, semaine: 1 }), '2027-01-05');
  assert.equal(dateVisee('2026-12-28', { jour: 2, semaine: -1 }), '2026-12-22');
});

test('F-167 : libellé du créneau visé', () => {
  assert.equal(libelleCreneau('2026-12-29', '18:15'), 'Mardi 29 déc. à 18:15');
  assert.equal(libelleCreneau('2026-12-29', null), 'Mardi 29 déc., sans heure');
  assert.equal(libelleCreneau('2026-12-29', null, { repos: true }), 'Mardi 29 déc.');
});
