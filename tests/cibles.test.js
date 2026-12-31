// Cibles chiffrées des zones, selon le sport (F-176). Séances et seuils inventés.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cibleZone, graduationsZones, lireCadence, niveauAllure, seuilManquant } from '../js/logique/cibles.js';
import { blocsVersTexte, texteVersBlocs, contenuVersTexte, texteVersContenu, validerSeance, resumeEtapes } from '../js/logique/seance.js';
import { blocsDepuisDescription } from '../js/logique/description-seance.js';
import { ajusterGrille } from '../js/logique/progression.js';
import { lirePlanClaude } from '../js/logique/import-plan.js';

const FC = [130, 144, 155, 165, 170, 176, 185];
const VELO = { ftp_w: 250, zones_puissance: [55, 75, 90, 105, 120, 150, 999], zones_fc: FC };
const NAT = { allure_seuil_ms: 1, zones_allure: [77.5, 87.7, 94.3, 100, 103.4, 111.5, 999] }; // CSS 1:40
const CAP = { ...NAT, allure_seuil_ms: 4, zones_fc: FC };

test('F-176 zone chiffrée selon le sport, avec les bpm quand la montre suit la FC', () => {
  assert.equal(cibleZone(1, 'POWER', 'VELO', VELO), 'moins de 138 W');
  assert.equal(cibleZone(4, 'POWER', 'VELO', VELO), '225 à 263 W');
  assert.equal(cibleZone(2, 'HR', 'VELO', VELO), '138 à 188 W, 131 à 144 bpm');
  assert.equal(cibleZone(1, 'HR', 'VELO', VELO), 'moins de 138 W, moins de 131 bpm');
  assert.equal(cibleZone(4, 'PACE', 'NATATION', NAT), '1:40 à 1:46 /100 m');
  assert.equal(cibleZone(2, 'HR', 'CAP', CAP), '4:45 à 5:23 /km, 131 à 144 bpm');
  assert.equal(cibleZone(3, 'HR', 'AUTRE', VELO), '145 à 155 bpm');
  assert.equal(cibleZone(5, 'POWER', 'VELO', { ftp_w: 200, zones_puissance: [55, 75, 90, 105, 999] }), 'plus de 210 W');
  // Rien d'inventé quand le profil est incomplet.
  assert.equal(cibleZone(4, 'POWER', 'VELO', { ...VELO, ftp_w: null }), '');
  assert.equal(cibleZone(4, 'HR', 'VELO', null), '');
  assert.equal(cibleZone(null, 'HR', 'VELO', VELO), '');
  assert.deepEqual([seuilManquant('VELO', {}), seuilManquant('VELO', VELO), seuilManquant('NATATION', null), seuilManquant('RENFO', null)], ['ta FTP', null, 'ta CSS', null]);
});

test('F-176 cadence : saisie, contrôle, texte envoyé et relu', () => {
  assert.deepEqual([lireCadence('90'), lireCadence(' 95 tr/min'), lireCadence('')], [90, 95, null]);
  for (const t of ['9', '200', 'vite']) assert.ok(Number.isNaN(lireCadence(t)), t);
  const blocs = [
    { type: 'ECHAUFFEMENT', cible: 'HR', etape: { duree_s: 900, zone: 2, cadence: 90 } },
    { type: 'REPETITIONS', cible: 'POWER', repetitions: 5, effort: { duree_s: 240, zone: 4, cadence: 60 }, recup: { duree_s: 120, zone: 1 } },
    { type: 'CONTINU', cible: 'HR', etape: { duree_s: 600, zone: null, cadence: 100 } },
  ];
  const texte = blocsVersTexte(blocs, 'VELO');
  assert.match(texte, /- 15m Z2 HR 90rpm\n\nSérie 5x\n- 4m Z4 60rpm\n- Récup 2m Z1\n/);
  assert.deepEqual(texteVersBlocs(texte), blocs);
  assert.doesNotMatch(blocsVersTexte(blocs, 'CAP'), /rpm/);
  assert.equal(resumeEtapes(blocs, 'VELO', VELO)[1].detail, '4 min en Z4 (225 à 263 W, 60 tr/min), puis récupération : 2 min en Z1 (moins de 138 W)');
  const mauvais = [{ type: 'CONTINU', cible: 'HR', etape: { duree_s: 600, zone: 2, cadence: NaN } }];
  assert.match(validerSeance({ titre: 'x', date: '2027-01-01', sport: 'VELO', blocs: mauvais })['blocs.0'], /Cadence/);
});

