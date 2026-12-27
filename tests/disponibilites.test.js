// Tests des disponibilités (F-150 à F-153) et de la lecture des calendriers .ics (F-151). Données inventées.
process.env.TZ = 'Europe/Paris'; // heures locales attendues, quel que soit le poste
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validerPlage, occupationsDuJour, fusionnerOccupations, creneauxLibres, conflits, placeOccupation, nomCalendrier, placerCalendrier, chevauchementsDuBloc, aDesDisponibilites,
} from '../js/logique/disponibilites.js';
import { lireIcs } from '../js/logique/ics.js';
import { GRILLE } from '../js/logique/grille.js';

const travail = { id: 'a', titre: 'Travail', jours: [1, 2], debut: '09:00', fin: '17:00', du: '2026-12-01', au: '2026-12-31' };
const PERIODE = { du: '2026-12-01', au: '2027-12-31' };
const ics = (...evenements) => ['BEGIN:VCALENDAR', 'X-WR-CALNAME:Cours', ...evenements.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
const lire = (...e) => lireIcs(ics(...e), PERIODE).creneaux;

test('horaire : saisie vérifiée', () => {
  assert.deepEqual(validerPlage({ titre: ' ', jours: ['2', '1', '1'], debut: '09:00', fin: '17:00' }),
    { plage: { titre: 'Travail', jours: [1, 2], debut: '09:00', fin: '17:00', periodes: [] }, erreurs: {} });
  assert.ok(validerPlage({ jours: [], debut: '09:00', fin: '17:00' }).erreurs.jours);
  assert.ok(validerPlage({ jours: [1], debut: '22:00', fin: '06:00' }).erreurs.heures);
  assert.ok(validerPlage({ jours: [1], debut: '', fin: '06:00' }).erreurs.heures);
  assert.ok(validerPlage({ jours: [1], debut: '09:00', fin: '10:00', periodes: [{ du: '2026-12-31', au: '2026-12-01' }] }).erreurs.periode);
});

test('occupations : jours choisis, période et calendriers', () => {
  const d = { plages: [travail], calendriers: [{ id: 'c', nom: 'Cours', evenements: [{ date: '2026-12-21', debut: '08:00', fin: '09:30', titre: 'TD' }] }] };
  assert.deepEqual(occupationsDuJour(d, '2026-12-21').map((o) => o.titre), ['TD', 'Travail']); // lundi
  assert.deepEqual(occupationsDuJour(d, '2026-12-23'), []); // mercredi
  assert.deepEqual(occupationsDuJour(d, '2027-01-04'), []); // lundi hors période
  assert.deepEqual(occupationsDuJour(null, '2026-12-21'), []);
});

test('fusion, créneaux libres et chevauchements', () => {
  const o = [{ debut: '08:00', fin: '09:30', titre: 'TD' }, { debut: '09:00', fin: '12:00', titre: 'Travail' }, { debut: '12:15', fin: '17:00', titre: 'Travail' }];
  assert.deepEqual(fusionnerOccupations(o)[0], { debut: '08:00', fin: '12:00', titre: 'TD, Travail' });
  assert.deepEqual(creneauxLibres(o), [{ debut: '06:00', fin: '08:00' }, { debut: '17:00', fin: '22:00' }]); // 15 min : trop court
  assert.deepEqual(creneauxLibres([]), [{ debut: '06:00', fin: '22:00' }]);
  assert.deepEqual(creneauxLibres([{ debut: '00:00', fin: '24:00', titre: 'x' }]), []);
  assert.equal(conflits('17:00', 3600, o).length, 0); // juste après : pas de chevauchement
  assert.equal(conflits('07:30', null, o).length, 1); // durée inconnue = 1 h
  assert.deepEqual(conflits(null, 3600, o), []);
});

test('place dans la grille : bornée de 5 h à 23 h', () => {
  assert.deepEqual(placeOccupation({ debut: '06:00', fin: '07:30' }, GRILLE), { haut_px: 48, hauteur_px: 72 });
  assert.deepEqual(placeOccupation({ debut: '00:00', fin: '24:00' }, GRILLE), { haut_px: 0, hauteur_px: 864 });
  assert.equal(placeOccupation({ debut: '01:00', fin: '04:00' }, GRILLE), null);
});

test('calendrier réimporté : remplacé, pas ajouté en double', () => {
  assert.equal(nomCalendrier('g123 (1).ics'), 'g123');
  assert.equal(nomCalendrier('x.ics', 'Cours'), 'Cours');
  assert.equal(nomCalendrier('g456.ics', 'Calendar'), 'g456'); // nom générique : deux groupes ne se remplacent pas
  const d = placerCalendrier(null, { id: '1', nom: 'g123', evenements: [] });
  const meme = placerCalendrier(d, { id: '2', nom: 'g123', evenements: [1] });
  assert.deepEqual(meme.calendriers, [{ id: '1', nom: 'g123', evenements: [1] }]);
  assert.equal(placerCalendrier(d, { id: '2', nom: 'autre', evenements: [2] }, '1').calendriers[0].nom, 'g123');
  assert.equal(placerCalendrier(d, { id: '2', nom: 'autre', evenements: [] }).calendriers.length, 2);
});

test('ics : UTC, fuseau, heure sans fuseau et lignes repliées', () => {
  assert.deepEqual(lire(['DTSTART:20261221T080000Z', 'DTEND:20261221T093000Z', 'SUMMARY:TD Maths\\, gro', ' upe 2']),
    [{ date: '2026-12-21', debut: '09:00', fin: '10:30', titre: 'TD Maths, groupe 2' }]);
  assert.equal(lire(['DTSTART;TZID=America/New_York:20261221T080000', 'DURATION:PT1H'])[0].debut, '14:00');
  assert.equal(lire(['DTSTART;TZID="Fuseau inconnu":20261221T080000', 'DURATION:PT1H'])[0].debut, '08:00');
  assert.equal(lireIcs(ics(), PERIODE).nom, 'Cours');
});

test('ics : ignorés (annulé, disponible, rappel) et contenu des alarmes sauté', () => {
  const base = ['DTSTART:20261221T080000Z', 'DTEND:20261221T090000Z'];
  assert.deepEqual(lire([...base, 'STATUS:CANCELLED'], [...base, 'TRANSP:TRANSPARENT'], ['DTSTART:20261221T080000Z'], [...base, 'SUMMARY:Férié'], [...base, 'SUMMARY:Vacances']), []);
  assert.equal(lire([...base, 'SUMMARY:Vacances de Paul']).length, 1);
  assert.equal(lire([...base, 'BEGIN:VALARM', 'SUMMARY:Rappel', 'END:VALARM', 'SUMMARY:Cours'])[0].titre, 'Cours');
});

test('ics : événement de nuit et journée entière', () => {
  assert.deepEqual(lire(['DTSTART:20261221T220000', 'DTEND:20261222T020000', 'SUMMARY:Nuit']).map((c) => [c.date, c.debut, c.fin]),
    [['2026-12-21', '22:00', '24:00'], ['2026-12-22', '00:00', '02:00']]);
  assert.deepEqual(lire(['DTSTART;VALUE=DATE:20261221', 'DTEND;VALUE=DATE:20261223']).map((c) => [c.date, c.debut, c.fin]),
    [['2026-12-21', '00:00', '24:00'], ['2026-12-22', '00:00', '24:00']]);
});

test('ics : répétition hebdomadaire, même heure après le changement d\'heure, exception et occurrence déplacée', () => {
  const c = lire(
    ['UID:u1', 'DTSTART;TZID=Europe/Paris:20270315T180000', 'DTEND;TZID=Europe/Paris:20270315T190000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=6', 'EXDATE;TZID=Europe/Paris:20270317T180000'],
    ['UID:u1', 'RECURRENCE-ID;TZID=Europe/Paris:20270322T180000', 'DTSTART;TZID=Europe/Paris:20270323T120000', 'DTEND;TZID=Europe/Paris:20270323T130000'],
  );
  assert.deepEqual(c.map((x) => `${x.date} ${x.debut}`),
    ['2027-03-15 18:00', '2027-03-23 12:00', '2027-03-24 18:00', '2027-03-29 18:00', '2027-03-31 18:00']);
});

test('ics : une semaine sur deux, fin de série, mois et règle non prise en charge', () => {
  const e = (regle) => lire(['DTSTART:20261207T080000', 'DURATION:PT1H', `RRULE:${regle}`]).map((x) => x.date);
  assert.deepEqual(e('FREQ=WEEKLY;INTERVAL=2;UNTIL=20270105'), ['2026-12-07', '2026-12-21', '2027-01-04']);
  assert.deepEqual(e('FREQ=DAILY;UNTIL=20261209T070000Z'), ['2026-12-07', '2026-12-08', '2026-12-09']);
  assert.deepEqual(e('FREQ=MONTHLY;BYDAY=1MO;COUNT=3'), ['2026-12-07', '2027-01-04', '2027-02-01']);
  assert.deepEqual(e('FREQ=YEARLY;COUNT=2'), ['2026-12-07', '2027-12-07']);
  const inconnue = lireIcs(ics(['DTSTART:20261207T080000', 'DURATION:PT1H', 'RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=1']), PERIODE);
  assert.equal(inconnue.nonLus, 1);
  assert.equal(inconnue.creneaux.length, 1);
});

test('ics : ancienne série sans fin limitée à la période, fichier refusé', () => {
  const c = lire(['DTSTART:20150105T080000', 'DURATION:PT1H', 'RRULE:FREQ=WEEKLY']);
  assert.equal(c[0].date, '2026-12-07');
  assert.ok(c.every((x) => x.date >= PERIODE.du && x.date <= PERIODE.au));
  assert.ok(lireIcs('<html>', PERIODE).erreur);
});

test('chevauchements du bloc : réunis par case, avec les semaines touchées (F-155)', () => {
  const d = { plages: [{ ...travail, jours: [1], au: '2026-12-20' }], calendriers: [{ id: 'c', nom: 'Cours', evenements: [{ date: '2026-12-22', debut: '18:00', fin: '20:00', titre: 'TD' }] }] };
  const seances = [
    { jour: 2, heure: '18:30', titre: 'Seuil', sport: 'CAP', duree_s: 3600 }, { jour: 1, heure: '08:00', titre: 'Footing', sport: 'CAP', duree_s: 5400 },
    { jour: 2, heure: null, titre: 'Libre', sport: 'CAP', duree_s: 3600 }, { jour: 2, heure: '18:30', titre: 'Repos', sport: 'REPOS', duree_s: 0 },
  ];
  assert.deepEqual(chevauchementsDuBloc([{ lundi: '2026-12-07', seances }, { lundi: '2026-12-14', seances }, { lundi: '2026-12-21', seances }], d), [
    { jour: 1, heure: '08:00', titre: 'Footing', avec: ['Travail'], lundis: ['2026-12-07', '2026-12-14'] },
    { jour: 2, heure: '18:30', titre: 'Seuil', avec: ['TD'], lundis: ['2026-12-21'] },
  ]);
  assert.equal(aDesDisponibilites(null), false);
  assert.equal(aDesDisponibilites(d), true);
});
