// Étapes lues dans une description (F-168). Séances inventées.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blocsDepuisDescription, resumeEtapes, dureeLisible } from '../js/logique/description-seance.js';
import { contenuVersTexte, texteVersContenu, validerSeance } from '../js/logique/seance.js';
import { lirePlanClaude } from '../js/logique/import-plan.js';

const VELO = { ftp_w: 250, zones_puissance: [55, 75, 90, 105, 120, 150, 999] };
const CAP = { allure_seuil_ms: 4, zones_allure: [77.5, 87.7, 94.3, 100, 103.4, 111.5, 999] }; // 4'10/km
// Résultat court : "E 900s Z2 | 5x(180s Z5 / 120s Z1) | R 600s Z1".
const court = (texte, sport, options = {}) => {
  const r = blocsDepuisDescription(texte, { sport, ...options });
  if (!r) return null;
  assert.deepEqual(validerSeance({ titre: 'x', date: '2027-01-01', sport, blocs: r.blocs }), {});
  const e = (x) => `${x.distance_m ? `${x.distance_m}m` : `${x.duree_s}s`}${x.zone ? ` Z${x.zone}` : ''}`;
  return r.blocs.map((b) => (b.type === 'REPETITIONS' ? `${b.repetitions}x(${e(b.effort)}${b.recup ? ` / ${e(b.recup)}` : ''})`
    : `${{ ECHAUFFEMENT: 'E', RETOUR_CALME: 'R', CONTINU: 'C' }[b.type]} ${e(b.etape)}`)).join(' | ');
};

test('intervalles avec échauffement, récupération et retour au calme', () => {
  const attendu = 'E 900s Z2 | 5x(180s Z5 / 120s Z1) | R 600s Z1';
  for (const t of [
    '15 min échauffement, 5 x 3 min à 290 W, récup 2 min, 10 min retour au calme',
    "15' d'échauffement, 5×3' à 280-300 W (112-120 % FTP) r2', 10' retour au calme.",
    'échauffement 15 minutes 5 fois 3 minutes à fond récup 2 minutes retour au calme 10 minutes',
    'Échauffement :\n- 15 min\nCorps de séance :\n- 5 x 3 min Z5, R = 2 min\nRetour au calme :\n- 10 min',
  ]) assert.equal(court(t, 'VELO', { reglages: VELO }), attendu, t);
});

test('zones : watts, %, allures et bpm comparés aux seuils du profil, sinon les mots', () => {
  assert.equal(court('3 x 10 min à 240 W r5 min', 'VELO', { reglages: VELO }), '3x(600s Z4 / 300s Z1)');
  assert.equal(court('3 x 10 min à 85 % r5 min', 'VELO'), '3x(600s Z3 / 300s Z1)');
  assert.equal(court("5 x 1000 m à 4'15/km récup 1'30", 'CAP', { reglages: CAP }), '5x(1000m Z4 / 90s Z1)');
  assert.equal(court('4 x 6 min à 165 bpm r2 min', 'CAP', { reglages: { zones_fc: [120, 140, 155, 170, 190] } }), '4x(360s Z4 / 120s Z1)');
  assert.equal(court('10x400m allure 5 km récup 1min30 trot', 'CAP'), '10x(400m Z5 / 90s Z1)');
  assert.equal(blocsDepuisDescription('3x5 min à 240 W r2 min', { sport: 'VELO', reglages: VELO }).blocs[0].cible, 'POWER');
  const sans = blocsDepuisDescription('5 x 3 min à 250 W, récup 2 min', { sport: 'VELO' });
  assert.match(sans.suppositions.join(' '), /Seuil inconnu \(FTP\)/);
});

test('séries imbriquées, 30/30, alternances et pyramides', () => {
  assert.equal(court('2 séries de 10x30/30 à fond, récup 3 min entre les séries', 'CAP'), '10x(30s Z5 / 30s Z1) | C 180s Z1 | 10x(30s Z5 / 30s Z1)');
  assert.equal(court('2 x (6 x 200 m vite) r = 45 s, R = 3 min', 'CAP'), '6x(200m Z5 / 45s Z1) | C 180s Z1 | 6x(200m Z5 / 45s Z1)');
  assert.equal(court("2x12' en alternant 2' à 240 W et 1' à 280 W, r5'", 'VELO', { reglages: VELO }),
    'C 120s Z4 | 3x(60s Z5 / 120s Z4) | C 60s Z5 | C 300s Z1 | C 120s Z4 | 3x(60s Z5 / 120s Z4) | C 60s Z5');
  assert.equal(court('1-2-1 min vite, récup 1 min', 'CAP'), 'C 60s Z5 | C 60s Z1 | C 120s Z5 | C 60s Z1 | C 60s Z5');
  assert.equal(court('8x400m vite (200m trot)', 'CAP'), '8x(400m Z5 / 200m Z1)');
});

