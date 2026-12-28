// Description écrite d'une séance -> étapes structurées (F-168, D-78). Fonctions pures.
// "15' échauffement, 5 x 3 min à 250 W, récup 2 min, retour au calme" devient les blocs de l'éditeur (logique/seance.js).
// Rien n'est deviné en silence : ce que le texte ne dit pas (récupération, zone...) est listé dans "suppositions".
// Méthode : le texte est normalisé, les intensités (watts, %, allures, bpm, zones) deviennent des marques "@z4", "@w250"...
// pour ne pas être prises pour des durées, puis le texte est coupé en morceaux lus un par un.

import { cibleParDefaut, dureeTexte, validerSeance } from './seance.js';
import { barresSeance } from './graphique-seance.js';

const BLOCS_MAX_SEANCE = 40;
const SPORTS_LUS = ['CAP', 'VELO', 'NATATION', 'AUTRE'];

// --- Normalisation ---

function normaliser(texte, sport) {
  let t = String(texte ?? '').replace(/\r\n?/g, '\n').replace(/\bR(?=\s*[=:]?\s*\d)/g, ' @j1 r ') // "R" : entre les séries, "r" : entre les répétitions
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[\u00d7*]/g, 'x').replace(/[\u2019\u2018\u2032`\u00b4]/g, "'")
    .replace(/[\u2033]|''/g, '"').replace(/[\u2013\u2014\u2212]/g, '-').replace(/\u2264|<=?/g, ' ').replace(/[\u2248\u223c]/g, '~')
    .replace(/\u00ab[^\u00bb]*\u00bb|\u201c[^\u201d]*\u201d/g, ' ') // noms de séances cités
    .replace(/^\s*(?:[-\u2022]\s+|\d{1,2}[.)]\s+)/gm, ''); // puces
  // Phrases sans rapport avec les étapes : séance proche sur un home trainer, nutrition, solution de rechange.
  t = t.split(/(?<=[.\n])(?=\s|$)|\n/).filter((p) => !/mywhoosh|zwift|nutrition|glucides|\bboire\b|^\s*sinon\b|\bne pas\b|(?<!\br\s*|recup\w*\s*)=/.test(p)).join('\n');
  t = t.replace(/(?<![\d.,x])(\d{1,2}) (\d{3})(?=\s*m\b)/g, '$1$2') // "1 500 m"
    .replace(/~\s*\d+(?:[.,]\d+)?\s*km\b(?!\/)/g, ' ') // total annoncé
    .replace(/(?:cadence\s*)?\d+(?:\s*-\s*\d+)?\s*(?:tr\/min|tr\b|rpm)|cadence\s*\d+(?:\s*-\s*\d+)?/g, ' cadence ')
    .replace(/(?:departs?\s+)?(?:toutes?|tous)\s+les\s+\d+\S*(?:\s*(?:min|sec|s|m)\b)?/g, ' ')
    .replace(/(?:en\s+)?(?:moins|plus)\s+de\s+\d+\S*(?:\s*(?:min|sec|s)\b)?/g, ' ');
  // En natation, "200 nl, 100 souple" : des mètres.
  if (sport === 'NATATION') t = t.replace(/(?<=^|[,+;]|\bpuis)([ \t]*)(\d{2,4})(?=[ \t]*(?:$|,|[a-z]))(?!\s*(?:x|m|metres?|min|mn|minutes?|s|sec|secondes?|h|km|w)\b)/gm, (m, e, n) => (Number(n) % 25 ? m : `${e}${n}m`));
  t = marquerIntensites(t, sport);
  return t
    .replace(/(\d+)\s*(?:lignes?\s+droites?|accelerations?|sprints?|cotes?)\s+(?:de\s+)?(?=\d)/g, '$1x @z5 ')
    .replace(/(\d+)\s*(?:lignes?\s+droites?|accelerations?|sprints?)/g, '$1x 20" @z5')
    .replace(/(\d+)\s*(?:fois|(?:series?|repetitions?|blocs?|intervalles?|efforts?)\s+(?:de|d'))\s*(?=[\d(])/g, '$1x ')
    .replace(/(\d+)\s*x\s*(?=[\d(@])/g, '$1x ')
    .replace(/(\d+x )(@z5) (\d+(?:\s*(?:minutes?|min|secondes?|sec|km|m|s)\b|['"])?)/g, '$1$3 $2')
    .replace(/(?<!\d):|:(?!\d)/g, ' ').replace(/(?<![\w@])r(?=\d)/g, 'r ');
}

const moyenne = (a, b) => (b ? (Number(a) + Number(b)) / 2 : Number(a));

function marquerIntensites(texte, sport) {
  const plage = '(\\d+)(?:\\s*(?:-|a)\\s*(\\d+))?';
  // "3x8 à 230 W" n'est pas une plage de 8 à 230 W : les deux bornes doivent être proches.
  const marque = (lettre) => (m, a, b) => (b && Number(a) < Number(b) / 2 ? ` ${a} @${lettre}${b} ` : ` @${lettre}${Math.round(moyenne(a, b))} `);
  const allure = "(\\d{1,2})\\s*(?:'|:|min)\\s*(\\d{2})\"?";
  const vitesse = (lettre) => (m, min1, s1, min2, s2) => {
    const s = Number(min1) * 60 + Number(s1);
    return ` @${lettre}${Math.round(moyenne(s, min2 ? Number(min2) * 60 + Number(s2) : 0))} `;
  };
  const plageAllure = `${allure}(?:\\s*(?:-|a)\\s*${allure})?`;
  let t = texte
    .replace(new RegExp(`~?\\s*${plageAllure}\\s*(?:min)?\\s*(?:/|au|par)\\s*km\\b`, 'g'), vitesse('k'))
    .replace(new RegExp(`~?\\s*${plageAllure}\\s*(?:min)?\\s*(?:/|au|par|aux)\\s*(?:les\\s+)?100(?:\\s*m\\b)?`, 'g'), vitesse('c'))
    .replace(/css\s*([+-])\s*(\d+)\s*(?:"|s\b|sec\b)?/g, (m, signe, n) => ` @${signe === '+' ? 'l' : 'r'}${n} `)
    .replace(new RegExp(`${plage}\\s*(?:w|watts?)\\b`, 'g'), marque('w'))
    .replace(new RegExp(`${plage}\\s*%\\s*(?:de\\s+(?:la\\s+|ma\\s+)?)?(vma|pma|css|fc\\s*max|fcm|fc)?`, 'g'), (m, a, b, base) => {
      const lettre = { vma: 'v', pma: 'p', css: 's', fc: 'h', fcm: 'h' }[base?.replace(/\s*max/, '')] ?? (sport === 'VELO' ? 'f' : 's');
      return marque(lettre)(m, a, b);
    })
    .replace(new RegExp(`(?:fc\\s*)?${plage}\\s*bpm\\b|fc\\s*${plage}`, 'g'), (m, a, b, c, d) => marque('b')(m, a ?? c, a ? b : d))
    .replace(/\b(?:zone|z)\s*([1-7])(?:\s*(?:-|a|\/)\s*z?\s*[1-7](?![\d'"]|\s*(?:x|min|h|km|m)\b))?(?!\d)/g, (m, z) => ` @z${Math.min(5, Number(z))} `)
    .replace(/\brpe\s*(\d{1,2})(?:\s*(?:-|a)\s*\d{1,2})?(?:\s*\/\s*10)?/g, (m, n) => ` @z${Math.min(5, Math.max(1, Math.ceil(Number(n) / 2)))} `)
    .replace(/allure\s+(?:du\s+|de\s+|sur\s+)?(3|5)\s*(?:km|k)\b/g, ' @z5 ').replace(/allure\s+(?:du\s+|de\s+|sur\s+)?10\s*(?:km|k)\b/g, ' @z4 ');
  // Allure sans unité : "à 4'20" en course (2'30 à 8'00 au km), "à 1'52" ou "~1'52" en natation (aux 100 m).
  if (sport === 'NATATION' || sport === 'CAP') {
    t = t.replace(/(?:~|\ba\s+)~?\s*(\d)'(\d{2})"?(?!\d|\s*de\s+(?:recup|repos))/g, (m, a, b) => {
      const s = Number(a) * 60 + Number(b);
      if (sport === 'NATATION') return s >= 50 && s <= 240 ? ` @c${s} ` : m;
      return s >= 150 && s <= 480 ? ` @k${s} ` : m;
    });
  }
  return t.replace(/~/g, ' ');
}

// --- Quantités ---

const UNITE = {
  heures: /(\d{1,2})\s*(?:heures?|h)(?![a-z])(?:\s*(\d{1,2})(?!\d|\s*(?:x|km|m\b|"|@))(?:\s*(?:minutes?|min|mn)\b|')?)?/y,
  minutes: /(\d{1,3})\s*(?:(?:minutes?|min|mn)(?![a-z])|')(?:\s*(\d{2})(?:\s*(?:secondes?|sec|s)\b|"|(?!\w|\s*(?:x|m|km|min|mn|h|metres?|series?|fois)\b|\s*['@/-])))?/y,
  secondes: /(\d{1,3})\s*(?:(?:secondes?|sec|s)(?![a-z])|")/y,
  km: /(\d{1,3}(?:[.,]\d+)?)\s*(?:km|kilometres?)(?![a-z])/y,
  metres: /(\d{1,5})\s*(?:metres?|m)(?![a-z\d])/y,
};

// Quantité écrite exactement à la position i : { e: { duree_s } | { distance_m }, fin } ou null.
function quantiteA(t, i, sport) {
  const essai = (nom, p) => { UNITE[nom].lastIndex = p; const m = UNITE[nom].exec(t); return m && { m, fin: UNITE[nom].lastIndex }; };
  // "30-40'" ou "10 à 15 min" : le milieu.
  const plage = /(\d{1,4})\s*(?:-|a)\s*(?=\d)/y;
  plage.lastIndex = i;
  const p = plage.exec(t);
  if (p) {
    const q = quantiteA(t, plage.lastIndex, sport);
    const unite = q && /^\d+(?:[.,]\d+)?\s*(.*)$/.exec(t.slice(plage.lastIndex, q.fin))[1];
    const bas = q && quantiteA(`${p[1]}${unite}`, 0, sport);
    if (bas && !/\d/.test(unite)) {
      const cle = Object.keys(q.e)[0];
      return { e: { [cle]: Math.round((q.e[cle] + (bas.e[cle] ?? q.e[cle])) / 2) }, fin: q.fin };
    }
  }
  let r = essai('heures', i);
  if (r) return { e: { duree_s: Number(r.m[1]) * 3600 + Number(r.m[2] ?? 0) * 60 }, fin: r.fin };
  r = essai('minutes', i);
  if (r) return { e: { duree_s: Number(r.m[1]) * 60 + Number(r.m[2] ?? 0) }, fin: r.fin };
  r = essai('secondes', i);
  if (r) return { e: { duree_s: Number(r.m[1]) }, fin: r.fin };
  r = essai('km', i);
  if (r) return { e: { distance_m: Math.round(Number(r.m[1].replace(',', '.')) * 1000) }, fin: r.fin };
  r = essai('metres', i);
  // Hors natation, "10m" veut dire 10 minutes : personne ne court une étape de 10 mètres.
  if (r) return { e: sport !== 'NATATION' && Number(r.m[1]) < 30 ? { duree_s: Number(r.m[1]) * 60 } : { distance_m: Number(r.m[1]) }, fin: r.fin };
  return null;
}

// Première quantité du texte à partir de "depuis" : { e, debut, fin } ou null.
function trouverQuantite(t, sport, depuis = 0) {
  for (const m of t.matchAll(/(?<![\w@.,])\d+/g)) {
    if (m.index < depuis) continue;
    const q = quantiteA(t, m.index, sport);
    if (q && (q.e.duree_s > 0 || q.e.distance_m > 0)) return { ...q, debut: m.index };
  }
  return null;
}

// --- Intensité ---

const zoneSelon = (valeur, bornes) => { const i = bornes.slice(0, 4).findIndex((b) => valeur <= b); return i === -1 ? 5 : i + 1; };
const BORNES = { f: [55, 75, 90, 105], s: [78, 88, 94, 100], v: [65, 75, 85, 94], p: [42, 57, 70, 85], h: [68, 78, 87, 93] };
const MOTS = [
  [5, /\bvo2|\bpma\b|\bvma\b|\ba fond\b|\bsprint|\bmaxi?\b|\brapides?\b|\bvifs?\b|\bvite\b|\bcotes?\b|\btres dur|\bfort\b|\b3000\b/],
  [4, /\bseuil\b|\bthreshold\b|\bcss\b|\bsoutenue?s?\b|\bdure?s?\b|\bcruise\b/],
  [3, /\btempo\b|\bsweet ?spot\b|\ballure (?:de )?(?:course|semi|marathon|specifique|cible|im|70)|\brythme\b/],
  [1, /\btres (?:facile|souple)|\brecup|\btrot|\bmarche\b/],
  [2, /\bendurance\b|\bfaciles?\b|\bfooting\b|\baisance\b|\bef\b|\bfond\b|\bfondamentale\b|\beducatifs?\b|\btechnique\b|\bprogressifs?\b|\bjambes\b|\bpull\b|\bsouples?\b|\btranquille\b|\bechauff|\bcadence\b/],
];

// Zone (1 à 5) d'un morceau de texte : valeur chiffrée d'abord, comparée aux seuils et zones du profil, sinon les mots.
// { zone, cible } ; manque = seuil absent du profil pour une valeur chiffrée.
function lireIntensite(t, { sport, reglages: r }) {
  const v = Object.fromEntries([...t.matchAll(/@([a-z])(\d+)/g)].reverse().map((m) => [m[1], Number(m[2])]));
  const bornes = (zones, defaut) => (zones?.length >= 4 ? zones : defaut);
  let manque = null;
  const cible = 'w' in v || 'f' in v || 'p' in v ? 'POWER' : 'k' in v || 'c' in v || 'l' in v || 'r' in v || 's' in v || 'v' in v ? 'PACE' : 'b' in v || 'h' in v ? 'HR' : null;
  if ('z' in v) return { zone: v.z, cible, manque };
  if ('w' in v) {
    if (r?.ftp_w > 0) return { zone: zoneSelon((v.w / r.ftp_w) * 100, bornes(r.zones_puissance, BORNES.f)), cible, manque };
    manque = 'FTP';
  }
  if ('f' in v) return { zone: zoneSelon(v.f, bornes(r?.zones_puissance, BORNES.f)), cible, manque: null };
  if ('p' in v) return { zone: zoneSelon(v.p, BORNES.p), cible, manque: null };
  if ('k' in v || 'c' in v) {
    if (r?.allure_seuil_ms > 0) {
      const ms = 'k' in v ? 1000 / v.k : 100 / v.c;
      return { zone: zoneSelon((ms / r.allure_seuil_ms) * 100, bornes(r.zones_allure, BORNES.s)), cible, manque: null };
    }
    manque = sport === 'NATATION' ? 'CSS' : 'allure seuil';
  }
  if ('l' in v) return { zone: v.l <= 5 ? 4 : 3, cible, manque: null };
  if ('r' in v) return { zone: v.r <= 5 ? 4 : 5, cible, manque: null };
  if ('s' in v) return { zone: zoneSelon(v.s, bornes(r?.zones_allure, BORNES.s)), cible, manque: null };
  if ('v' in v) return { zone: zoneSelon(v.v, BORNES.v), cible, manque: null };
  const mot = MOTS.find(([, motif]) => motif.test(t));
  if (mot) return { zone: mot[0], cible, manque };
  if ('h' in v) return { zone: zoneSelon(v.h, BORNES.h), cible, manque };
  if ('b' in v) {
    if (r?.zones_fc?.length >= 4) return { zone: zoneSelon(v.b, r.zones_fc), cible, manque };
    manque = 'zones de FC';
  }
  return { zone: null, cible, manque };
}

// --- Découpage et lecture des morceaux ---

const ECHAUFFEMENT = /echauff|mise en (?:route|train|jambes?|action)|\bwarm/;
const RETOUR = /retour (?:au|a) calme|\brac\b|\bcool ?down|decrassage/;
const MARQUE_RECUP = /(?<![\w@])(?:r(?=\s*=?\s*\d)|recup\w*|repos|rec(?![a-z])|trot\w*|marche\w*)/;
const ENTRE_SERIES = /@j1|entre\s+(?:les\s+|chaque\s+|deux\s+)?(?:series?|blocs?)/;

// Texte -> [{ t, inclus }] ; inclus : introduit par "avec", "dont" (compris dans ce qui précède). Rien n'est coupé
// dans une parenthèse.
function decouper(texte) {
  const prepare = texte
    .replace(/\b(?:puis|ensuite|suivie?s? (?:de|d'|par))/g, '|')
    .replace(/\b(?:avec|dont|incluant|comprenant|y compris)\s+(?=\d+\s*(?:x|a\s+\d+\s+derni|derni))/g, '&')
    .replace(/\bet\s+(?=retour au calme|rac\b|\d+x )/g, '|')
    .replace(/(?<=[\w'"])\s+(?=\d+x )/g, (m, i, tout) => (/(?:\d+x\s*|\()$/.test(tout.slice(0, i + m.length)) || !/\d/.test(tout.slice(0, i).split(/[|&,\n(]/).pop().replace(/@\w+/g, '')) ? m : '|'))
    // Texte dicté sans virgule : "... récup 2 min 10 min retour au calme", "... récup 2 min retour au calme 10 min".
    .replace(/(?<=[\w'"]) +(?=(?:retour au calme|rac\b)\s*(?:de\s+)?\d)/g, '|')
    .replace(/(?<=[\w'"]) +(?=\d+\s*(?:min(?:utes?)?|'|metres?|m|km)\s*(?:de\s+|d')?(?:retour au calme(?!\s*\|?\s*(?:de\s+)?\d)|rac\b|souples?\b|faciles?\b|cool\b|footing\b))/g,
      (m, i, tout) => (/(?:recup\w*|repos|(?<![\w@])r|x|a|-|=)\s*(?:de|=)?$/.test(tout.slice(0, i)) ? m : '|'))
    .replace(/(?<=[\w'"]) +(?=retour au calme|rac\b)/g, (m, i, tout) => (/(?:^|[|,\n&+;.])[^|,\n&+;.]*\d\s*(?:min(?:utes?)?|'|metres?|m|km)(?:\s+de)?$/.test(tout.slice(0, i)) && !/x |recup/.test(tout.slice(0, i).split(/[|,\n&+;.]/).pop()) ? m : '|'));
  const morceaux = [];
  let niveau = 0;
  let courant = '';
  let inclus = false;
  const fermer = (suivantInclus) => { if (courant.trim()) morceaux.push({ t: courant.trim(), inclus }); courant = ''; inclus = suivantInclus; };
  for (let i = 0; i < prepare.length; i += 1) {
    const c = prepare[i];
    if (c === '(') niveau += 1;
    if (c === ')') niveau = Math.max(0, niveau - 1);
    if (c === '\n') { niveau = 0; fermer(false); continue; }
    const separe = c === '|' || c === '&' || c === ';' || (c === ',' && !/\d,\d/.test(prepare.slice(i - 1, i + 2)))
      || (c === '.' && /\s|$/.test(prepare[i + 1] ?? ' ')) || c === '+';
    if (!niveau && separe) fermer(c === '&');
    else courant += '|&'.includes(c) ? ' ' : c;
  }
  fermer(false);
  return morceaux;
}

// Parenthèse ouverte en i -> { dedans, apres }.
function parenthese(t, i) {
  let niveau = 0;
  for (let j = i; j < t.length; j += 1) {
    if (t[j] === '(') niveau += 1;
    if (t[j] === ')') { niveau -= 1; if (!niveau) return { dedans: t.slice(i + 1, j), apres: t.slice(j + 1) }; }
  }
  return { dedans: t.slice(i + 1), apres: '' };
}

// Quantité d'un effort, au besoin sans unité ("10x400" en mètres, "3x8" en minutes, "10x30" en secondes).
function quantiteEffort(corps, n, sport) {
  const q = trouverQuantite(corps, sport);
  if (q && q.debut <= 30) return q;
  const m = corps.match(/^\s*(\d{1,4})(?![\w'"/]|\s*\/)/);
  if (!m) return null;
  const v = Number(m[1]);
  const fin = m[0].length;
  if (sport === 'NATATION') return v >= 25 ? { e: { distance_m: v }, fin, devine: true } : null;
  if (v >= 100) return { e: { distance_m: v }, fin, devine: true };
  return v > 0 ? { e: { duree_s: n * v <= 90 ? v * 60 : v }, fin, devine: true } : null;
}

// Récupération écrite dans un texte : { e, texte, series } ou null.
function lireRecup(t, sport) {
  const m = MARQUE_RECUP.exec(t);
  const series = ENTRE_SERIES.test(t);
  const avant = trouverQuantite(t, sport);
  if (avant && (series || /^\s*(?:de\s+|d'|en\s+)?(?:recup|repos|trot|marche|jog|entre\b)/.test(t.slice(avant.fin)))) return { e: avant.e, texte: t.slice(avant.debut), series };
  if (!m) return null;
  const debut = m.index + m[0].length;
  const q = trouverQuantite(t, sport, debut);
  if (q) return { e: q.e, texte: t.slice(m.index), series };
  const nu = t.slice(debut).match(/^\s*=?\s*(\d{1,3})(?![\w'"])/); // "r20" : secondes, "r2" : minutes
  if (nu) return { e: { duree_s: Number(nu[1]) > 10 ? Number(nu[1]) : Number(nu[1]) * 60 }, texte: t.slice(m.index), series };
  return { e: null, texte: t.slice(m.index), series };
}

// "3x 10x 30" @w340 / 30" @w130 r2'" -> { series, n, etapes: [{ e, texte }], recup, recupSeries, devine } ou null.
function lireSerie(t, sport) {
  const m = /(?<![\w@])(\d{1,2})x /.exec(t);
  if (!m) return null;
  const avant = t.slice(0, m.index);
  if (avant.split('(').length > avant.split(')').length) return null; // "(dont 3x 1' fort)" : précision, pas une étape
  let n = Number(m[1]);
  let series = 1;
  let corps = t.slice(m.index + m[0].length).trim();
  let recupSeries = null;
  let suite = '';
  const deballer = () => { if (corps.startsWith('(')) { const p = parenthese(corps, 0); corps = p.dedans.trim(); suite = `${p.apres} ${suite}`; return true; } return false; };
  let groupe = deballer();
  const interieur = /^(\d{1,2})x /.exec(corps);
  if (interieur) {
    series = n;
    n = Number(interieur[1]);
    const externe = groupe ? lireRecup(suite, sport) : null;
    if (externe) { recupSeries = externe.e; suite = ''; }
    corps = corps.slice(interieur[0].length).trim();
    groupe = deballer();
  }
  if (!n || !series) return null;
  let recup = null;
  const noterRecup = (r) => { if (r.series && series > 1) recupSeries = r.e ?? recupSeries; else recup = r; };

  // "30/30" : secondes d'effort et de récupération.
  const paire = corps.match(/^(\d{2})\s*"?\s*\/\s*(\d{2})(?![\w'])"?/);
  if (paire && Number(paire[1]) <= 90) {
    const reste = `${corps.slice(paire[0].length)} ${suite}`;
    const r = lireRecup(reste, sport);
    if (r && series > 1) recupSeries = r.e;
    return { series, n, etapes: [{ e: { duree_s: Number(paire[1]) }, texte: `${avant} ${reste} @x` }, { e: { duree_s: Number(paire[2]) }, texte: 'recup' }], recup: null, recupSeries };
  }
  // Plusieurs étapes dans une répétition : "(3' @z4 + 2' @z2)" ou "30" ... / 30" ...".
  const parties = corps.split(groupe ? /\s*(?:\/|\+|,|;|\bet\b|&|\|)\s*/ : /\s*\/\s*/).map((x) => x.trim()).filter(Boolean);
  const lues = parties.map((texte) => ({ q: trouverQuantite(texte, sport), texte }));
  if (parties.length > 1 && lues.every((p) => p.q)) {
    const r = lireRecup(suite, sport);
    if (r) noterRecup(r);
    return { series, n, etapes: lues.map((p) => ({ e: p.q.e, texte: p.texte })), recup, recupSeries };
  }
  if (groupe) { corps = `${corps} ${suite}`; }

  const q = quantiteEffort(corps, n, sport);
  if (!q) return null;
  let reste = corps.slice(q.fin);
  // Parenthèses : une récupération, des chiffres utiles (marques @) ou des mots ; jamais une nouvelle étape.
  for (let i = reste.indexOf('('); i !== -1; i = reste.indexOf('(')) {
    const { dedans, apres } = parenthese(reste, i);
    const r = trouverQuantite(dedans, sport) || MARQUE_RECUP.test(dedans) ? lireRecup(/\bsouple/.test(dedans) ? `recup ${dedans}` : dedans, sport) : null;
    if (r) noterRecup(r);
    reste = `${reste.slice(0, i)} ${r ? '' : /(?<![\w@])\d/.test(dedans) ? (dedans.match(/@\w\d+/g) ?? []).join(' ') : dedans} ${apres}`;
  }
  // "3x12' en alternant 2' ... et 1' ..." : chaque répétition contient des alternances.
  const alterne = reste.match(/altern\w*\s+(.*)$/);
  if (alterne && q.e.duree_s) {
    const deux = alterne[1].split(/\s*(?:\bet\b|\/)\s*/).map((texte) => ({ q: trouverQuantite(texte, sport), texte }));
    const tour = deux.length === 2 && deux.every((d) => d.q?.e.duree_s) ? deux[0].q.e.duree_s + deux[1].q.e.duree_s : 0;
    const tours = tour ? Math.round(q.e.duree_s / tour) : 0;
    if (tours > 0) return { series: n, n: tours, etapes: deux.map((d) => ({ e: d.q.e, texte: d.texte })), recup: null, recupSeries: recup?.e ?? recupSeries, alternance: true };
  }
  const r = lireRecup(reste, sport);
  if (r) { noterRecup(r); reste = reste.slice(0, reste.length - r.texte.length); }
  return { series, n, etapes: [{ e: q.e, texte: `${avant} ${corps.slice(0, q.debut ?? 0)} ${reste}` }], recup, recupSeries, devine: q.devine ? q.e : null };
}

// Pyramide "1-2-3-2-1 min" ou "400/800/400 m" : quantités, ou null.
function lirePyramide(t, sport) {
  const m = t.match(/(?<![\w@])\d+(?:\s*(?:min|km|sec|s|m)\b|['"])?(?:\s*[-/]\s*\d+(?:\s*(?:min|km|sec|s|m)\b|['"])?){2,}/);
  if (!m) return null;
  const unite = m[0].match(/(min|km|sec|s|m|['"])\s*$/)?.[1];
  if (!unite) return null;
  const etapes = m[0].split(/\s*[-/]\s*/).map((x) => quantiteA(/^\d+$/.test(x) ? `${x}${unite}` : x, 0, sport)?.e);
  return etapes.every(Boolean) ? { etapes, reste: t.replace(m[0], ' ') } : null;
}

// --- Assemblage ---

// Description (et titre) d'une séance -> { blocs, suppositions } ou null si le texte ne décrit pas d'intervalles.
// duree_s : durée totale connue, pour compléter ce qui manque autour des intervalles ; reglages : seuils et zones du sport
// (api/profil.js), ou null.
export function blocsDepuisDescription(description, { sport, titre = '', duree_s = null, reglages = null } = {}) {
  if (!SPORTS_LUS.includes(sport)) return null;
  const texte = String(description ?? '').slice(0, 4000);
  // Des étapes au format d'Intervals.icu ("- 10m Z2") partent déjà structurées : on n'y touche pas.
  if (/^\s*-\s+(?:[^\d\n]*\s)?(?:\d+(?:h|m|s|km|mtr))+(?:\s|$)/m.test(texte)) return null;
  const contexte = { sport, reglages, titre: normaliser(titre, sport) };
  return assembler(normaliser(texte, sport), contexte, duree_s) ?? (/\dx /.test(normaliser(texte, sport)) || !/\dx /.test(contexte.titre) ? null
    : assembler(`${normaliser(texte, sport)}\n${contexte.titre}`, contexte, duree_s));
}

function assembler(texte, contexte, dureeConnue) {
  const { sport, reglages, titre } = contexte;
  const natation = sport === 'NATATION';
  const suppositions = new Set();
  const allures = reglages?.allure_seuil_ms > 0 ? { [sport]: reglages.allure_seuil_ms } : {};
  const dureeBlocs = (blocs) => barresSeance({ sport, blocs }, allures).total_s;
  const dureeEtape = (e) => dureeBlocs([{ type: 'CONTINU', etape: e }]);
  const items = lireItems(texte, sport);
  // Durée totale : celle de la séance, sinon celle du titre ("Sortie longue 1h40").
  const dansTitre = titre.match(/(?<![\w@]|x )(\d+h(?:\d{2})?|\d{2,3}')\s*$/);
  const totalConnu = dureeConnue > 0 ? dureeConnue : dansTitre ? trouverQuantite(dansTitre[1], sport)?.e.duree_s ?? null : null;
  if (!items.some((x) => x.serie)) {
    // Sans répétition : seulement une suite d'au moins deux étapes, dont une plus dure que l'endurance.
    const etapes = items.filter((x) => x.e);
    const autour = totalConnu && items.some((x) => !x.e && !x.role && (lireIntensite(x.texte, contexte).zone ?? 9) <= 2);
    if (etapes.length + (autour ? 1 : 0) < 2 || !etapes.some((x) => (lireIntensite(x.texte, contexte).zone ?? 0) >= 3)) return null;
  }

  const intensite = (t) => {
    const i = lireIntensite(t, contexte);
    if (i.manque) suppositions.add(`Seuil inconnu (${i.manque}) : zones estimées d'après le texte.`);
    return { ...i, texte: t };
  };
  const cibles = items.flatMap((x) => (x.serie ? x.serie.etapes.map((s) => s.texte) : [x.texte])).map((t) => lireIntensite(t, contexte).cible);
  const cibleSeance = (sport === 'VELO' && cibles.includes('POWER') ? 'POWER' : null) ?? cibleParDefaut(sport);

  // Zone d'un effort sans intensité écrite : le titre ("VO2 5x3'"), sinon la durée de l'effort.
  const zoneEffort = (i, e) => {
    // Un effort de 20 min ou plus "à fond" se tient au seuil, pas en zone 5.
    if (i.zone) return i.zone === 5 && !i.cible && !/@z5/.test(i.texte) && dureeEtape(e) >= 1200 ? 4 : i.zone;
    const zoneTitre = lireIntensite(titre, contexte).zone;
    if (zoneTitre >= 3) return zoneTitre;
    const d = dureeEtape(e);
    const zone = d <= 210 ? 5 : d <= 1200 ? 4 : 3;
    suppositions.add(`Intensité non précisée : zone ${zone} choisie d'après la durée de l'effort.`);
    return zone;
  };
  const recupParDefaut = (e, zone) => {
    if (natation) return zone >= 3 || dureeEtape(e) <= 90 ? 20 : 30;
    const d = dureeEtape(e);
    if (zone <= 2) return 60;
    return d <= 45 ? 60 : d <= 200 ? Math.round(d / 30) * 30 : Math.min(300, Math.max(60, Math.round(d / 60) * 30));
  };
  const etapeRecup = (r) => ({ ...r, zone: natation && r.duree_s ? null : 1 });
  const continu = (e, zone, cible = cibleSeance) => ({ type: 'CONTINU', cible, etape: { ...e, zone } });

  function blocsSerie({ series, n, etapes, recup, recupSeries, devine, alternance, pyramide }) {
    if (pyramide) {
      const i = intensite(etapes[0].texte);
      const repos = recup?.e ?? { duree_s: natation ? 20 : 60 };
      if (!recup?.e) suppositions.add(`Récupération non précisée : ${dureeLisible(repos.duree_s)}.`);
      return etapes.flatMap((x, k) => [...(k ? [continu(repos, natation && repos.duree_s ? null : 1)] : []), continu(x.e, zoneEffort(i, x.e), i.cible ?? cibleSeance)]);
    }
    const lues = etapes.map((x, k) => {
      const i = intensite(x.texte);
      return { ...x.e, zone: k ? i.zone ?? 1 : zoneEffort(i, x.e), cible: i.cible };
    });
    const cible = lues.find((x) => x.cible)?.cible ?? cibleSeance;
    const propre = ({ cible: _, ...e }) => e;
    if (devine) suppositions.add(`Sans unité, j'ai lu ${devine.distance_m ? `${devine.distance_m} m` : dureeLisible(devine.duree_s)} par répétition.`);
    let tour;
    if (lues.length === 1) {
      let r = recup?.e ? { ...recup.e, zone: intensite(recup.texte).zone } : null;
      if (r) r = natation && r.duree_s ? etapeRecup(recup.e) : { ...recup.e, zone: Math.min(r.zone ?? 1, 2) };
      else if (n > 1) {
        const s = recupParDefaut(lues[0], lues[0].zone);
        r = etapeRecup({ duree_s: s });
        suppositions.add(`Récupération non précisée : ${dureeLisible(s)}.`);
      }
      tour = [n === 1 ? continu(propre(lues[0]), lues[0].zone, cible) : { type: 'REPETITIONS', cible, repetitions: n, effort: propre(lues[0]), recup: r }];
    } else if (lues.length === 2 && !recup?.e) {
      const [a, b] = lues.map(propre);
      if (a.zone >= b.zone || !alternance) tour = [{ type: 'REPETITIONS', cible, repetitions: n, effort: a, recup: b }];
      else { // l'étape dure est la seconde : A, puis (B, A) x n-1, puis B
        tour = [continu(a, a.zone, cible), ...(n > 1 ? [{ type: 'REPETITIONS', cible, repetitions: n - 1, effort: b, recup: a }] : []), continu(b, b.zone, cible)];
      }
    } else {
      const un = [...lues.map((x) => continu(propre(x), x.zone, cible)), ...(recup?.e ? [continu(recup.e, 1, cible)] : [])];
      if (un.length * n * series > BLOCS_MAX_SEANCE) return null;
      tour = Array.from({ length: n }, () => un).flat();
    }
    if (series > 1 && !recupSeries) {
      recupSeries = { duree_s: natation ? 60 : 180 };
      suppositions.add(`Récupération entre les séries non précisée : ${dureeLisible(recupSeries.duree_s)}.`);
    }
    if (series * (tour.length + 1) > BLOCS_MAX_SEANCE) return null;
    return Array.from({ length: series }, (_, k) => [...tour, ...(k < series - 1 ? [continu(recupSeries, natation && recupSeries.duree_s ? null : 1, cible)] : [])]).flat();
  }

  let total = totalConnu;

  // "1h30 en Z2 avec 3 x 10 min tempo" : les répétitions sont comprises dans l'étape qui précède.
  for (let k = 1; k < items.length; k += 1) {
    const avant = items[k - 1];
    if (!items[k].inclus || !items[k].serie || !avant.e) continue;
    const blocs = blocsSerie(items[k].serie);
    if (avant.e.distance_m) { // "10 km dont 3 x 2 km" : les kilomètres sont compris aussi
      const metres = (e) => e?.distance_m ?? 0;
      const faits = (blocs ?? []).reduce((m, b) => m + (b.etape ? metres(b.etape) : b.repetitions * (metres(b.effort) + metres(b.recup))), 0);
      if (faits < avant.e.distance_m) avant.e = { distance_m: avant.e.distance_m - faits };
      continue;
    }
    const reste = blocs ? avant.e.duree_s - dureeBlocs(blocs) : 0;
    if (reste <= 0) continue;
    if (avant.role) avant.e = { duree_s: Math.round(reste / 60) * 60 || reste };
    else if (items.filter((x) => x.e).length === 1) { total = avant.e.duree_s; delete avant.e; avant.base = true; }
    else avant.e = { duree_s: Math.round(reste / 60) * 60 || reste };
  }

  // "1h45 continue, les 20 dernières minutes..." : la fin est comprise dans la sortie.
  const fin = items.find((x) => x.finale);
  const sortie = items.filter((x) => x.e && !x.finale && !x.role && x.e.duree_s > (fin?.e.duree_s ?? Infinity));
  if (sortie.length === 1 && !items.some((x) => x.serie)) sortie[0].e = { duree_s: sortie[0].e.duree_s - fin.e.duree_s };

  const blocs = [];
  let base = null; // zone de l'endurance autour des intervalles, sans durée ("Z2, avec 3 x 10 min...")
  let echauffementVide = false;
  let retourVide = false;
  let finale = null;
  const premiereSerie = items.findIndex((x) => x.serie);
  for (const [k, x] of items.entries()) {
    if (x.serie) {
      const ajoutes = blocsSerie(x.serie);
      if (!ajoutes) return null;
      blocs.push(...ajoutes);
    } else if (x.recupSeule) {
      blocs.push(continu(x.e, 1));
    } else if (x.finale) {
      finale = x;
    } else if (x.e) {
      const i = intensite(x.texte);
      const dernier = k === items.length - 1 || items.slice(k + 1).every((y) => !y.e && !y.serie);
      const doux = !i.zone || i.zone <= 2;
      const type = x.role ?? (doux && !blocs.length && (premiereSerie > k || items.length > 1) ? 'ECHAUFFEMENT' : doux && dernier && blocs.length ? 'RETOUR_CALME' : 'CONTINU');
      // Un échauffement ou un retour au calme reste facile, même si le texte y cite un effort bref.
      const zone = type === 'RETOUR_CALME' ? Math.min(i.zone ?? 1, 2) : type === 'ECHAUFFEMENT' ? Math.min(i.zone ?? 2, 2) : doux ? i.zone ?? 2 : zoneEffort(i, x.e);
      blocs.push({ type, cible: i.cible ?? cibleSeance, etape: { ...x.e, zone } });
    } else if (x.role === 'ECHAUFFEMENT') echauffementVide = true;
    else if (x.role === 'RETOUR_CALME') retourVide = true;
    else if (x.base || lireIntensite(x.texte, contexte).zone) base ??= Math.min(lireIntensite(x.texte, contexte).zone ?? 2, 2);
  }
  if (finale) blocs.push(continu(finale.e, zoneEffort(intensite(finale.texte), finale.e)));
  if (!blocs.length) return null;

  // Ce que le texte annonce sans durée, et le temps qui reste jusqu'à la durée totale.
  const facile = (type, s, zone) => ({ type, cible: cibleSeance, etape: { duree_s: s, zone } });
  if (echauffementVide) {
    blocs.unshift(natation ? { type: 'ECHAUFFEMENT', cible: cibleSeance, etape: { distance_m: 300, zone: 2 } } : facile('ECHAUFFEMENT', 900, 2));
    suppositions.add(`Échauffement sans durée : ${natation ? '300 m' : '15 min'}.`);
  }
  const aEchauffement = blocs[0].type === 'ECHAUFFEMENT';
  const aRetour = blocs.at(-1).type === 'RETOUR_CALME';
  const reste = total ? Math.floor((total - dureeBlocs(blocs)) / 60) * 60 : 0;
  if (retourVide && !aRetour) {
    const long = base && reste > 1800;
    const s = reste >= 120 && reste <= 1800 ? reste : 600;
    if (long) blocs.push(continu({ duree_s: reste - 600 }, base));
    if (natation) blocs.push({ type: 'RETOUR_CALME', cible: cibleSeance, etape: { distance_m: 200, zone: 1 } });
    else blocs.push(facile('RETOUR_CALME', s, 1));
    if (natation || s !== reste) suppositions.add(`Retour au calme sans durée : ${natation ? '200 m' : dureeLisible(s)}.`);
    else suppositions.add(`Retour au calme : ${dureeLisible(s)}, pour arriver à la durée totale.`);
  } else if (!natation && reste >= 300 && (base || (!aEchauffement && !aRetour))) {
    const milieu = premiereSerie === -1 && !finale && !aRetour && reste >= 1500; // un seul effort dans une sortie longue
    const retour = milieu ? Math.floor(reste / 120) * 60 : aRetour || finale ? 0 : reste >= 1500 ? 600 : reste >= 900 ? 300 : 0;
    if (!aEchauffement) blocs.unshift(facile('ECHAUFFEMENT', reste - retour, base ?? 2));
    else if (reste > retour) blocs.splice(aRetour ? blocs.length - 1 : blocs.length, 0, continu({ duree_s: reste - retour }, base));
    if (retour) blocs.push(facile('RETOUR_CALME', retour, milieu ? base ?? 2 : 1));
    suppositions.add(`${dureeLisible(reste)} d'endurance ajoutées autour, pour arriver à la durée totale.`);
  } else if (base && !total && !natation && !aEchauffement) {
    suppositions.add("L'endurance autour des intervalles n'a pas de durée : indique la durée de la séance pour l'ajouter.");
  }

  if (blocs.length > BLOCS_MAX_SEANCE || Object.keys(validerSeance({ titre: 'x', date: '2000-01-01', sport, blocs })).length) return null;
  if (!blocs.some((b) => b.type === 'REPETITIONS') && blocs.length < 2) return null;
  return { blocs, suppositions: [...suppositions] };
}

