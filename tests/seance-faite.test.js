// Séance déjà faite, saisie à la main (F-165, D-65). Données inventées.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  separerExercices, assemblerDescription, dureeFaite_s, validerSeanceFaite, versActivite, champsACompleter, rapprocher, externalIdFaite,
  versModification, versEditeur, champsNonGardes,
} from '../js/logique/seance-faite.js';
import { convertirActivite, versRessenti } from '../js/api/activites.js';

const bloc = {
  type: 'EXERCICES', nom: 'Jambes', tours: 1, repos_tours_s: null,
  exercices: [{ nom: 'Squat', series: 4, repetitions: 10, duree_s: null, charge_kg: 60, repos_s: 90, par_cote: false }],
};
const seance = { date: '2026-12-20', heure: null, sport: 'RENFO', titre: 'Muscu', blocs: [bloc], rpe: 7, duree_reelle_s: 3600, commentaire: 'Bonnes sensations\n\nÀ refaire' };

test('exercices et commentaire : aller-retour dans la description', () => {
  const texte = assemblerDescription([bloc, bloc], seance.commentaire);
  assert.deepEqual(separerExercices(texte), { blocs: [bloc, bloc], commentaire: seance.commentaire });
  assert.deepEqual(separerExercices('Sortie tranquille'), { blocs: null, commentaire: 'Sortie tranquille' });
  assert.deepEqual(separerExercices(null), { blocs: null, commentaire: null });
  assert.deepEqual(separerExercices(assemblerDescription([bloc], '')), { blocs: [bloc], commentaire: null });
});

test('durée : saisie, sinon estimée pour des exercices', () => {
  assert.equal(dureeFaite_s(seance), 3600);
  assert.equal(dureeFaite_s({ ...seance, duree_reelle_s: null }), 480); // 4 x (10 x 3 s + 90 s)
  assert.equal(dureeFaite_s({ sport: 'CAP', blocs: [], duree_s: 1800 }), 1800);
});

test('contrôles : pas de futur, durée obligatoire', () => {
  assert.deepEqual(validerSeanceFaite(seance, '2026-12-20'), {});
  assert.ok(validerSeanceFaite(seance, '2026-12-19').date);
  assert.ok(validerSeanceFaite({ date: '2026-12-20', sport: 'VELO', blocs: [], duree_s: null }, '2026-12-20').duree);
  assert.ok(validerSeanceFaite({ ...seance, rpe: 11 }, '2026-12-20').rpe);
});

test('corps envoyé et relecture en activité', () => {
  const externalId = externalIdFaite(seance.date, () => 0.5);
  const corps = versActivite(seance, { externalId, prevueId: '42' });
  assert.equal(corps.type, 'WeightTraining');
  assert.equal(corps.start_date_local, '2026-12-20T00:00:00');
  assert.equal(corps.moving_time, 3600);
  assert.equal(corps.paired_event_id, 42);
  assert.equal(corps.icu_rpe, 7);
  const a = convertirActivite({ id: 'i5', ...corps });
  assert.equal(a.heure, null);
  assert.equal(a.seance_prevue_id, '42');
  assert.equal(a.saisie_main, true);
  assert.deepEqual(a.blocs, [bloc]);
  // Modifier le commentaire garde les exercices (F-61).
  assert.deepEqual(separerExercices(versRessenti({ rpe: 8, commentaire: 'Dur', blocs: a.blocs }).description), { blocs: [bloc], commentaire: 'Dur' });
  assert.equal(convertirActivite({ id: 'i6', external_id: 'suunto-1' }).saisie_main, false);
});

test('champs ignorés à la création : renvoyés par une modification', () => {
  const corps = { description: 'x', icu_rpe: 7, paired_event_id: 42, name: 'Muscu' };
  assert.equal(champsACompleter(corps, { ...corps, id: 'i5' }), null);
  assert.deepEqual(champsACompleter(corps, { id: 'i5', description: 'x' }), { icu_rpe: 7, paired_event_id: 42 });
});

test('séance prévue marquée faite', () => {
  const liee = { seance_prevue_id: '42', date: '2026-12-22', sport: 'VELO' };
  assert.deepEqual([...rapprocher([{ id: '42', date: '2026-12-21', sport: 'CAP' }, { id: '43', date: '2026-12-22', sport: 'VELO' }], [liee])], [['42', liee]]);
});

test('sans lien : même jour et même sport, la plus proche, une activité par séance (D-82)', () => {
  const p = (id, x = {}) => ({ id, date: '2026-12-21', sport: 'VELO', duree_s: 3600, heure: null, ...x });
  const a = (id, x = {}) => ({ id, date: '2026-12-21', sport: 'VELO', duree_s: 3600, heure: '18:00', seance_prevue_id: null, ...x });
  const ids = (prevues, activites) => [...rapprocher(prevues, activites)].map(([k, v]) => [k, v.id]).sort();
  assert.deepEqual(ids([p('1')], [a('x')]), [['1', 'x']]);
  assert.deepEqual(ids([p('1')], [a('x', { date: '2026-12-22' }), a('y', { sport: 'CAP' })]), []);
  assert.deepEqual(ids([p('1'), p('2', { duree_s: 7200 })], [a('long', { duree_s: 7000 }), a('court', { duree_s: 3500 })]), [['1', 'court'], ['2', 'long']]);
  assert.deepEqual(ids([p('1', { heure: '07:00' }), p('2', { heure: '18:30' })], [a('x')]), [['2', 'x']]);
  assert.deepEqual(ids([p('1', { duree_s: 10800 })], [a('trajet', { duree_s: 900 })]), []); // trop court
  assert.deepEqual(ids([p('1', { duree_s: null })], [a('x')]), [['1', 'x']]);
  assert.deepEqual(ids([p('1', { objectif: true }), p('2', { sport: 'REPOS' })], [a('x'), a('y', { sport: 'REPOS' })]), []);
  assert.deepEqual(ids([p('1')], [a('x', { seance_prevue_id: '99' })]), []); // déjà liée à une autre séance
});

test('modifier une séance faite : seuls les champs changés partent (D-77)', () => {
  const a = convertirActivite({
    id: 'i7', start_date_local: '2026-12-20T12:00:30', type: 'OpenWaterSwim', name: 'Natation', moving_time: 2712, distance: 1500.4,
    description: 'Bien', icu_rpe: 5, source: 'MANUAL',
  });
  assert.equal(a.modifiable, true);
  const s = versEditeur(a);
  assert.deepEqual(versModification(s, a), {});
  assert.deepEqual(versModification({ ...s, distance_m: 1800 }, a), { distance: 1800 });
  assert.deepEqual(versModification({ ...s, distance_m: null, rpe: null, duree_s: 3000 }, a), { moving_time: 3000, elapsed_time: 3000, distance: null, icu_rpe: null });
  const muscu = convertirActivite({ id: 'i8', ...versActivite(seance, { externalId: 'faite-x' }) });
  assert.deepEqual(versModification(versEditeur(muscu), muscu), {});
  assert.equal(convertirActivite({ id: 'i9', source: 'SUUNTO' }).modifiable, false);
});

test('champs non gardés par le serveur : nommés', () => {
  assert.deepEqual(champsNonGardes({ distance: 1800, name: 'A' }, { distance: 1800.2, name: 'A' }), []);
  assert.deepEqual(champsNonGardes({ distance: 1800, icu_rpe: null }, { distance: 1500 }), ['la distance']);
});
