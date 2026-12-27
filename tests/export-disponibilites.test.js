// Tests de l'export des disponibilités en texte (F-166). Données inventées.
process.env.TZ = 'Europe/Paris';
import test from 'node:test';
import assert from 'node:assert/strict';
import { exporterDisponibilites, sansAdresse } from '../js/logique/export-disponibilites.js';

const AUJ = '2026-12-27';
const cours = (date, debut, fin, titre) => ({ date, debut, fin, titre });

test('F-166 : semaines de cours et d\'entreprise reconnaissables, pause du midi visible', () => {
  const texte = exporterDisponibilites({
    plages: [{ titre: 'Entreprise', heures: [{ jours: [1, 2], debut: '08:30', fin: '17:00' }], dates: ['2027-01-11', '2027-01-12'], periodes: [] }],
    calendriers: [{ nom: 'groupe-x', evenements: [cours('2027-01-04', '10:15', '12:15', 'Anglais'), cours('2027-01-04', '08:00', '10:00', 'Maths'), cours('2027-01-04', '13:45', '15:45', 'Maths')] }],
  }, AUJ);
  assert.match(texte, /Semaine du 04\/01\/2027 au 10\/01\/2027 :\n {2}Lun : 08:00-12:15 groupe-x \(Maths, Anglais\) \+ 13:45-15:45 groupe-x \(Maths\)/);
  assert.match(texte, /Semaine du 11\/01\/2027 au 17\/01\/2027 :\n {2}Lun : 08:30-17:00 Entreprise\n {2}Mar : 08:30-17:00 Entreprise/);
  assert.match(texte, /Calendrier "groupe-x" : rempli jusqu'au 04\/01\/2027/);
  assert.match(texte, /Horaire "Entreprise" : Lun, Mar 08:30-17:00, du 11\/01\/2027 au 12\/01\/2027/);
  assert.match(texte, /22 semaines identiques, du 18\/01\/2027 au 20\/06\/2027 :\n {2}rien de noté/);
});

test('F-166 : horaire de chaque semaine réuni en une ligne', () => {
  const texte = exporterDisponibilites({ plages: [{ titre: 'Travail', jours: [1], debut: '09:00', fin: '17:00', periodes: [] }] }, AUJ);
  assert.match(texte, /26 semaines identiques/);
  assert.match(texte, /toute l'année/);
});

test('F-166 : aucune adresse de calendrier, aucun lien ni e-mail', () => {
  const secret = 'https://calendar.google.com/calendar/ical/x/private-000/basic.ics';
  const texte = exporterDisponibilites({
    plages: [{ titre: `Travail ${secret}`, jours: [1], debut: '09:00', fin: '17:00' }],
    calendriers: [{ nom: 'moi@exemple.test', lien: secret, evenements: [cours('2027-01-05', '09:00', '10:00', `Visio ${secret} avec a@exemple.test`)] }],
  }, AUJ);
  assert.doesNotMatch(texte, /https?:|google|private-|@|\.ics/);
  assert.match(texte, /Calendrier \(Visio avec\)/);
  assert.equal(sansAdresse('webcal://exemple.test/a', 'Calendrier'), 'Calendrier');
  assert.equal(sansAdresse('calendar.google.com/calendar/ical/x/private-0/basic.ics'), '');
});
