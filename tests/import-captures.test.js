// Tests des périodes multiples (F-156) et des créneaux lus sur des captures d'écran (F-157). Données inventées.
process.env.TZ = 'Europe/Paris';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodesDe, dansPeriodes, validerPeriodes, basculerSemaine, semaineCochee, semainesParMois } from '../js/logique/periodes.js';
import { lireCaptures, ajouterCaptures, consigneCaptures, lireHeure, lireDate } from '../js/logique/import-captures.js';
import { occupationsDuJour, validerPlage } from '../js/logique/disponibilites.js';
import { lireLienCalendrier } from '../js/logique/lien-calendrier.js';

const JOUR = '2026-12-27';
const p = (du, au) => ({ du, au });

test('périodes : lignes vides ignorées, triées, réunies si elles se suivent', () => {
  const r = validerPeriodes([p('2027-02-01', '2027-02-07'), p('', null), p('2027-01-04', '2027-01-10'), p('2027-01-11', '2027-01-17')]);
  assert.deepEqual(r, { periodes: [p('2027-01-04', '2027-01-17'), p('2027-02-01', '2027-02-07')], erreur: null });
  assert.deepEqual(validerPeriodes(undefined), { periodes: [], erreur: null });
  assert.ok(validerPeriodes([p('2027-02-01', '2027-01-01')]).erreur);
  assert.deepEqual(validerPeriodes([p('2027-01-01', null), p('2027-03-01', '2027-04-01')]).periodes, [p('2027-01-01', null)]);
});

test('périodes : horaires enregistrés avant la v2.5.0 toujours lus', () => {
  assert.deepEqual(periodesDe({ du: '2027-01-01', au: null }), [p('2027-01-01', null)]);
  assert.deepEqual(periodesDe({ du: null, au: null }), []);
  assert.equal(dansPeriodes([], '2027-01-01'), true);
});

test('horaire sur plusieurs périodes : occupé seulement pendant celles-ci', () => {
  const { plage, erreurs } = validerPlage({ titre: 'Entreprise', jours: [1], debut: '09:00', fin: '17:00', periodes: [p('2027-01-04', '2027-01-10'), p('2027-02-01', '2027-02-14')] });
  assert.deepEqual(erreurs, {});
  const occupe = (date) => occupationsDuJour({ plages: [plage] }, date).length;
  assert.deepEqual(['2027-01-04', '2027-01-11', '2027-02-01', '2027-02-08', '2027-02-15'].map(occupe), [1, 0, 1, 1, 0]);
});

test('semaines cochées : ajout, réunion, retrait au milieu', () => {
  let x = basculerSemaine([], '2027-01-04');
  x = basculerSemaine(x, '2027-01-18');
  x = basculerSemaine(x, '2027-01-11');
  assert.deepEqual(x, [p('2027-01-04', '2027-01-24')]);
  x = basculerSemaine(x, '2027-01-11');
  assert.deepEqual(x, [p('2027-01-04', '2027-01-10'), p('2027-01-18', '2027-01-24')]);
  assert.equal(semaineCochee(x, '2027-01-11'), false);
  assert.deepEqual(basculerSemaine([p(null, null)], '2027-01-11'), [p(null, '2027-01-10'), p('2027-01-18', null)]);
  const mois = semainesParMois(JOUR, 3);
  assert.deepEqual(mois.map((m) => m.lundis), [['2026-12-21', '2026-12-28'], ['2027-01-04']]);
});

test('captures : heures et dates contrôlées', () => {
  assert.deepEqual(['8h15', '08:15', '8h', '24:00', '25:00', 'midi', null].map(lireHeure), ['08:15', '08:15', '08:00', '24:00', null, null, null]);
  assert.deepEqual(['2027-02-28', '2027-02-30', '28/02/2027'].map(lireDate), ['2027-02-28', null, null]);
});

const reponse = (o) => `Voici ton emploi du temps :\n\`\`\`json\n${JSON.stringify(o)}\n\`\`\``;

