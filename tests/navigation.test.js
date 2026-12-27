// Tests du chemin des écrans (D-76) : retour sans boucle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleEcran, cheminVers, peutReculer } from '../js/logique/navigation.js';

test('D-76 : un écran est reconnu sans ses paramètres', () => {
  assert.equal(cleEcran('#/agenda?vue=mois'), cleEcran('#/agenda'));
  assert.notEqual(cleEcran('#/activite/1'), cleEcran('#/activite/2'));
});

test('D-76 : ouvrir ajoute un cran, le même écran avec un autre réglage non', () => {
  assert.deepEqual(cheminVers(['#/accueil'], '#/objectif'), { pile: ['#/accueil', '#/objectif'], reculer: 0, ajouter: true });
  assert.deepEqual(cheminVers(['#/agenda?a=1'], '#/agenda?a=2'), { pile: ['#/agenda?a=2'], reculer: 0, ajouter: false });
});

test('D-76 : un écran déjà ouvert plus haut : on y remonte, sans doublon', () => {
  const r = cheminVers(['#/accueil', '#/objectif', '#/placer?n=1', '#/seance-type/nouvelle'], '#/objectif?bloc=1');
  assert.deepEqual(r, { pile: ['#/accueil', '#/objectif?bloc=1'], reculer: 2, ajouter: false });
});

test("D-76 : un écran terminé est remplacé, le retour n'y ramène pas", () => {
  assert.deepEqual(cheminVers(['#/agenda', '#/seance/nouvelle'], '#/seance/7', { remplace: true }).pile, ['#/agenda', '#/seance/7']);
});

test('D-76 : quel que soit le parcours, jamais deux fois le même écran', () => {
  const ecrans = ['#/accueil', '#/agenda', '#/seance/1', '#/profil', '#/materiel', '#/materiel/2', '#/objectif'];
  let pile = [];
  for (let i = 0; i < 500; i++) {
    pile = cheminVers(pile, ecrans[(i * i + 3 * i) % ecrans.length], { remplace: i % 5 === 0 }).pile;
    assert.equal(new Set(pile.map(cleEcran)).size, pile.length);
  }
});

test("D-76 : pas de retour vers l'écran de bienvenue", () => {
  assert.equal(peutReculer(['#/accueil']), false);
  assert.equal(peutReculer(['#/bienvenue', '#/reglages']), false);
  assert.equal(peutReculer(['#/accueil', '#/objectif']), true);
});
