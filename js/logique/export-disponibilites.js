// Disponibilités en texte (F-166), à copier puis à coller dans une conversation pour caler un plan. Fonctions pures.
// Aucune adresse n'y figure : ni le lien d'un calendrier (celui de Google Agenda est secret), ni un lien ou un e-mail
// écrit dans un titre.

import { ajouterJours, lundiDe } from './dates.js';
import { formaterDate } from './format.js';
import { normaliserDisponibilites } from './disponibilites.js';
import { enMinutes, heuresDe, heuresDuJour, suitesDeDates } from './horaires.js';
import { periodesDe } from './periodes.js';

const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const SEMAINES = 26; // un plan de 20 semaines tient dedans
const PAUSE_MIN = 15; // minutes : deux cours séparés d'une pause plus courte sont écrits ensemble

export function sansAdresse(texte, defaut = '') {
  return String(texte ?? '')
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, ' ')
    .replace(/\S*(?:calendar\.google\.com|www\.|private-)\S*/gi, ' ')
    .replace(/\S+@\S+/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 50) || defaut;
}

function periodeEnTexte({ du, au }) {
  if (du && au) return du === au ? `le ${formaterDate(du)}` : `du ${formaterDate(du)} au ${formaterDate(au)}`;
  return du ? `à partir du ${formaterDate(du)}` : `jusqu'au ${formaterDate(au)}`;
}

function ligneHoraire(p) {
  const heures = heuresDe(p).map((h) => `${h.jours.length < 7 ? `${h.jours.map((j) => JOURS[j - 1]).join(', ')} ` : ''}${h.debut}-${h.fin}`).join(' ; ');
  const periodes = p.dates ? suitesDeDates(p.dates) : periodesDe(p);
  return `- Horaire "${sansAdresse(p.titre, 'Occupé')}" : ${heures}, ${periodes.length ? periodes.map(periodeEnTexte).join(', ') : "toute l'année"}`;
}

// La date du dernier créneau dit jusqu'où le calendrier est rempli : au-delà, "rien de noté" ne veut pas dire libre.
function ligneCalendrier(c) {
  const dernier = c.evenements.reduce((max, e) => (e.date > max ? e.date : max), '');
  return `- Calendrier "${sansAdresse(c.nom, 'Calendrier')}" : ${dernier ? `rempli jusqu'au ${formaterDate(dernier)}` : 'vide'}`;
}

// Créneaux d'un jour, chacun avec le nom de son horaire ou de son calendrier.
function jourEnTexte({ plages, calendriers }, date) {
  const blocs = plages.flatMap((p) => heuresDuJour(p, date).map((h) => ({ ...h, source: sansAdresse(p.titre, 'Occupé'), titres: [] })));
  for (const c of calendriers) {
    const source = sansAdresse(c.nom, 'Calendrier');
    let dernier = null;
    for (const e of c.evenements.filter((x) => x.date === date).sort((a, b) => a.debut.localeCompare(b.debut))) {
      const titre = sansAdresse(e.titre);
      if (dernier && enMinutes(e.debut) - enMinutes(dernier.fin) <= PAUSE_MIN) {
        if (e.fin > dernier.fin) dernier.fin = e.fin;
      } else {
        dernier = { debut: e.debut, fin: e.fin, source, titres: [] };
        blocs.push(dernier);
      }
      if (titre && !dernier.titres.includes(titre)) dernier.titres.push(titre);
    }
  }
  return blocs.sort((a, b) => a.debut.localeCompare(b.debut) || a.fin.localeCompare(b.fin))
    .map((b) => `${b.debut}-${b.fin} ${b.source}${b.titres.length ? ` (${b.titres.join(', ')})` : ''}`).join(' + ');
}

function semaineEnTexte(d, lundi) {
  const jours = JOURS.map((nom, i) => ({ nom, texte: jourEnTexte(d, ajouterJours(lundi, i)) })).filter((j) => j.texte);
  return jours.length ? jours.map((j) => `  ${j.nom} : ${j.texte}`).join('\n') : '  rien de noté';
}

// Texte complet, de la semaine en cours aux 25 suivantes ; des semaines identiques qui se suivent sont réunies.
export function exporterDisponibilites(disponibilites, aujourdhui) {
  const d = normaliserDisponibilites(disponibilites);
  const debut = lundiDe(aujourdhui);
  const groupes = [];
  for (let i = 0; i < SEMAINES; i += 1) {
    const lundi = ajouterJours(debut, i * 7);
    const texte = semaineEnTexte(d, lundi);
    const dernier = groupes[groupes.length - 1];
    if (dernier?.texte === texte) { dernier.au = ajouterJours(lundi, 6); dernier.nombre += 1; }
    else groupes.push({ du: lundi, au: ajouterJours(lundi, 6), nombre: 1, texte });
  }
  return [
    `MES DISPONIBILITÉS, export du ${formaterDate(aujourdhui)}`,
    `Créneaux occupés du ${formaterDate(debut)} au ${formaterDate(ajouterJours(debut, SEMAINES * 7 - 1))}. Les autres heures ne sont pas notées comme occupées.`,
    '',
    'Ce qui est noté :',
    ...d.plages.map(ligneHoraire),
    ...d.calendriers.map(ligneCalendrier),
    '',
    ...groupes.map((g) => `${g.nombre > 1 ? `${g.nombre} semaines identiques, ` : 'Semaine '}du ${formaterDate(g.du)} au ${formaterDate(g.au)} :\n${g.texte}`),
  ].join('\n');
}