test('natation : mètres, CSS, récupération en secondes', () => {
  assert.equal(court('400 m échauffement, 10×100 m à CSS (~1\'52) r20", 200 m souple. ≈1,6 km.', 'NATATION'), 'E 400m Z2 | 10x(100m Z4 / 20s) | R 200m Z2');
  assert.equal(court('200 nl, 8x50 vite r15, 100 souple', 'NATATION'), 'E 200m Z2 | 8x(50m Z5 / 15s) | R 100m Z2');
});

test('durée totale : complète ce que le texte ne chiffre pas, et le dit', () => {
  assert.equal(court('Z2, avec 2x20 min tempo r5 min', 'VELO', { duree_s: 5400 }), 'E 1800s Z2 | 2x(1200s Z3 / 300s Z1) | R 600s Z1');
  assert.equal(court('1h30 en Z2 avec 2x20 min tempo r5 min', 'VELO'), 'E 1800s Z2 | 2x(1200s Z3 / 300s Z1) | R 600s Z1');
  assert.equal(court("Endurance, avec les 15 dernières minutes à allure course", 'CAP', { duree_s: 3600 }), 'E 2700s Z2 | C 900s Z3');
  assert.equal(court('', 'CAP', { titre: 'Fractionné 6 x 800 m' }), '6x(800m Z4 / 120s Z1)');
  const r = blocsDepuisDescription('10x400', { sport: 'CAP' });
  assert.ok(r.suppositions.some((s) => s.includes('400 m')) && r.suppositions.some((s) => s.includes('Récupération')));
});

test("rien n'est créé sans intervalles, en renfo, ni pour un texte déjà au format des étapes", () => {
  for (const [t, sport] of [['Footing 45 min facile', 'CAP'], ['Endurance 1h, boire toutes les 20 min', 'CAP'], ['', 'VELO'], [null, 'VELO'],
    ['- 10m Z2\n\nSérie 5x\n- 3m Z4\n- 2m Z1', 'CAP'], ['Squat 3x10', 'RENFO'], ['3x10 min', 'REPOS'], ['5x3 min '.repeat(500), 'CAP']]) assert.equal(court(t, sport), null, String(t));
});

test('les étapes et la description survivent à un aller-retour Intervals.icu', () => {
  const description = '15 min échauffement, 5 x 3 min à 250 W, récup 2 min';
  const { blocs } = blocsDepuisDescription(description, { sport: 'VELO' });
  const relu = texteVersContenu(contenuVersTexte({ sport: 'VELO', blocs, description }));
  assert.deepEqual(relu.blocs, blocs);
  assert.equal(relu.description, description);
  assert.deepEqual(resumeEtapes(blocs, 'VELO')[1], { nom: '5 fois', detail: '3 min en Z5, puis 2 min en Z1 de récupération' });
  assert.equal(dureeLisible(5400), '1 h 30');
});

test("import d'un plan : une séance décrite sans étapes les reçoit", () => {
  const plan = {
    seances: [{ id: 'a', sport: 'CAP', titre: 'Seuil', description: '15 min échauffement, 3 x 8 min au seuil r2 min' }, { id: 'b', sport: 'CAP', titre: 'Footing', duree_min: 40, description: 'Facile' }],
    blocs: [{ nom: 'B', semaines_travail: 1, semaine_type: [{ seance: 'a', jour: 1 }, { seance: 'b', jour: 3 }] }],
  };
  const lu = lirePlanClaude(JSON.stringify(plan), '2027-01-01', blocsDepuisDescription);
  assert.deepEqual(lu.erreurs, []);
  assert.deepEqual(lu.lues, ['Seuil']);
  assert.equal(lu.plan.seances[0].blocs.length, 2);
  assert.equal(lu.plan.seances[0].description, plan.seances[0].description);
  assert.equal(lu.plan.seances[1].blocs, null);
});