test('F-176 cadence lue dans la description, vélo seulement', () => {
  const lire = (t, sport = 'VELO', reglages = VELO) => blocsDepuisDescription(t, { sport, reglages }).blocs;
  const b = lire("15' échauffement cadence 90, 4 x 5 min à 230 W à 55-65 tr/min, récup 3 min, 10 min retour au calme");
  assert.deepEqual(b.map((x) => (x.effort ?? x.etape).cadence), [90, 60, undefined]);
  assert.equal(b[1].recup.cadence, undefined);
  assert.equal(b[1].effort.duree_s, 300);
  assert.equal(lire('20 min échauffement, 6x1min Z5 velocite 110 rpm r2min')[1].effort.cadence, 110);
  assert.equal(lire('15 min échauffement, 5 x 3 min Z4 cadence 180, récup 1 min', 'CAP', CAP)[1].effort.cadence, undefined);
  const s = { sport: 'VELO', blocs: b, description: 'cadence 60 en force' };
  assert.deepEqual(texteVersContenu(contenuVersTexte(s)), { blocs: b, description: s.description });
});

test('F-176 la cadence suit la séance dans un plan', () => {
  const seances = [{ id: 'a', sport: 'VELO', titre: 'Force', blocs: [{ type: 'ECHAUFFEMENT', cible: 'HR', etape: { duree_s: 900, zone: 2, cadence: 90 } }, { type: 'REPETITIONS', cible: 'HR', repetitions: 4, effort: { duree_s: 300, zone: 4, cadence: 60 }, recup: { duree_s: 120, zone: 1 } }] }];
  for (const mode of ['VOLUME', 'MIXTE']) {
    const [r] = ajusterGrille(seances, { VELO: 3600 }, mode, {});
    assert.equal(r.blocs.find((x) => x.type === 'ECHAUFFEMENT').etape.cadence, 90, mode);
    assert.equal(r.blocs.find((x) => x.effort).effort.cadence, 60, mode);
  }
});

test('F-176 cadence dans un plan importé', () => {
  const plan = (cadence) => lirePlanClaude(JSON.stringify({
    seances: [{ id: 'a', sport: 'VELO', titre: 'Endurance', etapes: [{ type: 'CONTINU', duree_min: 60, zone: 2, cadence }] }],
    blocs: [{ nom: 'B', semaines_travail: 1, semaine_type: [{ seance: 'a', jour: 1 }] }],
  }), '2027-01-01');
  assert.equal(plan(90).plan.seances[0].blocs[0].etape.cadence, 90);
  assert.equal(plan(undefined).plan.seances[0].blocs[0].etape.cadence, undefined);
  assert.equal(plan(300).plan, null);
});

test('F-176 axe du graphique gradué selon le sport', () => {
  assert.deepEqual(graduationsZones('CAP', CAP), { unite: 'min/km', valeurs: ['5:23', '4:45', '4:25', '4:10', '4:02'] });
  assert.deepEqual(graduationsZones('NATATION', NAT), { unite: 'min/100 m', valeurs: ['2:09', '1:54', '1:46', '1:40', '1:37'] });
  assert.deepEqual(graduationsZones('VELO', VELO), { unite: 'W', valeurs: ['138', '188', '225', '263', '300'] });
  assert.equal(graduationsZones('VELO', { ...VELO, zones_puissance: [55, 75, 90, 105, 999] }).valeurs[4], '');
  assert.deepEqual([graduationsZones('VELO', {}), graduationsZones('CAP', undefined), graduationsZones('AUTRE', CAP)], [null, null, null]);
  // Une allure exacte se place entre les deux limites de sa zone (Z4 : 4:25 à 4:10).
  const n = niveauAllure(257, CAP);
  assert.ok(n > 0.6 && n < 0.8, String(n));
  assert.equal(niveauAllure(180, CAP), 1);
  assert.equal(niveauAllure(257, null), null);
});
