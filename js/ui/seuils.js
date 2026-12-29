// Écran E-21 "Seuils SV1 et SV2" (lot LS : F-170 à F-175, D-83), ouvert depuis le Profil : estimation de SV1 et SV2 par
// sport avec sa marge et ses indices, zones (3 puis 5), répartition des intensités, progression et tests de terrain.
// Lecture seule : les seuils et zones du Profil (charge, cibles envoyées à la montre) ne sont pas modifiés.
// Adresse : #/seuils?sport=VELO (valeur contrôlée, D-21).

import { seancesPourSeuils } from '../api/seuils.js';
import { lireReglagesSport } from '../api/profil.js';
import { lireMesSports } from '../api/session.js';
import { estimerSeuils, testsUtiles, JOURS_FENETRE } from '../logique/seuils.js';
import {
  ZONES_TROIS, lignesZones, repartitionSemaines, repartitionRecente, evolutionSeuils, pointsEvolution, changementNet, intensiteAFcEgale,
  formaterIntensiteSport, plageIntensite,
} from '../logique/intensites.js';
import { seuilsAffichables } from '../logique/profil.js';
import { graduations } from '../logique/analyse.js';
import { jourISO, joursEntre, libelleMois } from '../logique/dates.js';
import { sport } from '../logique/sports.js';
import { echapperHtml, formaterDureeLongue, formaterEntier, formaterJourMois } from '../logique/format.js';
import { bandeauHorsLigne, messageErreurApi, squelette, boutonIcone, message } from './composants.js';
import { iconeSport } from './icones.js';

const SPORTS_SEUILS = ['CAP', 'VELO', 'NATATION'];
const lien = (s) => `#/seuils?sport=${s}`;
const minutes = (s) => `${Math.round(s / 60)} min`;

const CONFIANCES = { bonne: 'Confiance bonne', moyenne: 'Confiance moyenne', faible: 'Confiance faible' };
const FORMES = {
  polarise: ['Polarisée', 'Beaucoup de facile, peu de modéré, et du difficile : c\'est le modèle polarisé.'],
  pyramidal: ['Pyramidale', 'Beaucoup de facile, puis du modéré, puis un peu de difficile. Pour être polarisée, il faudrait moins de temps entre SV1 et SV2 et plus au-dessus de SV2.'],
  seuil: ['Centrée sur le modéré', 'Tu passes plus de temps entre SV1 et SV2 qu\'en facile. Pour être polarisée, tes sorties faciles devraient rester sous SV1.'],
  facile: ['Presque tout en facile', 'Très peu de temps au-dessus de SV1 : il manque le travail difficile du modèle polarisé.'],
  melange: ['Mixte', 'Le facile et le difficile sont présents, mais il n\'y a pas assez de facile, ou trop de modéré, pour parler de modèle polarisé.'],
};

// D-85 : carte repliée, pour ce qu'on ne regarde pas à chaque visite.
const repli = (titre, contenu, code) => `<details class="carte carte-repliee sport-${code}"><summary>${echapperHtml(titre)}</summary>${contenu}</details>`;

// --- F-172 : les deux seuils ---
function blocSeuil(nom, detail, s, code) {
  if (!s) return '';
  const x = formaterIntensiteSport(s.x, code);
  const lignes = [
    x && s.fc ? `<strong>${echapperHtml(x)}</strong>` : '',
    `<span class="doux">Entre ${echapperHtml([s.fc ? `${s.fc - s.marge_fc} et ${s.fc + s.marge_fc} bpm` : '', x ? plageIntensite(s.x, s.marge_x, code) : ''].filter(Boolean).join(', ou '))}</span>`,
  ].join('');
  return `<div class="seuil"><span class="etiquette-carte">${nom}</span>
    <span class="chiffre-seuil"><span class="lecteur">Environ </span>${echapperHtml(s.fc ? String(s.fc) : x.split(' ')[0])}<span class="unite"> ${echapperHtml(s.fc ? 'bpm' : x.slice(x.indexOf(' ') + 1))}</span></span>
    ${lignes}<span class="confiance confiance-${s.confiance}">${CONFIANCES[s.confiance]}</span>
    <span class="doux petit-texte">${detail}</span></div>`;
}

