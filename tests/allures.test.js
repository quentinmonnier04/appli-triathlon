// Allures de course en min/km dans les séances structurées (F-169). Séances inventées.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lireAllure, allureTexte, zoneEtape } from '../js/logique/allures.js';
import { cibleZone } from '../js/logique/cibles.js';
import { blocsVersTexte, texteVersBlocs, validerSeance, resumeEtapes } from '../js/logique/seance.js';
import { blocsDepuisDescription } from '../js/logique/description-seance.js';
import { barresSeance } from '../js/logique/graphique-seance.js';
import { volumeSeance_s, distanceSansAllure } from '../js/logique/plan.js';
import { ajusterGrille } from '../js/logique/progression.js';
import { lirePlanClaude } from '../js/logique/import-plan.js';

const CAP = { allure_seuil_ms: 4, zones_allure: [77.5, 87.7, 94.3, 100, 103.4, 111.5, 999] }; // seuil 4'10/km

test('allure saisie et affichée', () => {
  for (const t of ['4:05', "4'05", '4:05 /km', "4'05\"/km", '4min05', '4\u201905']) assert.equal(lireAllure(t), 245, t);
  assert.equal(lireAllure(''), null);
  for (const t of ['4', '4:75', 'vite', '1:30', '20:00']) assert.ok(Number.isNaN(lireAllure(t)), t);
  assert.equal(allureTexte(245), '4:05');
  assert.equal(allureTexte(299.7), '5:00');
});

test('zones dites en min/km selon le profil', () => {
  assert.equal(cibleZone(1, 'PACE', 'CAP', CAP), 'plus lent que 5:23 /km');
  assert.equal(cibleZone(4, 'PACE', 'CAP', CAP), '4:10 à 4:25 /km');
  assert.equal(cibleZone(5, 'PACE', 'CAP', CAP), '4:02 à 4:10 /km');
  assert.equal(cibleZone(5, 'PACE', 'CAP', { ...CAP, zones_allure: [78, 88, 94, 100, 999] }), 'plus rapide que 4:10 /km');
  assert.equal(cibleZone(4, 'PACE', 'CAP', { zones_allure: CAP.zones_allure }), '');
  assert.equal(cibleZone(null, 'PACE', 'CAP', CAP), '');
});

test('allure décrite : gardée telle quelle, envoyée et relue', () => {
  const { blocs } = blocsDepuisDescription("15 min échauffement, 5 x 1 km à 4'05/km, récup 2 min, retour au calme 10 min", { sport: 'CAP', reglages: CAP });
  assert.deepEqual(blocs[1].effort, { distance_m: 1000, zone: 5, allure_s: 245 });
  const texte = blocsVersTexte(blocs, 'CAP');
  assert.match(texte, /Série 5x\n- 1km 4:05\/km Pace\n- Récup 2m Z1 Pace/);
  const relus = texteVersBlocs(texte);
  assert.equal(relus[1].effort.allure_s, 245);
  assert.equal(blocsVersTexte(relus, 'CAP'), texte);
  assert.deepEqual(resumeEtapes(relus, 'CAP', CAP).map((l) => l.detail), [
    '15 min en Z2 (4:45 à 5:23 /km)', '1 km à 4:05 /km, puis récupération : 2 min en Z1 (plus lent que 5:23 /km)', '10 min en Z1 (plus lent que 5:23 /km)',
  ]);
  // Fourchette : le milieu ; footing à une allure donnée ; le vélo n'est pas concerné.
  const autre = blocsDepuisDescription("20 min à 5'30/km, 3 x 10 min à 4'20-4'30/km r 2 min à 6'00/km", { sport: 'CAP', reglages: CAP }).blocs;
  assert.deepEqual([autre[0].etape.allure_s, autre[1].effort.allure_s, autre[1].recup.allure_s], [330, 265, 360]);
});

test('une allure dans un bloc de FC en fait un bloc d\'allure, relisible', () => {
  const bloc = { type: 'REPETITIONS', cible: 'HR', repetitions: 3, effort: { duree_s: 300, zone: 4, allure_s: 250 }, recup: { duree_s: 60, zone: 1 } };
  assert.equal(texteVersBlocs(blocsVersTexte([bloc], 'CAP'))[0].cible, 'PACE');
  const mauvais = { ...bloc, effort: { ...bloc.effort, allure_s: NaN } };
  assert.match(validerSeance({ titre: 'x', date: '2027-01-01', sport: 'CAP', blocs: [mauvais] })['blocs.0'], /min\/km/);
});

test('durée, graphique et progression avec une allure sans zone', () => {
  const s = { sport: 'CAP', blocs: [{ type: 'CONTINU', cible: 'PACE', etape: { distance_m: 10000, zone: null, allure_s: 300 } }] };
  assert.equal(volumeSeance_s(s, {}), 3000);
  assert.equal(distanceSansAllure([s], {}), false);
  assert.deepEqual(barresSeance(s, { CAP: 4 }).barres[0], { debut_s: 0, duree_s: 3000, zone: 2, estimee: false, allure_s: 300 });
  assert.equal(zoneEtape({ allure_s: 245 }, 4), 5);
  // En mode VOLUME, un effort à allure rapide ne s'allonge pas : c'est l'échauffement qui prend le temps ajouté.
  const seance = { sport: 'CAP', blocs: [
    { type: 'ECHAUFFEMENT', cible: 'PACE', etape: { duree_s: 900, zone: 2 } },
    { type: 'CONTINU', cible: 'PACE', etape: { duree_s: 1200, zone: null, allure_s: 250 } },
  ] };
  const [r] = ajusterGrille([seance], { CAP: 2700 }, 'VOLUME', { CAP: 4 });
  assert.equal(r.blocs[1].etape.duree_s, 1200);
  assert.equal(r.blocs[1].etape.allure_s, 250);
  assert.equal(r.blocs[0].etape.duree_s, 1500);
});

test('allure dans un plan importé', () => {
  const plan = (allure) => lirePlanClaude(JSON.stringify({
    seances: [{ id: 'a', sport: 'CAP', titre: 'Seuil', etapes: [{ type: 'CONTINU', distance_m: 5000, zone: 4, allure }] }],
    blocs: [{ nom: 'B', semaines_travail: 1, semaine_type: [{ seance: 'a', jour: 1 }] }],
  }), '2027-01-01');
  assert.equal(plan('4:20/km').plan.seances[0].blocs[0].etape.allure_s, 260);
  assert.equal(plan('vite').plan, null);
});
