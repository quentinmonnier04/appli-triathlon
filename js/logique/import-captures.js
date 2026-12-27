// Emploi du temps lu sur des captures d'écran (F-157). Fonctions pures.
// Même principe que l'import d'un plan (F-134) : une consigne à donner à Claude avec les captures, puis sa réponse JSON
// est contrôlée ici. Le texte vient de l'extérieur : seuls les champs connus sont repris, et l'affichage échappe tout (0.3).

import { objetJson } from './import-plan.js';
import { ajouterJours, joursEntre } from './dates.js';
import { normaliserDisponibilites, periodeImport, validerPlage } from './disponibilites.js';
import { heuresDe } from './horaires.js';
import { periodesDe } from './periodes.js';

export const NOM_CAPTURES = 'Emploi du temps (captures)';
export const CRENEAUX_MAX = 1000;
const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

const ERREURS = {
  VIDE: "Colle d'abord la réponse de Claude.",
  LONG: 'Texte trop long pour un emploi du temps.',
  COUPE: 'La réponse est coupée avant la fin. Demande à Claude de la redonner en entier, puis colle tout.',
  FORMAT: "Ce texte n'est pas un emploi du temps au format de l'appli. Donne d'abord la consigne à Claude, avec tes captures.",
  RIEN: "Aucun emploi du temps trouvé dans ce texte. Donne d'abord la consigne à Claude, avec tes captures, puis colle toute sa réponse.",
};

const texteCourt = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, max) : '');

// "8h15", "8:15", "08h" -> "08:15", "08:00" ; null si ce n'est pas une heure. 24:00 = minuit en fin de journée.
export function lireHeure(v) {
  const m = /^(\d{1,2})\s*[h:]\s*(\d{2})?$/i.exec(texteCourt(v, 10));
  if (!m) return null;
  const heure = `${m[1].padStart(2, '0')}:${m[2] ?? '00'}`;
  return /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(heure) ? heure : null;
}

