// Courbes de performance (lots LA et LP : F-105, F-110 à F-114, ENF-24) : réponses d'Intervals.icu simulées.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  codeCourbe, periodeValide, pointsAuxDurees, tempsAuxDistances, activiteDuRecord, debutPeriode,
} from '../js/logique/performances.js';
import { convertirRecords } from '../js/api/performances.js';
import { distancesAChercher } from '../js/logique/analyse.js';

test('codes de période de l\'API (description de power-curves)', () => {
  assert.equal(codeCourbe('42j', '2026-11-26'), '42d');
  assert.equal(codeCourbe('90j', '2026-11-26'), '90d');
  assert.equal(codeCourbe('annee', '2026-11-26'), 'r.2026-01-01.2026-11-26');
  assert.equal(codeCourbe('tout', '2026-11-26'), 'all');
  assert.equal(periodeValide('<b>'), '42j');
  assert.equal(periodeValide('tout'), 'tout');
  assert.equal(debutPeriode('42j', '2026-11-26'), '2026-10-16');
  assert.equal(debutPeriode('tout', '2026-11-26'), null);
});

test('puissance : points aux durées demandées, durée exacte ou juste au-delà, records absents ignorés', () => {
  const courbe = { secs: [1, 2, 5, 15, 30, 60, 330, 1200], values: [900, 850, 700, 520, 450, 380, 300, 260], activity_id: ['a1', 'a1', 'a2', 'a2', 'a2', 'a3', 'a3', 'a4'] };
  const p = pointsAuxDurees(courbe, [1, 5, 300, 1200, 3600]);
  assert.deepEqual(p.map((x) => [x.duree, x.valeur, x.activite_id]), [[1, 900, 'a1'], [5, 700, 'a2'], [300, 300, 'a3'], [1200, 260, 'a4']]);
  assert.deepEqual(pointsAuxDurees({ secs: [1, 600], values: [800, 250] }, [60]), []); // 600 s est trop loin de 60 s
  assert.deepEqual(pointsAuxDurees(null, [1]), []);
});

test('allure : temps aux distances (à 1 % près), temps invraisemblables écartés', () => {
  const courbe = { distance: [400, 1000, 4990, 10000], values: [88, 238, 1290, 2700], activity_id: ['r1', 'r1', 'r2', 'r3'], start_index: [10, 5, 0, 0], end_index: [98, 243, 1290, 2700] };
  const t = tempsAuxDistances(courbe, [400, 1000, 5000, 21097]);
  assert.deepEqual(t.map((x) => [x.distance, x.temps_s, x.activite_id, x.debut_i]), [[400, 88, 'r1', 10], [1000, 238, 'r1', 5], [5000, 1290, 'r2', 0]]);
  // Une valeur qui serait une vitesse (m/s) et non un temps est écartée.
  assert.deepEqual(tempsAuxDistances({ distance: [1000], values: [4] }, [1000]), []);
});

test('records datés avec la table des activités ; poids du jour pour les W/kg', () => {
  const reponse = {
    list: [{ secs: [1, 5], values: [880, 690], activity_id: ['i1', 'i2'], weight: 70.5 }],
    activities: { i1: { id: 'i1', start_date_local: '2026-10-02T08:00:00', name: 'Sortie A' }, i2: { id: 'i2', start_date_local: '2026-11-12T17:30:00', name: 'Sortie B' } },
  };
  const r = convertirRecords(reponse, 'puissance', 'VELO');
  assert.equal(r.poids_kg, 70.5);
  assert.deepEqual(r.records.map((x) => [x.duree, x.valeur, x.date, x.titre]), [[1, 880, '2026-10-02', 'Sortie A'], [5, 690, '2026-11-12', 'Sortie B']]);
  assert.deepEqual(convertirRecords(null, 'allure', 'CAP'), { records: [], poids_kg: null });
  assert.deepEqual(activiteDuRecord({}, 'x'), { date: null, titre: null });
});

test('distances cherchées dans une séance, limitées à la distance parcourue', () => {
  assert.deepEqual(distancesAChercher({ sport: 'CAP', distance_m: 10020 }), [400, 1000, 5000, 10000]);
  assert.deepEqual(distancesAChercher({ sport: 'NATATION', distance_m: 1500 }), [100, 200, 400, 1000, 1500]);
  assert.deepEqual(distancesAChercher({ sport: 'VELO', distance_m: 40000 }), []);
  assert.deepEqual(distancesAChercher({ sport: 'CAP', distance_m: null }), []);
});

import { courbeDeLActivite, pointsCourbe, echelleLog, reperesCourbe } from '../js/logique/performances.js';
import { barresHistogramme } from '../js/logique/analyse.js';

test('courbe de la séance (activity-power-curves) et de la période', () => {
  const rep = { secs: [1, 5, 60], curves: [{ id: 'i1', watts: [700, 500, 300] }, { id: 'i2', watts: [900, 0, 350] }] };
  assert.deepEqual(courbeDeLActivite(rep, 'i2'), [{ x: 1, y: 900 }, { x: 60, y: 350 }]);
  assert.deepEqual(courbeDeLActivite(rep, 'i9'), []);
  assert.deepEqual(pointsCourbe({ secs: [1, 5], values: [800, 0] }, 'puissance'), [{ x: 1, y: 800 }]);
  // allure : temps (s) -> vitesse (m/s) pour dessiner
  assert.deepEqual(pointsCourbe({ distance: [400, 1000], values: [80, 250] }, 'allure'), [{ x: 400, y: 5 }, { x: 1000, y: 4 }]);
});

