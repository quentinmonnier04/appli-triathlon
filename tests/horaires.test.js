// Tests des indisponibilités choisies au doigt (F-158). Données inventées.
process.env.TZ = 'Europe/Paris';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  basculerDates, changerDates, changerHeures, changerPareil, datesEntre, estPris, heuresDuGeste, heureTouchee, joursConcernes, saisieDepuis, saisieVide, suitesDeDates, validerSaisie,
} from '../js/logique/horaires.js';
import { occupationsDuJour } from '../js/logique/disponibilites.js';

test('dates : glissement dans les deux sens, passage à l\'heure d\'été, groupe entier', () => {
  assert.deepEqual(datesEntre('2027-03-29', '2027-03-27'), ['2027-03-27', '2027-03-28', '2027-03-29']);
  assert.deepEqual(changerDates(['2027-01-05'], ['2027-01-04', '2027-01-05'], true), ['2027-01-04', '2027-01-05']);
  assert.deepEqual(basculerDates(['2027-01-04'], ['2027-01-04', '2027-01-05']), ['2027-01-04', '2027-01-05']);
  assert.deepEqual(basculerDates(['2027-01-04', '2027-01-05'], ['2027-01-04', '2027-01-05']), []);
  assert.deepEqual(suitesDeDates(['2027-02-01', '2027-01-31', '2027-02-03']), [{ du: '2027-01-31', au: '2027-02-01' }, { du: '2027-02-03', au: '2027-02-03' }]);
});

test('heures : geste arrondi à la demi-heure, ajout réuni, retrait au milieu', () => {
  assert.deepEqual(heuresDuGeste(545, 1015), [540, 1020]);
  assert.deepEqual(heuresDuGeste(1015, 545), [540, 1020]);
  assert.deepEqual(heuresDuGeste(1439, 1439), [1410, 1440]);
  assert.deepEqual(heureTouchee(1439), [1380, 1440]);
  assert.deepEqual(changerHeures([[540, 720]], 720, 780, true), [[540, 780]]);
  assert.deepEqual(changerHeures([[540, 1020]], 720, 780, false), [[540, 720], [780, 1020]]);
  assert.equal(estPris([[540, 720]], 720), false);
});

test('saisie par dates, tous les jours pareil : occupé seulement ces jours-là', () => {
  const { plage, erreurs } = validerSaisie({ ...saisieVide(), titre: 'Entreprise', dates: ['2027-01-05', '2027-01-04'], heures: { ...saisieVide().heures, 0: [[540, 720], [780, 1440]] } });
  assert.deepEqual(erreurs, {});
  assert.deepEqual(plage.dates, ['2027-01-04', '2027-01-05']);
  assert.deepEqual(occupationsDuJour({ plages: [plage] }, '2027-01-04'), [{ debut: '09:00', fin: '12:00', titre: 'Entreprise' }, { debut: '13:00', fin: '24:00', titre: 'Entreprise' }]);
  assert.deepEqual(occupationsDuJour({ plages: [plage] }, '2027-01-11'), []);
  assert.deepEqual(validerSaisie(saisieDepuis(plage)).plage, plage);
});

test('heures selon le jour : regroupées, relues, et gardées en changeant de choix', () => {
  let s = { ...saisieVide(), titre: 'Cours', dates: ['2027-01-04', '2027-01-05', '2027-01-06'], heures: { ...saisieVide().heures, 0: [[480, 600]] } };
  assert.deepEqual(joursConcernes(s), [1, 2, 3]);
  s = changerPareil(s, false);
  s.heures[3] = [[840, 900]];
  const { plage } = validerSaisie(s);
  assert.deepEqual(plage.heures, [{ jours: [1, 2], debut: '08:00', fin: '10:00' }, { jours: [3], debut: '14:00', fin: '15:00' }]);
  const relue = saisieDepuis(plage);
  assert.equal(relue.pareil, false);
  assert.deepEqual(validerSaisie(relue).plage, plage);
  assert.deepEqual(changerPareil(s, true).heures[0], [[480, 600]]);
});

test('toutes les semaines : anciens horaires repris sans changement', () => {
  const ancien = { id: 'a', titre: 'Travail', jours: [1, 2], debut: '09:15', fin: '17:00', du: '2027-01-01', au: null };
  const s = saisieDepuis(ancien);
  assert.deepEqual([s.mode, s.pareil, s.jours, s.heures[0]], ['SEMAINE', true, [1, 2], [[555, 1020]]]);
  const { plage } = validerSaisie(s);
  for (const d of ['2026-12-28', '2027-01-04', '2027-01-05', '2027-01-06']) assert.deepEqual(occupationsDuJour({ plages: [plage] }, d), occupationsDuJour({ plages: [ancien] }, d));
});

test('saisie incomplète refusée', () => {
  const { erreurs } = validerSaisie(saisieVide());
  assert.ok(erreurs.jours && erreurs.heures);
  assert.ok(validerSaisie({ ...saisieVide(), mode: 'SEMAINE' }).erreurs.jours);
  assert.ok(validerSaisie({ ...saisieVide(), mode: 'SEMAINE', jours: [1], heures: { ...saisieVide().heures, 0: [[0, 60]] }, periodes: [{ du: '2027-02-01', au: '2027-01-01' }] }).erreurs.periode);
});
