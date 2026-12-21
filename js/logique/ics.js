// Lecture d'un calendrier .ics (iCalendar, RFC 5545), pour les disponibilités (F-151). Fonctions pures.
// Le résultat est une liste simple de créneaux occupés, à l'heure de l'appareil : [{ date, debut, fin, titre }].
// Ignorés : événements annulés (STATUS:CANCELLED) ou marqués "disponible" (TRANSP:TRANSPARENT), jours
// fériés, vacances et congés.
// Répétitions prises en charge : tous les jours, semaines, mois et ans, avec exceptions et occurrences déplacées.

import { jourISO } from './dates.js';

export const ICS_TAILLE_MAX = 5000000; // 5 Mo
export const ICS_CRENEAUX_MAX = 5000;

const JOUR_MS = 86400000;
const JOURS_ICS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

// Décalage (ms) d'un fuseau à un instant ; null si le fuseau est inconnu du navigateur.
const formats = new Map();
function decalage(instant, fuseau) {
  if (!formats.has(fuseau)) {
    let f = null;
    try {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone: fuseau, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
      });
    } catch { /* nom de fuseau inconnu : heure prise telle quelle */ }
    formats.set(fuseau, f);
  }
  const f = formats.get(fuseau);
  if (!f) return null;
  const p = Object.fromEntries(f.formatToParts(new Date(instant)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - instant;
}

// Heure affichée ("murale", codée comme si elle était en UTC) dans un fuseau -> instant réel (ms).
function versInstant(mur, fuseau) {
  if (fuseau === 'UTC') return mur;
  if (fuseau) {
    const d1 = decalage(mur, fuseau);
    if (d1 !== null) return mur - decalage(mur - d1, fuseau);
  }
  const d = new Date(mur); // sans fuseau : heure de l'appareil
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).getTime();
}

// "20261221T180000Z" ou "20261221" -> { mur, fuseau, journee } ou null.
function lireDate(valeur, params = {}) {
  const m = String(valeur ?? '').trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const mur = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0), Number(m[6] ?? 0));
  return { mur, fuseau: m[7] ? 'UTC' : (params.TZID ?? null), journee: m[4] === undefined };
}

// "PT1H30M", "P1D", "P1W" -> ms.
function lireDuree(valeur) {
  const m = String(valeur ?? '').match(/^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return null;
  const [s, j, h, min, sec] = m.slice(1).map((x) => Number(x ?? 0));
  return (s * 7 + j) * JOUR_MS + h * 3600000 + min * 60000 + sec * 1000;
}

// "DTSTART;TZID=Europe/Paris:20261221T180000" -> { nom, params, valeur } (un ":" entre guillemets est gardé).
function lireLigne(ligne) {
  const m = ligne.match(/^([A-Za-z0-9-]+)((?:;[^=;:]+=(?:"[^"]*"|[^";:]*))*):(.*)$/);
  if (!m) return null;
  const params = {};
  for (const p of m[2].matchAll(/;([^=;:]+)=("[^"]*"|[^";:]*)/g)) params[p[1].toUpperCase()] = p[2].replace(/"/g, '');
  return { nom: m[1].toUpperCase(), params, valeur: m[3] };
}

const texteIcs = (v) => String(v ?? '').replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').replace(/\s+/g, ' ').trim();

// Événements bruts du fichier et nom du calendrier. Les blocs imbriqués (rappels VALARM) sont sautés.
function lireEvenements(texte) {
  const lignes = texte.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const evenements = [];
  let nom = null;
  let courant = null;
  let imbrique = 0;
  for (const brute of lignes) {
    const l = lireLigne(brute);
    if (!l) continue;
    const type = l.valeur.trim().toUpperCase();
    if (l.nom === 'BEGIN') {
      if (courant) imbrique += 1;
      else if (type === 'VEVENT') courant = { EXDATE: [], RDATE: [] };
    } else if (l.nom === 'END') {
      if (courant && imbrique) imbrique -= 1;
      else if (courant) { evenements.push(courant); courant = null; }
    } else if (courant && !imbrique) {
      if (l.nom === 'EXDATE' || l.nom === 'RDATE') courant[l.nom].push(...l.valeur.split(',').map((v) => lireDate(v, l.params)).filter(Boolean));
      else courant[l.nom] ??= l;
    } else if (!courant && l.nom === 'X-WR-CALNAME') nom = texteIcs(l.valeur);
  }
  return { nom, evenements };
}