function texteIndice(i, code) {
  const v = i.fc ? `${Math.round(i.fc)} bpm` : formaterIntensiteSport(i.x, code);
  const doute = i.verifie === false ? ' Sans FC, impossible de savoir si l\'effort était à fond : c\'est peut-être trop bas.' : '';
  const textes = {
    critique: ['Efforts courts', `Droite entre distance (ou travail) et durée de tes meilleurs efforts de 3 à 20 min.${doute}`],
    performance: ['Effort long', `Ton meilleur effort de ${i.duree ? minutes(i.duree) : ''}${i.date ? ` (${formaterJourMois(i.date)})` : ''}, ramené à 40 min.${doute}`],
    fc_effort: ['FC de cet effort', `FC moyenne tenue pendant ton effort de ${i.duree ? minutes(i.duree) : ''}.`],
    ratio: ['Écart habituel avec SV2', `SV1 se trouve en moyenne à ${Math.round((i.part ?? 0) * 100)} % de l'intensité de SV2, avec de vraies différences d'une personne à l'autre.`],
    derive: ['Dérive cardiaque', `FC qui sépare tes longues sorties stables (${i.stables}) de celles qui dérivent de plus de 5 % (${i.fortes}).`],
    derive_minimum: ['Dérive cardiaque', `${i.stables} longues sorties stables jusqu'à cette FC : SV1 est sans doute au moins là.${i.utile ? '' : ' Déjà en dessous de l\'estimation.'}`],
    repere: ['Repère général', 'Part habituelle de la FC max. Ce n\'est pas une mesure de toi, seulement un garde-fou.'],
  };
  const [titre, texte] = textes[i.code];
  return `<li><span class="indice-tete"><strong>${titre}</strong><strong>${echapperHtml(v)}</strong></span><span class="doux">${echapperHtml(texte)}</span></li>`;
}

function carteSeuils(e, reglages) {
  const regles = reglages ? seuilsAffichables(reglages).map((s) => `${s.etiquette} ${s.valeur}`).join(' · ') : '';
  return `<div class="carte sport-${e.sport}"><h2>Tes seuils estimés</h2>
    <div class="seuils-duo">${blocSeuil('SV1', 'Limite haute de l\'endurance', e.sv1, e.sport)}${blocSeuil('SV2', 'Effort soutenu le plus dur à tenir', e.sv2, e.sport)}</div>
    <p class="doux petit-texte">Estimation indirecte, pas une mesure : ${e.nb} séance${e.nb > 1 ? 's' : ''} sur ${JOURS_FENETRE} jours.</p>
    <details class="aide-dispo"><summary>D'où viennent ces chiffres ?</summary>
      ${e.sv1 ? `<h3>SV1</h3><ul class="indices">${e.sv1.indices.map((i) => texteIndice(i, e.sport)).join('')}</ul>` : ''}
      <h3>SV2</h3><ul class="indices">${e.sv2.indices.map((i) => texteIndice(i, e.sport)).join('')}</ul>
      ${e.fcMax ? `<p class="doux petit-texte">FC max utilisée : ${echapperHtml(formaterEntier(e.fcMax.fc))} bpm (${e.fcMax.source === 'profil' ? 'celle de ton profil' : 'la plus haute vue dans tes séances, elle peut être plus élevée en vrai'}).</p>` : ''}
      ${regles ? `<p class="doux petit-texte">Réglé dans ton profil : ${echapperHtml(regles)}. Ces réglages ne changent pas.</p>` : ''}
      <p class="doux petit-texte">Seul un test avec mesure des gaz respiratoires donne tes vrais seuils ventilatoires. La chaleur, la fatigue, le café ou un capteur au poignet peuvent décaler la FC de plusieurs battements.</p></details></div>`;
}