// Date AAAA-MM-JJ qui existe vraiment (le 30 février est refusé), ou null.
export function lireDate(v) {
  const t = texteCourt(v, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
  const d = new Date(`${t}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t ? t : null;
}

const lireJour = (v) => {
  const t = texteCourt(v, 10).toLowerCase();
  return JOURS.indexOf(t) + 1 || (/^[1-7]$/.test(t) ? Number(t) : null);
};

function lireEvenement(e) {
  const [date, debut, fin] = [lireDate(e?.date), lireHeure(e?.debut), lireHeure(e?.fin)];
  return date && debut && fin && fin > debut ? { date, debut, fin, titre: texteCourt(e.titre, 120) || 'Occupé' } : null;
}

function lireHoraire(h) {
  const jours = (Array.isArray(h?.jours) ? h.jours : [h?.jours]).map(lireJour);
  if (jours.includes(null)) return null;
  if ((h.du && !lireDate(h.du)) || (h.au && !lireDate(h.au))) return null;
  const { plage, erreurs } = validerPlage({
    titre: texteCourt(h.titre, 40) || 'Occupé', jours, debut: lireHeure(h.debut), fin: lireHeure(h.fin), periodes: [{ du: h.du, au: h.au }],
  });
  return Object.keys(erreurs).length ? null : plage;
}

// Ligne illisible, telle que Claude l'a écrite, pour la montrer (texte échappé à l'affichage).
const decrire = (x) => texteCourt([x?.titre, x?.date ?? x?.jours, x?.debut, x?.fin].flat().filter(Boolean).join(' '), 100) || 'une ligne vide';

const sansDoublon = (liste) => [...new Map(liste.map((x) => [JSON.stringify(x), x])).values()];

// Réponse de Claude -> { evenements, horaires, du, au, illisibles, anciens } ou { erreur }.
// evenements : créneaux datés ; horaires : créneaux répétés chaque semaine ; du, au : dates montrées par les captures.
export function lireCaptures(texte, aujourdhui) {
  const { objet, code } = objetJson(texte, ['evenements', 'horaires']);
  if (code) return { erreur: ERREURS[code] };
  const bruts = Array.isArray(objet.evenements) ? objet.evenements : [];
  const fixes = Array.isArray(objet.horaires) ? objet.horaires : [];
  if (bruts.length + fixes.length > CRENEAUX_MAX) return { erreur: `Trop de créneaux d'un coup (${CRENEAUX_MAX} au plus). Importe tes captures en plusieurs fois.` };
  const illisibles = [];
  const garder = (liste, lire) => liste.map((x) => { const lu = lire(x); if (!lu) illisibles.push(decrire(x)); return lu; }).filter(Boolean);
  const lus = sansDoublon(garder(bruts, lireEvenement)).sort((a, b) => a.date.localeCompare(b.date) || a.debut.localeCompare(b.debut));
  const horaires = sansDoublon(garder(fixes, lireHoraire));
  const periode = periodeImport(aujourdhui);
  const evenements = lus.filter((e) => e.date >= periode.du && e.date <= periode.au);
  const horsPeriode = lus.length - evenements.length;
  if (!evenements.length && !horaires.length) {
    if (horsPeriode) return { erreur: "Les dates lues sont trop loin d'aujourd'hui. Vérifie avec Claude la semaine et l'année de tes captures." };
    return { erreur: illisibles.length ? 'Aucun créneau lisible dans cette réponse.' : 'Claude n\'a trouvé aucun créneau occupé sur tes captures.' };
  }
  // Période montrée par les captures : élargie aux créneaux lus, et ignorée si elle est invraisemblable.
  let [du, au] = [lireDate(objet.du), lireDate(objet.au)];
  const dates = evenements.map((e) => e.date);
  if (!du || !au || au < du || joursEntre(du, au) > 400) [du, au] = [dates[0] ?? null, dates[dates.length - 1] ?? null];
  if (dates.length) {
    if (dates[0] < du) [du] = dates;
    if (dates[dates.length - 1] > au) au = dates[dates.length - 1];
  }
  return { evenements, horaires, du: dates.length ? du : null, au: dates.length ? au : null, illisibles, horsPeriode };
}

const empreinte = (p) => JSON.stringify([p.titre, heuresDe(p).map((h) => [h.jours, h.debut, h.fin]), p.dates ?? null, periodesDe(p)]);
const memeHoraire = (a, b) => empreinte(a) === empreinte(b);

// Ajoute les créneaux choisis. Les créneaux déjà importés par capture entre du et au sont remplacés (semaine recapturée),
// les autres semaines restent. Un horaire déjà présent n'est pas ajouté deux fois.
export function ajouterCaptures(disponibilites, { evenements, horaires, du, au }, { nouvelId, maintenant }) {
  const d = normaliserDisponibilites(disponibilites);
  const nouvelles = horaires.filter((h) => !d.plages.some((p) => memeHoraire(p, h))).map((h) => ({ ...h, id: nouvelId() }));
  const plages = [...d.plages, ...nouvelles];
  if (!du) return { ...d, plages };
  const ancien = d.calendriers.find((c) => c.captures);
  const gardes = (ancien?.evenements ?? []).filter((e) => e.date < du || e.date > au);
  const calendrier = {
    id: ancien?.id ?? nouvelId(), nom: NOM_CAPTURES, captures: true, importe_le: maintenant,
    evenements: [...gardes, ...evenements].sort((a, b) => a.date.localeCompare(b.date) || a.debut.localeCompare(b.debut)),
  };
  return { ...d, plages, calendriers: ancien ? d.calendriers.map((c) => (c === ancien ? calendrier : c)) : [...d.calendriers, calendrier] };
}

const MODELE = {
  du: '2027-01-04', au: '2027-01-10',
  evenements: [{ date: '2027-01-04', debut: '08:00', fin: '09:30', titre: 'TD Maths' }],
  horaires: [{ titre: 'Travail', jours: ['lundi', 'mardi'], debut: '09:00', fin: '17:00', du: '2027-01-04', au: '2027-06-30' }],
};

// Texte à donner à Claude avec les captures.
export function consigneCaptures(aujourdhui) {
  return `Voici des captures d'écran de mon emploi du temps. Relève tous les créneaux où je suis occupé (cours, travail, examens, rendez-vous) pour que je les entre dans mon application.

Aujourd'hui : ${aujourdhui}. Mes captures concernent normalement les semaines proches, entre le ${ajouterJours(aujourdhui, -30)} et le ${ajouterJours(aujourdhui, 400)}.

Réponds avec un seul bloc de code JSON, complet et valide, sans commentaire dedans, exactement dans ce format (les valeurs sont un exemple) :

${JSON.stringify(MODELE, null, 1)}

Règles :
- "evenements" : un créneau par cours ou rendez-vous daté. "date" au format AAAA-MM-JJ, "debut" et "fin" au format hh:mm sur 24 heures.
- "du" et "au" : premier et dernier jour montrés par les captures, jours libres compris.
- "horaires" : seulement pour un emploi du temps qui se répète chaque semaine et ne montre aucune date. "jours" : lundi à dimanche. "du" et "au" sont facultatifs. Ne mets pas le même créneau dans les deux listes. Une liste sans rien est [].
- Lis les heures sur l'échelle de la grille quand elles ne sont pas écrites dans la case. Regarde bien où chaque case commence et finit.
- Ignore les jours fériés, les vacances et les créneaux annulés ou libres.
- N'invente rien. Si la semaine, l'année ou une heure n'est pas lisible, pose-moi la question avant de donner le JSON.
- "titre" : court, sans nom de personne.`;
}