// Jours d'un mois retenus par une règle mensuelle ou annuelle (heures murales) ; BYDAY = "2MO" (2e lundi), "-1FR", "MO".
function joursDuMois(annee, mois, regle, depart, heure) {
  const premier = Date.UTC(annee, mois, 1);
  const nb = new Date(Date.UTC(annee, mois + 1, 0)).getUTCDate();
  const jours = [];
  if (regle.BYDAY) {
    for (const code of regle.BYDAY.split(',')) {
      const m = code.match(/^([+-]?\d+)?([A-Z]{2})$/);
      if (!m) continue;
      const cible = JOURS_ICS.indexOf(m[2]);
      const tous = [];
      for (let j = 1; j <= nb; j++) if (new Date(Date.UTC(annee, mois, j)).getUTCDay() === cible) tous.push(j);
      if (!m[1]) jours.push(...tous);
      else { const n = Number(m[1]); jours.push(n > 0 ? tous[n - 1] : tous[tous.length + n]); }
    }
  } else {
    const demandes = regle.BYMONTHDAY ? regle.BYMONTHDAY.split(',').map(Number) : [new Date(depart).getUTCDate()];
    jours.push(...demandes.map((j) => (j < 0 ? nb + 1 + j : j)));
  }
  return [...new Set(jours)].filter((j) => j >= 1 && j <= nb).sort((a, b) => a - b).map((j) => premier + (j - 1) * JOUR_MS + heure);
}

const PARTIES = {
  DAILY: ['BYDAY'], WEEKLY: ['BYDAY'], MONTHLY: ['BYDAY', 'BYMONTHDAY'], YEARLY: ['BYMONTH', 'BYDAY', 'BYMONTHDAY'],
};

