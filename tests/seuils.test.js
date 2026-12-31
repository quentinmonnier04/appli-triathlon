// Seuils SV1 et SV2, zones, répartition et progression (lot LS : F-170 à F-175, D-83). Données inventées.
import { ajouterJours } from '../js/logique/dates.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PARAMS, nettoyerFc, fcSuitCadence, resumeSeuils, relationFc, intensiteCritique, limiteDerive, combiner, fcMaxRetenue,
  estimerSeuils, testsUtiles,
} from '../js/logique/seuils.js';
import {
  bornesCinqZones, lignesZones, tempsTroisZones, repartition, repartitionSemaines, evolutionSeuils, pointsEvolution, changementNet, intensiteAFcEgale,
  formaterIntensiteSport, plageIntensite,
} from '../js/logique/intensites.js';
import { entrainement, flux, hasard, PROFILS } from './reference/athlete-simule.js';

const JOUR = '2026-12-20';
const resumer = (seances) => seances.map(({ flux: f, ...s }) => ({ ...s, resume: resumeSeuils(f, s.sport) }));
const cache = new Map();
function estimation(sport, options = {}) {
  const cle = sport + JSON.stringify(options);
  if (!cache.has(cle)) {
    const { seances, p } = entrainement(sport, JOUR, options);
    const s = resumer(seances);
    cache.set(cle, { p, seances: s, e: estimerSeuils(s, sport, JOUR, options.fc === false ? null : p.fcMax) });
  }
  return cache.get(cle);
}

test('F-170 nettoyage de la FC : pics, valeurs impossibles et capteur figé écartés', () => {
  const fc = Array.from({ length: 60 }, (_, i) => 140 + (i % 3));
  fc[20] = 215; fc[30] = 0; fc[40] = null;
  const net = nettoyerFc(fc);
  assert.equal(net[20], null);
  assert.equal(net[30], null);
  assert.equal(net[10], fc[10]);
  assert.ok(nettoyerFc(Array(300).fill(150)).every((v) => v === null));
});

test('F-170 FC calée sur la cadence de course : écartée', () => {
  const cadence = Array.from({ length: 1200 }, (_, i) => 84 + (i % 2));
  assert.equal(fcSuitCadence(cadence.map((c) => 2 * c), cadence), true);
  assert.equal(fcSuitCadence(cadence.map((_, i) => 140 + (i % 5)), cadence), false);
  assert.equal(fcSuitCadence([150], null), false);
});

test('F-170 résumé : palier stable, dérive, pause non comptée comme effort', () => {
  const p = PROFILS.CAP;
  const r = resumeSeuils(flux(p, [[4500, 2.8]], hasard(1)), 'CAP');
  assert.ok(r.paliers.length > 10);
  assert.ok(Math.abs(r.paliers[0][0] - 2.8) < 0.05);
  assert.ok(r.derive.pct > 0 && r.derive.pct < 3);
  const f = flux(p, [[600, 4]], hasard(1));
  f.time = f.time.map((t) => (t >= 300 ? t + 120 : t)); // 2 min d'arrêt au milieu
  const avecPause = resumeSeuils(f, 'CAP');
  assert.ok(avecPause.efforts[480].x < 3.6);
  assert.equal(resumeSeuils({}, 'CAP'), null);
  assert.equal(resumeSeuils(f, 'RENFO'), null);
});

test('F-170 une descente ne fait pas un record', () => {
  const f = flux(PROFILS.CAP, [[600, 4]], hasard(1));
  f.altitude = f.distance.map((d) => 200 - 0.05 * d);
  assert.deepEqual(resumeSeuils(f, 'CAP').efforts, {});
});

test('F-171 relation FC et intensité : droite retrouvée malgré des points faux, refusée si trop groupée', () => {
  const pts = Array.from({ length: 40 }, (_, i) => [2.5 + i * 0.03, Math.round(40 + 34 * (2.5 + i * 0.03))]);
  pts[5][1] = 190; pts[25][1] = 100;
  const r = relationFc(pts, PARAMS.CAP);
  assert.ok(Math.abs(r.b - 34) < 1.5);
  assert.equal(relationFc(pts.map(([, f]) => [3, f]), PARAMS.CAP), null);
  assert.equal(relationFc(pts.slice(0, 5), PARAMS.CAP), null);
});

test('F-172 intensité critique retrouvée ; refusée si les efforts ne sont pas à fond', () => {
  const e = [180, 300, 720, 1200].map((duree) => ({ duree, x: 3.8 + 180 / duree }));
  const c = intensiteCritique(e, PARAMS.CAP);
  assert.ok(Math.abs(c.cv - 3.8) < 0.01 && Math.abs(c.reserve - 180) < 1);
  assert.equal(intensiteCritique(e.map((x) => ({ ...x, x: 3.5 })), PARAMS.CAP), null); // allure constante : réserve nulle
  assert.equal(intensiteCritique(e.slice(0, 2), PARAMS.CAP), null);
});