test('captures : réponse entière lue, lignes illisibles signalées', () => {
  const r = lireCaptures(reponse({
    du: '2027-01-04', au: '2027-01-10',
    evenements: [
      { date: '2027-01-05', debut: '14h', fin: '16h30', titre: 'TP <b>' }, { date: '2027-01-04', debut: '08:00', fin: '09:30', titre: 'TD' },
      { date: '2027-01-04', debut: '08:00', fin: '09:30', titre: 'TD' }, { date: '2027-01-06', debut: '10:00', fin: '09:00', titre: 'Inversé' },
      { date: '2024-01-06', debut: '08:00', fin: '09:00', titre: 'Vieux' },
    ],
    horaires: [{ titre: 'Travail', jours: ['Lundi', 'mardi'], debut: '9h', fin: '17h' }, { titre: 'X', jours: ['demain'], debut: '9h', fin: '10h' }],
  }), JOUR);
  assert.deepEqual(r.evenements, [{ date: '2027-01-04', debut: '08:00', fin: '09:30', titre: 'TD' }, { date: '2027-01-05', debut: '14:00', fin: '16:30', titre: 'TP <b>' }]);
  assert.deepEqual(r.horaires, [{ titre: 'Travail', jours: [1, 2], debut: '09:00', fin: '17:00', periodes: [] }]);
  assert.deepEqual([r.du, r.au, r.illisibles.length, r.horsPeriode], ['2027-01-04', '2027-01-10', 2, 1]);
});

test('captures : réponses inutilisables refusées avec un message', () => {
  for (const t of ['', 'bonjour', '{"evenements": [', '{"a": 1}', reponse({ evenements: [] }), reponse({ evenements: [{ date: '2020-01-01', debut: '08:00', fin: '09:00' }] }), reponse({ evenements: [null, 3] })]) {
    assert.ok(lireCaptures(t, JOUR).erreur, t);
  }
});

test('captures : une semaine recapturée est remplacée, les autres restent', () => {
  let n = 0;
  const options = { nouvelId: () => `id${n += 1}`, maintenant: '2026-12-27T10:00:00Z' };
  const e = (date, titre) => ({ date, debut: '08:00', fin: '09:00', titre });
  const travail = validerPlage({ titre: 'Travail', jours: [1], debut: '09:00', fin: '17:00' }).plage;
  const autre = { id: 'g', nom: 'Google', evenements: [e('2027-01-04', 'RDV')] };
  let d = ajouterCaptures({ calendriers: [autre] }, { evenements: [e('2027-01-04', 'A'), e('2027-01-05', 'B')], horaires: [travail], du: '2027-01-04', au: '2027-01-10' }, options);
  d = ajouterCaptures(d, { evenements: [e('2027-01-12', 'C')], horaires: [travail], du: '2027-01-11', au: '2027-01-17' }, options);
  d = ajouterCaptures(d, { evenements: [e('2027-01-06', 'D')], horaires: [], du: '2027-01-04', au: '2027-01-10' }, options);
  assert.equal(d.plages.length, 1);
  assert.equal(d.calendriers.length, 2);
  assert.deepEqual(d.calendriers[0], autre);
  assert.deepEqual(d.calendriers[1].evenements.map((x) => x.titre), ['D', 'C']);
});

test("consigne : son exemple est accepté par l'appli", () => {
  const texte = consigneCaptures(JOUR);
  const r = lireCaptures(texte, JOUR);
  assert.equal(r.evenements.length, 1);
  assert.equal(r.horaires.length, 1);
});

test('lien de Nantes : page XML acceptée, liste des groupes et autres pages expliquées', () => {
  assert.equal(lireLienCalendrier('https://edt.univ-nantes.fr/polytech/g123.xml').lien, 'https://edt.univ-nantes.fr/polytech/g123.ics');
  assert.match(lireLienCalendrier('https://edt.univ-nantes.fr/polytech/gindex.html').erreur, /liste/);
  assert.match(lireLienCalendrier('https://edt-v2.univ-nantes.fr/a').erreur, /version 1/);
  assert.ok(lireLienCalendrier('https://faux-univ-nantes.fr.exemple.fr/a').erreur);
});