// Débuts (heures murales) d'un événement répété jusqu'à "limite" ; null si la règle n'est pas prise en charge.
function occurrences(depart, regle, limite, auDela) {
  const permises = [...(PARTIES[regle.FREQ] ?? []), 'FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'WKST'];
  if (!PARTIES[regle.FREQ] || Object.keys(regle).some((c) => !permises.includes(c))) return null;
  if (regle.FREQ === 'YEARLY' && regle.BYDAY && !regle.BYMONTH) return null;
  const intervalle = Math.max(1, Number(regle.INTERVAL) || 1);
  const maximum = Number(regle.COUNT) || Infinity;
  const heure = ((depart % JOUR_MS) + JOUR_MS) % JOUR_MS;
  const jour0 = depart - heure;
  const d = new Date(depart);
  const jours = regle.BYDAY ? regle.BYDAY.split(',').map((c) => JOURS_ICS.indexOf(c)) : null;
  if ((regle.FREQ === 'DAILY' || regle.FREQ === 'WEEKLY') && jours?.includes(-1)) return null;
  // Début de semaine de la règle (lundi par défaut) : compte pour "une semaine sur deux".
  const debutSemaine = Math.max(0, JOURS_ICS.indexOf(regle.WKST ?? 'MO'));
  const lundi = jour0 - ((d.getUTCDay() - debutSemaine + 7) % 7) * JOUR_MS;

  const trouvees = [];
  for (let i = 0; i < 20000; i++) {
    let lot;
    let debutLot;
    if (regle.FREQ === 'DAILY') {
      debutLot = depart + i * intervalle * JOUR_MS;
      lot = !jours || jours.includes(new Date(debutLot).getUTCDay()) ? [debutLot] : [];
    } else if (regle.FREQ === 'WEEKLY') {
      debutLot = lundi + i * intervalle * 7 * JOUR_MS;
      lot = (jours ?? [d.getUTCDay()]).map((j) => debutLot + ((j - debutSemaine + 7) % 7) * JOUR_MS + heure).sort((a, b) => a - b);
    } else if (regle.FREQ === 'MONTHLY') {
      const mois = d.getUTCMonth() + i * intervalle;
      debutLot = Date.UTC(d.getUTCFullYear(), mois, 1);
      const m = new Date(debutLot);
      lot = joursDuMois(m.getUTCFullYear(), m.getUTCMonth(), regle, depart, heure);
    } else {
      const annee = d.getUTCFullYear() + i * intervalle;
      debutLot = Date.UTC(annee, 0, 1);
      const mois = regle.BYMONTH ? regle.BYMONTH.split(',').map((x) => Number(x) - 1).sort((a, b) => a - b) : [d.getUTCMonth()];
      lot = mois.flatMap((m) => joursDuMois(annee, m, regle, depart, heure));
    }
    if (debutLot > limite) break;
    for (const mur of lot) {
      if (mur < depart) continue;
      if (auDela(mur) || trouvees.length >= maximum) return trouvees;
      trouvees.push(mur);
    }
  }
  return trouvees;
}

// Jours non travaillés notés comme des cours par l'université ("Férié" de 7 h 30 à 22 h) : ils laissent du temps libre.
const JOUR_CHOME = /^(jour )?f[ée]ri[ée]$|^vacances$|^cong[ée]s?$/i;

const lireRegle = (valeur) => Object.fromEntries(valeur.toUpperCase().split(';').filter(Boolean).map((p) => p.split('=')));
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// Un créneau par jour touché : un événement de 22 h à 2 h donne deux créneaux.
function decouperParJour(debut, fin, titre) {
  const creneaux = [];
  let d = new Date(debut);
  const f = new Date(fin);
  while (d < f && creneaux.length < 500) {
    const minuit = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    creneaux.push({ date: jourISO(d), debut: hhmm(d), fin: f < minuit ? hhmm(f) : '24:00', titre });
    d = minuit;
  }
  return creneaux.filter((c) => c.fin > c.debut);
}

// Texte .ics -> { nom, creneaux, nonLus } entre deux dates incluses, ou { erreur }.
// nonLus : événements dont la répétition ou la date n'a pas pu être lue (seule la première date est gardée si possible).
export function lireIcs(texte, { du, au }) {
  if (!/BEGIN:VCALENDAR/i.test(texte ?? '')) return { erreur: "Ce fichier n'est pas un calendrier .ics." };
  const { nom, evenements } = lireEvenements(texte);
  const [a, m, j] = au.split('-').map(Number);
  const limite = Date.UTC(a, m - 1, j) + 2 * JOUR_MS; // marge de fuseau ; le tri exact se fait sur la date locale
  // Occurrences déplacées ou modifiées une par une : elles remplacent celle de la série.
  const remplacees = new Set();
  const cle = (uid, instant) => `${uid}|${instant}`;
  for (const e of evenements) {
    const r = e['RECURRENCE-ID'] && lireDate(e['RECURRENCE-ID'].valeur, e['RECURRENCE-ID'].params);
    if (r) remplacees.add(cle(e.UID?.valeur, versInstant(r.mur, r.fuseau)));
  }

  const creneaux = [];
  let nonLus = 0;
  for (const e of evenements) {
    if (/^CANCELLED$/i.test(e.STATUS?.valeur.trim() ?? '') || /^TRANSPARENT$/i.test(e.TRANSP?.valeur.trim() ?? '')) continue;
    const debut = e.DTSTART && lireDate(e.DTSTART.valeur, e.DTSTART.params);
    if (!debut) { nonLus += 1; continue; }
    const finLue = e.DTEND && lireDate(e.DTEND.valeur, e.DTEND.params);
    const duree = finLue
      ? (debut.journee ? finLue.mur - debut.mur : versInstant(finLue.mur, finLue.fuseau) - versInstant(debut.mur, debut.fuseau))
      : (e.DURATION ? lireDuree(e.DURATION.valeur) : null) ?? (debut.journee ? JOUR_MS : 0);
    if (duree <= 0) continue; // simple rappel : n'occupe pas de temps
    if (JOUR_CHOME.test(texteIcs(e.SUMMARY?.valeur))) continue;
    let departs = [debut.mur];
    if (e.RRULE && !e['RECURRENCE-ID']) {
      const regle = lireRegle(e.RRULE.valeur);
      const jusqua = regle.UNTIL ? lireDate(regle.UNTIL) : null;
      const auDela = (mur) => {
        if (!jusqua) return false;
        if (jusqua.journee) return mur >= jusqua.mur + JOUR_MS;
        return jusqua.fuseau === 'UTC' ? versInstant(mur, debut.fuseau) > jusqua.mur : mur > jusqua.mur;
      };
      const liste = occurrences(debut.mur, regle, limite, auDela);
      if (liste) departs = liste; else nonLus += 1;
    }
    departs = [...departs, ...e.RDATE.map((r) => r.mur)];
    const exclues = new Set(e.EXDATE.map((x) => versInstant(x.mur, x.fuseau)));
    const titre = (texteIcs(e.SUMMARY?.valeur) || 'Occupé').slice(0, 80);
    for (const mur of departs) {
      const instant = versInstant(mur, debut.fuseau);
      if (exclues.has(instant)) continue;
      if (!e['RECURRENCE-ID'] && remplacees.has(cle(e.UID?.valeur, instant))) continue;
      // Journée entière : jusqu'à minuit local, même le jour d'un changement d'heure.
      const fin = debut.journee ? versInstant(mur + duree, null) : instant + duree;
      creneaux.push(...decouperParJour(instant, fin, titre).filter((c) => c.date >= du && c.date <= au));
    }
    if (creneaux.length > ICS_CRENEAUX_MAX) return { erreur: `Calendrier trop chargé (${ICS_CRENEAUX_MAX} créneaux au plus).` };
  }
  creneaux.sort((x, y) => x.date.localeCompare(y.date) || x.debut.localeCompare(y.debut));
  return { nom, creneaux, nonLus };
}