test('F-172 dérive : croisement, minimum, ou rien si contradictoire', () => {
  const d = (fc, pct) => ({ fc, pct });
  assert.equal(limiteDerive([d(135, 2), d(140, 3), d(152, 7)]).fc, 146);
  assert.equal(limiteDerive([d(135, 2), d(140, 3)]).type, 'minimum');
  assert.equal(limiteDerive([d(135, 8), d(150, 2)]), null);
  assert.equal(limiteDerive([d(130, 9), d(135, 8), d(150, 2), d(155, 1)]), null);
});

test('F-172 combinaison : marge plus large quand les indices se contredisent', () => {
  const accord = combiner([{ v: 100, s: 5 }, { v: 101, s: 5 }]);
  const conflit = combiner([{ v: 85, s: 5 }, { v: 115, s: 5 }]);
  assert.ok(Math.abs(accord.v - 100.5) < 0.01);
  assert.ok(accord.s >= 4 && conflit.s > 2 * accord.s);
  assert.equal(combiner([]), null);
});

test('F-172 FC max : profil, sauf si elle a été dépassée deux fois', () => {
  const s = (...h) => h.map((fc_haute) => ({ resume: { fc_haute } }));
  assert.deepEqual(fcMaxRetenue(s(180, 175), 188), { fc: 188, source: 'profil' });
  assert.deepEqual(fcMaxRetenue(s(210, 180), 188), { fc: 188, source: 'profil' }); // une seule valeur : sans doute une erreur
  assert.deepEqual(fcMaxRetenue(s(193, 191), 188), { fc: 191, source: 'observee' });
  assert.equal(fcMaxRetenue([], null), null);
});

for (const sport of ['CAP', 'VELO', 'NATATION']) {
  for (const options of [{}, { tests: false }, { fc: false }]) {
    test(`F-172 ${sport} ${JSON.stringify(options)} : les vrais seuils sont dans la marge`, () => {
      const { e, p } = estimation(sport, options);
      for (const k of ['sv1', 'sv2']) {
        assert.ok(Math.abs(e[k].x - p[k]) <= e[k].marge_x, `${k} : ${e[k].x} +/- ${e[k].marge_x}, vrai ${p[k]}`);
        if (e[k].fc) assert.ok(Math.abs(e[k].fc - (p.a + p.b * p[k])) <= e[k].marge_fc, `${k} : ${e[k].fc} bpm`);
      }
      assert.ok(e.sv1.x < e.sv2.x);
    });
  }
}

test('F-172 confiance : bonne avec des efforts à fond, faible sans, marge plus large', () => {
  const avec = estimation('CAP').e;
  const sans = estimation('CAP', { tests: false }).e;
  assert.equal(avec.sv2.confiance, 'bonne');
  assert.equal(sans.sv2.confiance, 'faible');
  assert.ok(sans.sv2.marge_x > avec.sv2.marge_x);
  assert.deepEqual(testsUtiles(avec), ['derive']);
  assert.ok(testsUtiles(sans).includes('contre_la_montre'));
  assert.equal(estimation('CAP', { fc: false }).e.sv2.confiance, 'faible'); // sans FC, effort à fond invérifiable
});

test('F-172 sans séance récente : pas d\'estimation inventée', () => {
  const { seances } = estimation('CAP');
  assert.equal(estimerSeuils([], 'CAP', JOUR).sv2, null);
  assert.equal(estimerSeuils(seances, 'CAP', '2027-06-01', 188).sv2, null);
});

test('F-173 cinq zones : bornes croissantes, SV1 et SV2 aux limites Z2/Z3 et Z3/Z4', () => {
  for (const sport of ['CAP', 'VELO', 'NATATION']) {
    const { e } = estimation(sport);
    const b = bornesCinqZones(e);
    for (const l of [b.fc, b.x]) assert.ok(l.every((v, i) => !i || v > l[i - 1]));
    assert.equal(b.fc[1], e.sv1.fc);
    assert.equal(b.x[2], e.sv2.x);
  }
  const e = { sport: 'VELO', grandeur: 'puissance', fcMax: { fc: 184 }, sv1: { x: 170, fc: 140 }, sv2: { x: 250, fc: 166 } };
  const l = lignesZones(e);
  assert.deepEqual(l.map((z) => z.fc), ['jusqu\'à 126 bpm', '127 à 140 bpm', '141 à 166 bpm', '167 à 175 bpm', 'plus de 175 bpm']);
  assert.equal(l[1].intensite, '136 à 170 W');
  assert.equal(formaterIntensiteSport(4, 'CAP'), '4:10 /km');
  assert.equal(plageIntensite(4, 0.2, 'CAP'), '4:23 à 3:58 /km');
});