test('échelle logarithmique et repères', () => {
  const x = echelleLog(1, 100, 0, 200);
  assert.equal(x(1), 0);
  assert.equal(Math.round(x(10)), 100);
  assert.equal(x(100), 200);
  assert.deepEqual(reperesCourbe(1, 4000, 'puissance'), [1, 5, 15, 60, 300, 1200, 3600]);
  assert.deepEqual(reperesCourbe(200, 12000, 'allure'), [400, 1000, 5000, 10000]);
});

test('histogramme : tranches triées, vides des bords retirées, pourcentages', () => {
  const b = barresHistogramme([{ start: 50, secs: 0 }, { start: 100, secs: 300, movingSecs: 240 }, { start: 75, secs: 60 }, { start: 125, secs: 0 }], 25);
  assert.deepEqual(b.map((x) => [x.debut, x.fin, x.secs]), [[75, 100, 60], [100, 125, 240]]);
  assert.equal(Math.round(b[1].pct), 80);
  assert.deepEqual(barresHistogramme(null, 25), []);
});

import { formaterWkg, serieEftp } from '../js/logique/performances.js';

test('W/kg : deux décimales, rien sans poids', () => {
  assert.equal(formaterWkg(350, 70), '5');
  assert.equal(formaterWkg(320, 72.5), '4,41');
  assert.equal(formaterWkg(300, null), null);
  assert.equal(formaterWkg(null, 70), null);
});

test('eFTP : série d\'un sport, jours sans valeur retirés, ordre chronologique', () => {
  const w = [
    { id: '2026-11-02', sportInfo: [{ type: 'Ride', eftp: 252 }, { type: 'Run', eftp: 310 }] },
    { id: '2026-11-01', sportInfo: [{ type: 'Ride', eftp: 250.4 }] },
    { id: '2026-11-03', sportInfo: [] },
    { id: '2026-11-04' },
  ];
  assert.deepEqual(serieEftp(w, 'Ride'), [{ date: '2026-11-01', eftp: 250.4 }, { date: '2026-11-02', eftp: 252 }]);
  assert.deepEqual(serieEftp(w, 'Run'), [{ date: '2026-11-02', eftp: 310 }]);
  assert.deepEqual(serieEftp(null, 'Ride'), []);
});

import { resumeEftp } from '../js/logique/performances.js';
test('résumé de l\'eFTP', () => {
  assert.deepEqual(resumeEftp([{ date: '2026-01-01', eftp: 240.4 }, { date: '2026-06-01', eftp: 262 }, { date: '2026-11-26', eftp: 255.6 }]),
    { actuel: 256, debut: 240, ecart: 16, depuis: '2026-01-01', max: 262 });
  assert.equal(resumeEftp([]), null);
});

import { valeurCourbe, meilleureCourbe, comparerEfforts, fusionnerRecords } from '../js/logique/performances.js';
test('records d\'avant les 12 derniers mois : période qui s\'arrête la veille des séances calculées par l\'appli (D-57)', () => {
  assert.equal(codeCourbe('avant12mois', '2026-12-21'), 'r.2000-01-01.2025-12-21');
});
test('séance comparée au record all time, en puissance', () => {
  const record = [{ x: 60, y: 450 }, { x: 300, y: 305 }];
  const liste = [{ duree: 60, moyenne: 380 }, { duree: 300, moyenne: 310.2 }, { duree: 1200, moyenne: 250 }];
  assert.deepEqual(comparerEfforts(liste, record, 'puissance').map((e) => [e.record, e.est_record]),
    [[450, false], [310, true], [null, false]]); // sans courbe à cette durée : pas de faux record
});
test('séance comparée au record en course et natation : le plus petit temps gagne', () => {
  const r = comparerEfforts([{ distance: 1000, temps_s: 240 }, { distance: 5000, temps_s: 1200 }],
    [{ x: 1000, y: 1000 / 230 }, { x: 4990, y: 4990 / 1250 }], 'allure');
  assert.deepEqual(r.map((e) => [e.record, e.est_record]), [[230, false], [1200, true]]);
});
test('records réunis : 12 derniers mois et années d\'avant', () => {
  assert.deepEqual(fusionnerRecords([{ duree: 60, valeur: 400 }, { duree: 300, valeur: 300 }], [{ duree: 5, valeur: 800 }, { duree: 60, valeur: 420 }, { duree: 300, valeur: 290 }]).map((r) => [r.duree, r.valeur]),
    [[5, 800], [60, 420], [300, 300]]);
  assert.deepEqual(fusionnerRecords([{ distance: 1000, temps_s: 230 }], [{ distance: 1000, temps_s: 225 }]).map((r) => r.temps_s), [225]);
  assert.equal(valeurCourbe([{ x: 600, y: 250 }], 60, 'puissance'), null);
  assert.deepEqual(meilleureCourbe([{ x: 60, y: 400 }], [{ x: 59, y: 500 }, { x: 60, y: 420 }, { x: 300, y: 280 }], [60, 300, 1200], 'puissance'), [{ x: 60, y: 420 }, { x: 300, y: 280 }]);
  // 800 m absent de la courbe des années d'avant : écarté ; 2 000 m, jamais couru avant : gardé.
  assert.deepEqual(meilleureCourbe([{ x: 400, y: 3 }, { x: 800, y: 3 }, { x: 2000, y: 3 }], [{ x: 400, y: 4 }, { x: 1000, y: 4 }], [400, 800, 1000, 2000], 'allure').map((p) => p.x), [400, 1000, 2000]);
});
