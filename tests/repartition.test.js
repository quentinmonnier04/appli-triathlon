// Répartition d'un plan selon les disponibilités (F-135, F-136, ENF-24). Données inventées.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dureeOccupee_s } from '../js/logique/plan.js';
import {
  repartition, bilanRepartition, placerSurCreneauxLibres, enchainements, resumeOccupations, semainesJusqua,
} from '../js/logique/repartition.js';
import { genererPlanBlocs, modifierSemaine, modifierEmplacement, dupliquerBloc } from '../js/logique/blocs.js';
import { REGLAGES_PAR_DEFAUT } from '../js/logique/plan.js';
import { preparationVersTexte, texteVersPreparation } from '../js/api/preparation.js';
import { consigneClaude, lirePlanClaude } from '../js/logique/import-plan.js';

const JOUR = '2026-12-22'; // mardi ; le plan commence le lundi 28/12/2026
const reglages = { ...REGLAGES_PAR_DEFAUT, affutage: [] };
const seances = [
  { id: '0', sport: 'CAP', titre: 'Seuil', duree_s: 3600 },
  { id: '1', sport: 'VELO', titre: 'Sortie', duree_s: 7200 },
  { id: '2', sport: 'CAP', titre: 'Enchaînée', duree_s: 1800 },
  { id: '3', sport: 'REPOS', titre: 'Repos' },
];
const bloc = (emplacements, semaines = 3) => ({ nom: 'Base', semaines, coupures: 0, coupure_pct: 70, progression: 'VOLUME', temps: {}, emplacements });
const e = (seanceId, jour, heure = null) => ({ seanceId, jour, heure });
const occupe = (...evenements) => ({ plages: [], calendriers: [{ evenements: evenements.map(([date, debut, fin]) => ({ date, debut, fin, titre: 'Cours' })) }] });
const base = (blocs, disponibilites) => ({ seances, blocs, reglages, dateCourse: '2027-01-17', disponibilites, aujourdhui: JOUR });
const placer = (blocs, d) => placerSurCreneauxLibres(base(blocs, d));
const horaires = (d) => repartition(d).map((s) => s.seances.filter((x) => !x.retiree).map((x) => `${x.jour} ${x.heure}`));

test('sans disponibilités, ou sans gêne : rien ne bouge', () => {
  const blocs = [bloc([e('0', 2, '18:30')])];
  assert.deepEqual(placer(blocs, null), { blocs, sansPlace: 0 });
  assert.deepEqual(placer(blocs, occupe(['2026-12-29', '08:00', '18:30'])).blocs, blocs);
});

test('une semaine gênée : seule cette semaine change, même jour au plus près', () => {
  const blocs = [bloc([e('0', 2, '18:30')])];
  const d = occupe(['2027-01-05', '17:00', '19:10']);
  const r = placer(blocs, d);
  assert.deepEqual(r.blocs[0].emplacements, [{ ...e('0', 2, '18:30'), semaines: { '2027-01-04': { jour: 2, heure: '19:15' } } }]);
  assert.deepEqual(blocs[0].emplacements, [e('0', 2, '18:30')]); // entrée non modifiée
  const donnees = { ...base(r.blocs, d), reference: blocs };
  assert.deepEqual(horaires(donnees), [['2 18:30'], ['2 19:15'], ['2 18:30']]);
  assert.deepEqual(bilanRepartition(repartition(donnees)), { total: 3, deplacees: 1, genees: 0 });
  // le plan envoyé dans le calendrier suit la répartition
  const plan = genererPlanBlocs({ ...donnees, objectifId: 'x' });
  assert.deepEqual(plan.map((s) => [s.seances[0].date, s.seances[0].heure]), [['2026-12-29', '18:30'], ['2027-01-05', '19:15'], ['2027-01-12', '18:30']]);
  assert.equal(plan[1].seances[0].semaines, undefined);
});

test('gênée la plupart des semaines : la semaine type change ; journée pleine : un jour voisin sans autre séance', () => {
  const pleins = ['2026-12-29', '2027-01-05', '2027-01-12'].map((j) => [j, '00:00', '24:00']);
  const r = placer([bloc([e('0', 2, '18:30'), e('1', 1, '18:00')])], occupe(...pleins)).blocs[0].emplacements;
  assert.deepEqual(r[0], e('0', 3, '18:30'));
  assert.deepEqual(r[1], e('1', 1, '18:00'));
});

test("sans heure : l'appli en donne une ; le jour de repos est évité", () => {
  const r = placer([bloc([e('0', 2), e('1', 7), e('3', 1)])], occupe(...['2026-12-29', '2027-01-05', '2027-01-12'].map((j) => [j, '06:00', '22:00']))).blocs[0].emplacements;
  assert.deepEqual(r, [e('0', 3, '18:00'), e('1', 7, '10:00'), e('3', 1)]);
});