test('F-174 temps dans les 3 zones : FC d\'abord, allure en natation', () => {
  const resume = { histo_fc: { 120: 600, 150: 60, 170: 30 }, histo_x: { 45: 100, 52: 50, 60: 10 } };
  const seuils = { sv1: { fc: 140, x: 1 }, sv2: { fc: 160, x: 1.1 } };
  assert.deepEqual(tempsTroisZones(resume, { sport: 'CAP', ...seuils }), [600, 60, 30]);
  assert.deepEqual(tempsTroisZones(resume, { sport: 'NATATION', ...seuils }), [100, 50, 10]);
  assert.equal(tempsTroisZones({ histo_fc: {}, histo_x: {} }, { sport: 'CAP', ...seuils }), null);
});

test('F-174 formes de répartition et indice de polarisation', () => {
  assert.deepEqual(repartition([80, 5, 15]).forme, 'polarise');
  assert.equal(repartition([80, 20, 20 / 3]).forme, 'pyramidal');
  assert.equal(repartition([68, 6, 26]).indice, 2.47); // log10(0,68 / 0,06 x 0,26 x 100)
  assert.equal(repartition([40, 50, 10]).forme, 'seuil');
  assert.equal(repartition([98, 2, 0]).forme, 'facile');
  assert.equal(repartition([98, 2, 0]).indice, 0);
  assert.equal(repartition([30, 10, 60]).indice, null);
  assert.equal(repartition([0, 0, 0]), null);
});

test('F-174 semaines : 12 semaines du lundi, séances sans donnée comptées à part', () => {
  const { e, seances } = estimation('CAP');
  const r = repartitionSemaines([...seances, { date: JOUR, sport: 'CAP', resume: null }, { date: JOUR, sport: 'RENFO', resume: null }], { CAP: e }, JOUR);
  assert.equal(r.semaines.length, 12);
  assert.equal(r.semaines[11].lundi, '2026-12-14');
  assert.equal(r.nonClassees, 1);
  assert.ok(r.semaines.slice(1).every((w) => w.nb >= 3));
});

test('F-175 progression : seuils et allure à FC égale montent quand l\'athlète progresse', () => {
  const avant = entrainement('CAP', '2026-09-20', { facteur: 0.92 }).seances;
  const apres = entrainement('CAP', JOUR).seances;
  const s = resumer([...avant, ...apres]);
  const evolution = evolutionSeuils(s, 'CAP', JOUR, 188);
  assert.ok(evolution.length >= 3);
  assert.ok(evolution.at(-1).sv2.x > evolution[0].sv2.x * 1.04);
  const e = estimerSeuils(s, 'CAP', JOUR, 188);
  const egale = intensiteAFcEgale(s, 'CAP', e.relation, e.sv1.fc);
  assert.ok(egale.at(-1).x > egale[0].x * 1.04);
});

test('F-175, D-85 évolution : unité choisie, dates incomplètes écartées, changement net seulement hors des marges', () => {
  const p = (date, x1, x2, m) => ({ date, sv1: { x: x1, marge_x: m, fc: 150, marge_fc: 6 }, sv2: { x: x2, marge_x: m, fc: 170, marge_fc: 6 } });
  const evolution = [p('2025-01-01', 3, 3.6, 0.1), { date: '2025-02-01', sv1: { x: null, fc: 151, marge_fc: 6 }, sv2: { x: null, fc: 171, marge_fc: 6 } }, p('2026-01-01', 3.3, 4, 0.1)];
  assert.deepEqual(pointsEvolution(evolution, 'x').map((q) => q.jour), ['2025-01-01', '2026-01-01']);
  assert.equal(pointsEvolution(evolution, 'fc').length, 3);
  assert.equal(changementNet(pointsEvolution(evolution, 'x')), true);
  assert.equal(changementNet(pointsEvolution(evolution, 'fc')), false);
  assert.equal(changementNet([]), false);
});

test('D-85 : lire tout l\'historique ne change pas l\'estimation du jour, et l\'évolution garde 40 points au plus', () => {
  const recent = resumer(entrainement('CAP', JOUR).seances);
  // Le même cycle d'entraînement répété pendant 8 ans ; FC max plus haute à l'époque.
  const anciens = (fcHaute) => Array.from({ length: 30 }, (_, k) => recent.map((x) => ({
    ...x, date: ajouterJours(x.date, -100 * (k + 1)), resume: { ...x.resume, fc_haute: fcHaute ?? x.resume.fc_haute },
  }))).flat();
  const plusUnAn = anciens(205).filter((x) => x.date <= ajouterJours(JOUR, -365));
  assert.deepEqual(estimerSeuils([...recent, ...plusUnAn], 'CAP', JOUR, 188), estimerSeuils(recent, 'CAP', JOUR, 188));
  const evolution = evolutionSeuils([...recent, ...anciens()], 'CAP', JOUR, 188);
  assert.ok(evolution.length > 25 && evolution.length <= 40, String(evolution.length));
  assert.equal(evolution.at(-1).date, JOUR);
  assert.deepEqual(evolutionSeuils([], 'CAP', JOUR), []);
});
