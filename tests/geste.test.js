// Tests du glissement d'une période à l'autre (F-159).
import test from 'node:test';
import assert from 'node:assert/strict';
import { intentionGeste, sensBalayage } from '../js/logique/geste.js';

test('F-159 : le sens du geste se décide après quelques pixels, la verticale fait défiler', () => {
  assert.equal(intentionGeste(4, 3), null);
  assert.equal(intentionGeste(-20, 5), 'HORIZONTAL');
  assert.equal(intentionGeste(5, 20), 'VERTICAL');
  assert.equal(intentionGeste(15, 15), 'VERTICAL'); // en diagonale : la page défile
});

test('F-159 : vers la gauche = période suivante, vers la droite = précédente', () => {
  assert.equal(sensBalayage(-150, 0, 390), 1);
  assert.equal(sensBalayage(150, 0, 390), -1);
  assert.equal(sensBalayage(-90, 0, 390), 0); // trop court et lent
  assert.equal(sensBalayage(-90, 0, 320), 1); // écran étroit : un quart de la largeur suffit
});

test('F-159 : un geste vif suffit, un retour en arrière annule', () => {
  assert.equal(sensBalayage(-50, -0.8, 390), 1);
  assert.equal(sensBalayage(50, 0.8, 390), -1);
  assert.equal(sensBalayage(-20, -0.8, 390), 0);
  assert.equal(sensBalayage(-150, 0.8, 390), 0);
});