// Morceaux du texte -> suite d'éléments : { serie }, { e, texte, role }, { role }, { recupSeule }, { finale } ou texte seul.
function lireItems(texte, sport) {
  const items = [];
  const roleDe = (t) => (ECHAUFFEMENT.test(t) ? 'ECHAUFFEMENT' : RETOUR.test(t) ? 'RETOUR_CALME' : null);
  for (const { t, inclus } of decouper(texte)) {
    const derniere = items.at(-1);
    const serie = lireSerie(t, sport);
    if (serie) { items.push({ serie, texte: t, inclus }); continue; }
    if (/\d+x /.test(t.replace(/\([^)]*\)?/g, ''))) continue; // répétition illisible
    const pyramide = lirePyramide(t, sport);
    if (pyramide) {
      const r = lireRecup(pyramide.reste, sport);
      const texteEtape = r ? pyramide.reste.slice(0, pyramide.reste.length - r.texte.length) : pyramide.reste;
      items.push({ serie: { pyramide: true, series: 1, n: 1, etapes: pyramide.etapes.map((e) => ({ e, texte: texteEtape })), recup: r, recupSeries: null }, texte: t });
      continue;
    }
    const role = roleDe(t);
    const finale = t.match(/(?:(\d{1,2})\s*(?:-|a)\s*)?(\d{1,2})\s+derniere?s?\s+min/);
    if (finale) { items.push({ finale: true, e: { duree_s: Math.round((finale[1] ? (Number(finale[1]) + Number(finale[2])) / 2 : Number(finale[2])) * 60) }, texte: t }); continue; }
    if (!role) {
      const r = lireRecup(t.replace(/[()]/g, ' '), sport);
      const s = derniere?.serie;
      const footing = !s && r && !/^\s*(?:r\b|r\d|recup|repos)/.test(t);
      if (r?.e && r.series && s?.series > 1) { // "r = 45 s, R = 3 min" après une série entre parenthèses
        if (s.recupSeries && !s.recup?.e) s.recup = { e: s.recupSeries, texte: 'recup' };
        s.recupSeries = r.e;
        continue;
      }
      if (r && s && !s.recup?.e && !(r.series && s.series > 1) && (s.etapes.length === 1 || s.pyramide)) { s.recup = r; continue; }
      if (r && s && s.series > 1 && !s.recupSeries) { s.recupSeries = r.e; continue; }
      if (r?.e && !footing) { items.push({ recupSeule: true, e: r.e, texte: t }); continue; }
      if (r && !r.e) continue;
    }
    // Parenthèses d'une étape : seules leurs intensités comptent ("20' d'échauffement (dont 3x1' fort)").
    const dehors = t.replace(/\([^)]*\)?/g, (p) => ` ${(role ? [] : p.match(/@\w\d+/g) ?? []).join(' ')} `);
    const q = trouverQuantite(dehors, sport);
    if (q && derniere && !derniere.e && !derniere.serie && derniere.role && !role) { derniere.e = q.e; derniere.texte += ` ${dehors}`; continue; } // "Échauffement :" puis "15 min"
    items.push(q ? { e: q.e, texte: dehors, role } : { role, texte: dehors });
  }
  // Un échauffement annoncé sans durée avant une étape plus longue garde sa place ; le texte sans rapport est ignoré.
  return items;
}