test('enchaînement : les deux séances restent collées', () => {
  const blocs = [bloc([e('1', 6, '09:00'), e('2', 6, '11:00')])];
  assert.deepEqual(enchainements([{ ...seances[1], jour: 6, heure: '09:00', emplacement: 0 }, { ...seances[2], jour: 6, heure: '11:00', emplacement: 1 }]), [[0, 1]]);
  const r = placer(blocs, occupe(['2027-01-02', '08:00', '12:00'])).blocs[0].emplacements;
  assert.deepEqual(r.map((x) => x.semaines?.['2026-12-28']), [{ jour: 6, heure: '12:00' }, { jour: 6, heure: '14:00' }]);
  // vélo allongé : la course est repoussée, pas chevauchée
  const allonge = placer([{ ...blocs[0], temps: { VELO: [120, 150, 150] } }], occupe(['2027-01-02', '20:00', '21:00'])).blocs[0].emplacements;
  assert.equal(allonge[1].heure, '11:30');
});

test('aucun créneau libre : la séance reste, signalée ; une séance ne va jamais au jour de la course', () => {
  const semaine = Array.from({ length: 7 }, (_, i) => [`2027-01-${String(4 + i).padStart(2, '0')}`, '00:00', '24:00']);
  const d = occupe(...semaine);
  const r = placer([bloc([e('0', 2, '18:30')])], d);
  assert.equal(r.sansPlace, 1);
  assert.deepEqual(repartition(base(r.blocs, d))[1].seances[0].genes, ['Cours']);
  const fin = placer([bloc([e('0', 6, '10:00')])], occupe(['2027-01-16', '00:00', '24:00'])).blocs[0].emplacements[0].semaines['2027-01-11'];
  assert.ok(fin.jour < 6);
});

test('deux séances déplacées ne tombent pas au même moment', () => {
  const d = occupe(['2026-12-29', '06:00', '18:00']);
  const [semaine] = repartition(base(placer([bloc([e('0', 2, '12:00'), e('1', 2, '08:00')])], d).blocs, d));
  const [a, b] = semaine.seances;
  const fin = (x) => Number(x.heure.slice(0, 2)) * 60 + Number(x.heure.slice(3)) + x.duree_s / 60;
  assert.ok(a.jour !== b.jour || fin(a) <= Number(b.heure.slice(0, 2)) * 60 + Number(b.heure.slice(3)));
  assert.equal(bilanRepartition([semaine]).genees, 0);
});

test('modifier une semaine, la retirer, la remettre ; un changement pour tout le bloc efface les exceptions', () => {
  const blocs = [bloc([e('0', 2, '18:30')])];
  const d = (b) => horaires(base(b, null));
  const a = modifierSemaine(blocs, 0, 0, '2027-01-04', { jour: 4, heure: '07:00' });
  assert.deepEqual(d(a), [['2 18:30'], ['4 07:00'], ['2 18:30']]);
  const retiree = modifierSemaine(a, 0, 0, '2027-01-04', { retiree: true });
  assert.deepEqual(d(retiree), [['2 18:30'], [], ['2 18:30']]);
  assert.deepEqual(modifierSemaine(retiree, 0, 0, '2027-01-04', null), blocs);
  assert.deepEqual(modifierEmplacement(a, 0, 0, { jour: 5, heure: null })[0].emplacements, [e('0', 5)]);
  assert.deepEqual(dupliquerBloc(a, 0)[1].emplacements, blocs[0].emplacements);
  // placement relancé : un choix fait à la main et une séance retirée sont gardés
  const libre = occupe(['2027-01-12', '08:00', '09:00']);
  assert.deepEqual(placer(a, libre).blocs, a);
  assert.deepEqual(placer(retiree, libre).blocs, retiree);
});

test('enregistrement : horaires par semaine relus à l\'identique, version 4 seulement si besoin', () => {
  const blocs = modifierSemaine(modifierSemaine([bloc([e('0', 2, '18:30')])], 0, 0, '2027-01-04', { jour: 4, heure: null }), 0, 0, '2027-01-11', { retiree: true });
  const texte = preparationVersTexte({ reglages, blocs });
  assert.match(texte, /"v":4/);
  assert.deepEqual(texteVersPreparation(texte).blocs, blocs);
  assert.match(preparationVersTexte({ reglages, blocs: [bloc([e('0', 2)])] }), /"v":3/);
});

test('consigne : heures occupées sans les noms, semaines identiques réunies', () => {
  const d = occupe(['2026-12-28', '08:00', '12:00'], ['2027-01-04', '08:00', '12:00'], ['2027-01-13', '13:30', '17:00']);
  assert.equal(resumeOccupations(d, '2026-12-28', 3), '- semaines du 2026-12-28, 2027-01-04 : lundi 08:00-12:00\n- semaine du 2027-01-11 : mercredi 13:30-17:00');
  assert.equal(resumeOccupations(null, '2026-12-28', 3), '');
  assert.equal(semainesJusqua('2026-12-28', '2027-01-17'), 3);
  const texte = consigneClaude({ aujourdhui: JOUR, disponibilites: d });
  assert.match(texte, /lundi 08:00-12:00/);
  assert.doesNotMatch(texte, /Cours\b/);
  assert.deepEqual(lirePlanClaude(texte, JOUR).erreurs, []);
});

test('F-137 : sans allure seuil, une séance de natation en distance occupe quand même son temps', () => {
  const s = { sport: 'NATATION', blocs: [{ type: 'CONTINU', cible: 'PACE', etape: { distance_m: 1800, zone: 2 } }] };
  assert.equal(dureeOccupee_s(s), 1800);
  assert.equal(dureeOccupee_s(s, { NATATION: 0.9 }), 2000);
});