// --- F-171 : FC selon l'intensité ---
function carteRelation(e, largeurDispo) {
  if (!e.relation || !e.sv1?.x || !e.sv2?.x) return '';
  const largeur = Math.max(260, Math.round(largeurDispo));
  const hauteur = 200;
  const gauche = 34;
  const bas = hauteur - 22;
  const xs = [...e.points.map((p) => p[0]), e.sv2.x + e.sv2.marge_x, e.sv1.x - e.sv1.marge_x];
  const ys = e.points.map((p) => p[1]);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const gy = graduations(Math.min(...ys), Math.max(...ys, e.sv2.fc ?? 0), 3);
  const vx = (x) => Math.round((gauche + 6 + ((x - x0) / (x1 - x0)) * (largeur - gauche - 14)) * 10) / 10;
  const vy = (y) => Math.round((bas - ((y - gy.min) / (gy.max - gy.min)) * (bas - 18)) * 10) / 10;
  const seuil = (s, nom) => `<rect class="marge-seuil" x="${vx(s.x - s.marge_x)}" y="18" width="${Math.round(vx(s.x + s.marge_x) - vx(s.x - s.marge_x))}" height="${bas - 18}"></rect>
    <line class="ligne-seuil" x1="${vx(s.x)}" x2="${vx(s.x)}" y1="18" y2="${bas}"></line>
    <text class="axe-texte nom-seuil" x="${vx(s.x)}" y="12" text-anchor="middle">${nom}</text>
    <text class="axe-texte" x="${vx(s.x)}" y="${hauteur - 6}" text-anchor="middle">${echapperHtml(formaterIntensiteSport(s.x, e.sport))}</text>`;
  return repli(`Ta FC selon ${e.sport === 'VELO' ? 'la puissance' : 'l\'allure'}`, `
    <svg class="graphique-courbe" width="${largeur}" height="${hauteur}" viewBox="0 0 ${largeur} ${hauteur}" role="img" aria-label="${echapperHtml(`${e.points.length} passages stables de 3 minutes : la FC monte avec l'intensité. SV1 vers ${e.sv1.fc} bpm, SV2 vers ${e.sv2.fc} bpm.`)}">
      ${gy.valeurs.map((v) => `<line class="ligne-grille" x1="${gauche}" x2="${largeur}" y1="${vy(v)}" y2="${vy(v)}"></line><text class="axe-texte" x="0" y="${vy(v) + 3}">${echapperHtml(formaterEntier(v))}</text>`).join('')}
      ${seuil(e.sv1, 'SV1')}${seuil(e.sv2, 'SV2')}
      ${e.points.map(([x, y]) => `<circle class="point-palier" cx="${vx(x)}" cy="${vy(y)}" r="3"></circle>`).join('')}</svg>
    <p class="doux petit-texte">Un point = 3 min à intensité stable (FC en bpm). Bandes grises : marge d'incertitude.</p>`, e.sport);
}

// --- F-173 : zones ---
function carteZones(e) {
  if (!e.sv1 || !e.sv2) return '';
  const lignes = lignesZones(e);
  if (!lignes.some((l) => l.fc || l.intensite)) return '';
  return `<div class="carte"><h2>Tes zones estimées</h2>
    ${ZONES_TROIS.map((g) => `<div class="groupe-zones"><div class="indice-tete"><strong><span class="zone-pastille intensite-${g.numero}" aria-hidden="true"></span> ${echapperHtml(g.nom)}</strong><span class="doux">${g.detail}</span></div>
      ${lignes.filter((l) => l.groupe === g.numero).map((l) => `<div class="ligne-zone-estimee"><strong>Z${l.numero}</strong><span>${echapperHtml(l.nom)}</span>
        <span class="bornes-zone">${l.fc ? `<span>${echapperHtml(l.fc)}</span>` : ''}${l.intensite ? `<span${l.fc ? ' class="doux"' : ''}>${echapperHtml(l.intensite)}</span>` : ''}</span></div>`).join('')}</div>`).join('')}
    <details class="aide-dispo"><summary>Comment lire ces zones ?</summary><p class="doux petit-texte">Les limites Z2/Z3 et Z3/Z4 sont SV1 et SV2. Les coupures à l'intérieur du facile et du difficile sont des conventions.${lignes[0].fc ? ' Sur un effort court, la FC monte en retard : fie-toi plutôt à l\'allure, aux watts ou au ressenti.' : ''}</p></details></div>`;
}

// --- F-174 : répartition ---
function barreTrois(r) {
  return `<svg class="barre-trois" viewBox="0 0 300 14" preserveAspectRatio="none" aria-hidden="true">${tranches(r, 300, 0, 14)}</svg>`;
}
function tranches(r, taille, y, h) {
  let x = 0;
  return r.secs.map((s, i) => {
    const l = (s / r.total) * taille;
    const rect = l > 0 ? `<rect class="intensite-${i + 1}" x="${x.toFixed(1)}" y="${y}" width="${Math.max(0, l - 1).toFixed(1)}" height="${h}"></rect>` : '';
    x += l;
    return rect;
  }).join('');
}

// dejaDite : forme déjà expliquée sur la carte d'avant, la phrase n'est pas répétée.
function carteRepartition(titre, { semaines, nonClassees }, dejaDite = null) {
  const recent = repartitionRecente(semaines);
  if (!recent) return `<div class="carte"><h2>${titre}</h2><p class="doux">Pas de séance à classer sur les 4 dernières semaines.</p></div>`;
  const [nom, phrase] = FORMES[recent.forme];
  return `<div class="carte"><h2>${titre}</h2><p class="phrase-repartition"><strong>${nom}</strong> <span class="doux">sur 4 semaines, ${echapperHtml(formaterDureeLongue(recent.total))}</span></p>
    ${barreTrois(recent)}
    <div class="legende-trois">${ZONES_TROIS.map((z, i) => `<span><span class="zone-pastille intensite-${z.numero}" aria-hidden="true"></span> ${echapperHtml(z.nom)} <strong>${recent.pct[i]} %</strong></span>`).join('')}</div>
    ${recent.forme === dejaDite ? '' : `<p class="doux">${phrase}</p>`}
    <details class="aide-dispo"><summary>Semaine par semaine</summary>
    <div class="semaines-trois">${[...semaines].reverse().map((s) => `<div class="semaine-trois"><span class="doux">${formaterJourMois(s.lundi)}</span>
      ${s.repartition ? `${barreTrois(s.repartition)}<span>${s.repartition.pct.join(' / ')}</span>` : '<span class="doux">Aucune séance</span><span></span>'}</div>`).join('')}</div>
    <p class="doux petit-texte">Pourcentages du temps : facile / modéré / difficile. ${recent.indice !== null ? `Indice de polarisation sur 4 semaines : ${echapperHtml(String(recent.indice).replace('.', ','))} (polarisé au-dessus de 2). ` : ''}Calculé avec tes seuils d'aujourd'hui, d'après la FC (l'allure en natation). ${nonClassees ? `${nonClassees} séance${nonClassees > 1 ? 's' : ''} sans donnée utilisable non comptée${nonClassees > 1 ? 's' : ''}. ` : ''}Le renfo n'est pas compté.</p></details></div>`;
}

// --- F-175 : progression ---
const moisCourt = (iso) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// Cadre commun des courbes : échelle des dates et des valeurs, lignes de repère.
function cadre({ largeurDispo, hauteur, dates, min, max, format, droite }) {
  const largeur = Math.max(260, Math.round(largeurDispo));
  const gauche = 46;
  const jeu = (max - min) * 0.08 || max * 0.02;
  const total = joursEntre(dates[0], dates[1]) || 1;
  return {
    largeur, gauche, fin: largeur - droite,
    vx: (d) => Math.round((gauche + 6 + (joursEntre(dates[0], d) / total) * (largeur - gauche - 6 - droite)) * 10) / 10,
    vy: (y) => Math.round((hauteur - 8 - ((y - min + jeu) / (max - min + 2 * jeu)) * (hauteur - 16)) * 10) / 10,
    lignes(vy) {
      return [min, (min + max) / 2, max].map((v) => `<line class="ligne-grille" x1="${gauche}" x2="${largeur}" y1="${vy(v)}" y2="${vy(v)}"></line><text class="axe-texte" x="0" y="${vy(v) + 3}">${echapperHtml(format(v).split(' ')[0])}</text>`).join('');
    },
    axe: `<div class="axe-x"><span>${moisCourt(dates[0])}</span><span>${moisCourt(dates[1])}</span></div>`,
  };
}
const svgCourbe = (c, hauteur, libelle, contenu) => `<svg class="graphique-courbe" width="${c.largeur}" height="${hauteur}" viewBox="0 0 ${c.largeur} ${hauteur}" role="img" aria-label="${echapperHtml(libelle)}">${contenu}</svg>${c.axe}`;

// D-85 : les trois zones dans le temps ; SV1 et SV2 sont leurs limites, avec leur marge en gris.
function graphiqueZones(points, { largeurDispo, format, libelle }) {
  const hauteur = 210;
  const dates = [points[0].jour, points[points.length - 1].jour];
  const c = cadre({
    largeurDispo, hauteur, dates, format, droite: 38,
    min: Math.min(...points.map((p) => p.sv1 - p.marge1)), max: Math.max(...points.map((p) => p.sv2 + p.marge2)),
  });
  const ligne = (y) => points.map((p) => `${c.vx(p.jour)},${c.vy(y(p))}`);
  const aire = (classe, haut, bas) => `<path class="${classe}" d="M${haut.join('L')}L${[...bas].reverse().join('L')}Z"></path>`;
  const bord = (y) => points.map((p) => `${c.vx(p.jour)},${y}`);
  const [l1, l2] = [ligne((p) => p.sv1), ligne((p) => p.sv2)];
  const dernier = points[points.length - 1];
  const trace = (k, l, nom) => `${aire('marge-seuil', ligne((p) => p[k] + p[k === 'sv1' ? 'marge1' : 'marge2']), ligne((p) => p[k] - p[k === 'sv1' ? 'marge1' : 'marge2']))}
    <path class="limite-zone" d="M${l.join('L')}"></path>
    ${points.map((p) => `<circle class="point-limite" cx="${c.vx(p.jour)}" cy="${c.vy(p[k])}" r="${points.length > 14 ? 2 : 4}"><title>${echapperHtml(`${nom}, ${formaterJourMois(p.jour)}/${p.jour.slice(0, 4)} : ${format(p[k])}`)}</title></circle>`).join('')}
    <text class="axe-texte nom-seuil" x="${c.vx(dernier.jour) + 9}" y="${c.vy(dernier[k]) + 4}">${nom}</text>`;
  return svgCourbe(c, hauteur, libelle, `${c.lignes(c.vy)}
    <g class="aires-zones">${aire('intensite-3', bord(0), l2)}${aire('intensite-2', l2, l1)}${aire('intensite-1', l1, bord(hauteur))}</g>
    ${trace('sv1', l1, 'SV1')}${trace('sv2', l2, 'SV2')}`);
}

function courbeSimple(points, { largeurDispo, format, libelle }) {
  const hauteur = 130;
  const ys = points.map((p) => p.y);
  const c = cadre({ largeurDispo, hauteur, dates: [points[0].jour, points[points.length - 1].jour], format, droite: 10, min: Math.min(...ys), max: Math.max(...ys) });
  return svgCourbe(c, hauteur, libelle, `${c.lignes(c.vy)}<path class="trace-ligne" d="M${points.map((p) => `${c.vx(p.jour)},${c.vy(p.y)}`).join('L')}"></path>
    ${points.map((p) => `<circle class="point-courbe" cx="${c.vx(p.jour)}" cy="${c.vy(p.y)}" r="${points.length > 14 ? 2.5 : 4}"><title>${echapperHtml(`${moisCourt(p.jour)} : ${format(p.y)}`)}</title></circle>`).join('')}`);
}

// F-175, D-85 : évolution des zones, en allure ou puissance d'abord (la FC des seuils bouge peu), sur 12 mois ou depuis
// la première séance.
function carteEvolution(evolution, code, { unite, complet, largeurDispo }) {
  const series = { x: pointsEvolution(evolution, 'x'), fc: pointsEvolution(evolution, 'fc') };
  const possibles = ['x', 'fc'].filter((u) => series[u].length > 1);
  const u = possibles.includes(unite) ? unite : possibles[0];
  const remonter = complet ? '' : '<button type="button" class="bouton" id="remonter">Voir depuis mes débuts</button><p class="doux petit-texte">La première fois, c\'est long : toutes tes séances sont lues.</p>';
  if (!u) return `<div class="carte"><h2>Évolution de tes zones</h2><p class="doux">Il faut des efforts à fond à plusieurs mois d'écart pour montrer une évolution. Les tests en bas de page aident.</p>${remonter}</div>`;
  const points = series[u];
  const format = (v) => (u === 'x' ? formaterIntensiteSport(v, code) : `${Math.round(v)} bpm`);
  const [a, b] = [points[0], points[points.length - 1]];
  const ligne = (k) => `<span><strong>${k.toUpperCase()}</strong> ${echapperHtml(format(a[k]).split(' ')[0])} → <strong>${echapperHtml(format(b[k]))}</strong></span>`;
  return `<div class="carte sport-${code}"><h2>Évolution de tes zones</h2>
    ${possibles.length > 1 ? `<div class="bascule" role="group" aria-label="Unité">${possibles.map((x) => `<button type="button" data-unite="${x}" class="${x === u ? 'actif' : ''}" aria-pressed="${x === u}">${x === 'fc' ? 'FC' : code === 'VELO' ? 'Puissance' : 'Allure'}</button>`).join('')}</div>` : ''}
    <p class="phrase-evolution"><span class="doux">Depuis ${libelleMois(a.jour)}</span>${ligne('sv1')}${ligne('sv2')}</p>
    ${graphiqueZones(points, { largeurDispo, format, libelle: `De ${libelleMois(a.jour)} à ${libelleMois(b.jour)} : SV1 de ${format(a.sv1)} à ${format(b.sv1)}, SV2 de ${format(a.sv2)} à ${format(b.sv2)}` })}
    <div class="legende-trois">${ZONES_TROIS.map((z) => `<span><span class="zone-pastille intensite-${z.numero}" aria-hidden="true"></span> ${echapperHtml(z.nom)}</span>`).join('')}</div>
    ${changementNet(points) ? '' : '<p class="doux petit-texte">L\'écart reste dans la marge (en gris) : ce n\'est pas encore une évolution sûre.</p>'}
    <details class="aide-dispo"><summary>Voir les chiffres</summary><table class="intervalles tableau-evolution"><thead><tr><th scope="col">Date</th><th scope="col">SV1</th><th scope="col">SV2</th></tr></thead>
      <tbody>${[...points].reverse().map((p) => `<tr><th scope="row">${moisCourt(p.jour)}</th><td>${echapperHtml(format(p.sv1))}</td><td>${echapperHtml(format(p.sv2))}</td></tr>`).join('')}</tbody></table>
      <p class="doux petit-texte">Chaque point est estimé avec les ${JOURS_FENETRE} jours de séances d'avant.</p></details>
    ${remonter}</div>`;
}

function carteFcEgale(e, seances, largeurDispo) {
  const egale = intensiteAFcEgale(seances, e.sport, e.relation, e.sv1?.fc);
  if (egale.length < 2) return '';
  const [a, b] = [egale[0], egale[egale.length - 1]];
  const f = (v) => formaterIntensiteSport(v, e.sport);
  return repli(`Ce que tu tiens à ${e.sv1.fc} bpm`, `<p class="phrase-repartition"><strong>${echapperHtml(f(b.x))}</strong> <span class="doux">en ${libelleMois(`${b.mois}-01`)}, contre ${echapperHtml(f(a.x))} en ${libelleMois(`${a.mois}-01`)}</span></p>
    ${courbeSimple(egale.map((p) => ({ jour: `${p.mois}-01`, y: p.x })), { largeurDispo, format: f, libelle: `À ${e.sv1.fc} bpm : de ${f(a.x)} à ${f(b.x)}` })}
    <p class="doux petit-texte">Plus d'intensité pour la même FC : ton endurance progresse. En été, la chaleur fait paraître moins bon.</p>`, e.sport);
}

// --- F-172 : tests de terrain ---
function carteTests(e) {
  const cible = e.sv1?.fc ? `vers ${e.sv1.fc} bpm` : 'à une allure où tu peux encore parler';
  const TESTS = {
    contre_la_montre: ['30 min à fond', e.sport === 'VELO' ? 'Échauffement 15 min, puis 30 min à la puissance la plus haute que tu peux tenir régulièrement, sur home trainer si possible.' : 'Échauffement 15 min, puis 30 min à l\'allure la plus rapide que tu peux tenir régulièrement, sur du plat.', 'SV2'],
    trois_douze: ['3 min puis 12 min à fond', 'Échauffement 15 min, 3 min à fond, 30 min très faciles, puis 12 min à fond. Les deux efforts dans la même séance ou à quelques jours d\'écart.', 'SV2'],
    derive: ['1 h régulière', `10 min faciles, puis 50 à 60 min sans t'arrêter, à intensité constante, ${cible}. Refais-la une autre semaine 5 bpm plus haut : la FC à partir de laquelle ça dérive de plus de 5 % donne un indice sur SV1.`, 'SV1'],
    css: ['400 m et 200 m à fond', 'Échauffement, 400 m à fond, 10 min de nage facile, puis 200 m à fond, sans pause au milieu des efforts.', 'SV2'],
  };
  const tests = testsUtiles(e);
  if (!tests.length) return '';
  return repli('Tests pour affiner', `<p class="doux">Ces séances donneraient les indices qui manquent. Elles sont reconnues toutes seules une fois synchronisées.</p>
    <ul class="indices">${tests.map((t) => `<li><span class="indice-tete"><strong>${TESTS[t][0]}</strong><span class="doux">pour ${TESTS[t][2]}</span></span><span class="doux">${echapperHtml(TESTS[t][1])}</span></li>`).join('')}</ul>
    <p class="doux petit-texte">Les tests à fond se font reposé et en bonne santé, jamais avec une douleur ou un problème cardiaque connu sans avis médical.</p>`, e.sport);
}

export async function afficherSeuils(conteneur, segments, params = {}) {
  const mesSports = await lireMesSports();
  const choisis = SPORTS_SEUILS.filter((s) => mesSports.includes(s) || s === params.sport);
  const sports = choisis.length ? choisis : SPORTS_SEUILS;
  const code = sports.includes(params.sport) ? params.sport : sports[0];
  conteneur.innerHTML = `
    <div class="entete entete-retour">${boutonIcone('retour', 'Retour', { href: '#/profil' })}
      <span class="titre-petit">Seuils SV1 et SV2</span>${boutonIcone('rafraichir', 'Rafraîchir', { id: 'rafraichir' })}</div>
    <nav class="onglets-vue" aria-label="Sport">
      ${sports.map((s) => `<a href="${lien(s)}" class="sport-${s}${s === code ? ' actif' : ''}"${s === code ? ' aria-current="page"' : ''}>${iconeSport(s, 16)} ${echapperHtml(sport(s).libelle)}</a>`).join('')}
    </nav>
    <div id="etat"></div>
    <div id="seuils">${squelette()}${squelette()}</div>`;
  const $ = (sel) => conteneur.querySelector(sel);
  const zone = $('#seuils');
  let unite = 'x'; // unité de la courbe d'évolution (D-85)

  async function charger(forcer = false, complet = false) {
    const bouton = $('#rafraichir');
    bouton?.classList.add('tourne');
    try {
      const donnees = await seancesPourSeuils({
        forcer,
        complet,
        surProgres: (fait, total) => { if (conteneur.contains(zone)) zone.innerHTML = `<div class="carte" aria-live="polite"><p><strong>Lecture de tes séances : ${fait} / ${total}</strong></p><p class="doux">C'est long la première fois${complet ? ' : tout ton historique' : ' (12 mois de séances)'}. Tu peux quitter cet écran, pas l'appli. Ensuite, seules les nouvelles sont lues.</p></div>`; },
      });
      const reglages = Object.fromEntries(await Promise.all(SPORTS_SEUILS.map(async (s) => [s, await lireReglagesSport(s)])));
      if (!conteneur.contains(zone)) return;
      const jour = jourISO();
      const estimations = Object.fromEntries(SPORTS_SEUILS.map((s) => [s, estimerSeuils(donnees.seances, s, jour, reglages[s]?.fc_max)]));
      const e = estimations[code];
      const largeur = (zone.clientWidth || 340) - 34;
      $('#etat').innerHTML = (donnees.horsLigne ? bandeauHorsLigne(donnees.charge_le) : '')
        + (donnees.echecs ? message('info', `${donnees.echecs} séances n'ont pas pu être lues : touche Rafraîchir pour reprendre.`) : '');
      let formeDite = null;
      if (!e.sv2) {
        zone.innerHTML = `<div class="carte"><h2>Pas encore d'estimation</h2><p class="doux">${e.nb ? 'Tes séances récentes n\'ont ni FC ni intensité utilisable.' : `Aucune séance de ce sport dans les ${JOURS_FENETRE} derniers jours.`}</p></div>${carteTests(e)}`;
      } else {
        const parSemaine = repartitionSemaines(donnees.seances, { [code]: e }, jour);
        formeDite = repartitionRecente(parSemaine.semaines)?.forme ?? null;
        const evolution = evolutionSeuils(donnees.seances, code, jour, reglages[code]?.fc_max);
        const dessiner = () => carteEvolution(evolution, code, { unite, complet: donnees.complet, largeurDispo: largeur });
        zone.innerHTML = `${carteSeuils(e, reglages[code])}<div id="evolution">${dessiner()}</div>${carteZones(e)}`
          + carteRepartition(`Répartition : ${echapperHtml(sport(code).libelle)}`, parSemaine)
          + `<div id="apres-repartition"></div>${carteFcEgale(e, donnees.seances, largeur)}${carteRelation(e, largeur)}${carteTests(e)}`;
        $('#evolution').addEventListener('click', (ev) => {
          const u = ev.target.closest('[data-unite]')?.dataset.unite;
          if (u) { unite = u; $('#evolution').innerHTML = dessiner(); $(`#evolution [data-unite="${u === 'fc' ? 'fc' : 'x'}"]`)?.focus(); }
          else if (ev.target.closest('#remonter')) charger(true, true);
        });
      }
      // Le modèle polarisé se juge sur tout l'entraînement d'endurance, pas sport par sport.
      if (sports.length > 1) ($('#apres-repartition') ?? zone).insertAdjacentHTML('beforeend', carteRepartition('Répartition : tous tes sports', repartitionSemaines(donnees.seances, estimations, jour), formeDite));
    } catch (e) {
      if (conteneur.contains(zone)) zone.innerHTML = messageErreurApi(e);
    } finally {
      bouton?.classList.remove('tourne');
    }
  }
  $('#rafraichir').addEventListener('click', () => charger(true));
  await charger();
}