// --- Affichage ---

// 90 -> "1 min 30", 5400 -> "1 h 30".
export function dureeLisible(s) {
  const brut = dureeTexte(s).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  const [h, m, sec] = [brut[1], brut[2], brut[3]];
  if (h) return `${h} h${m ? ` ${m.padStart(2, '0')}` : ''}`;
  if (m) return `${m} min${sec ? ` ${sec.padStart(2, '0')}` : ''}`;
  return `${sec ?? 0} s`;
}

const etapeLisible = (e, sport) => {
  const quantite = !e.distance_m ? dureeLisible(e.duree_s) : sport !== 'NATATION' && e.distance_m >= 1000
    ? `${String(e.distance_m / 1000).replace('.', ',')} km` : `${e.distance_m} m`;
  return `${quantite}${e.zone ? ` en Z${e.zone}` : ''}`;
};
const NOMS = { ECHAUFFEMENT: 'Échauffement', RETOUR_CALME: 'Retour au calme' };

// Blocs -> lignes à lire : [{ nom, detail }].
export function resumeEtapes(blocs, sport) {
  return blocs.map((b) => {
    if (b.type === 'REPETITIONS') {
      return { nom: `${b.repetitions} fois`, detail: `${etapeLisible(b.effort, sport)}${b.recup ? `, puis ${etapeLisible(b.recup, sport)}${b.recup.zone > 1 ? '' : ' de récupération'}` : ''}` };
    }
    const repos = b.type === 'CONTINU' && (!b.etape.zone || b.etape.zone === 1);
    return { nom: NOMS[b.type] ?? (repos ? 'Récupération' : 'Effort continu'), detail: etapeLisible(b.etape, sport) };
  });
}
