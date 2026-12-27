// Écran E-09, bloc ouvert (F-81, F-82, F-88, D-59 ; Mes séances est dans le Profil, D-29) : durée, coupure et temps par
// sport choisis à la main, puis grille de la semaine type (5 h à 23 h, positions calculées par logique/grille.js).
// Une case vide ouvre #/placer, une séance placée ouvre #/emplacement ou se glisse vers un autre créneau. Écriture en ligne seulement (ENF-07).

import { modifierPreparation } from '../api/preparation.js';
import { volumeSemaine_s, volumeSeance_s, dureeOccupee_s } from '../logique/plan.js';
import { semainesDuBloc, geometrieMonteeCharge, ZONES_CHARGE } from '../logique/montee-charge.js';
import {
  grilleDuBloc, dupliquerBloc, supprimerBloc, reglerBloc, validerBlocs, verifierPosition, modifierEmplacement, retirerEmplacement,
} from '../logique/blocs.js';
import {
  BLOC_PAR_DEFAUT, volumesParSport, tableauTemps, redimensionnerTemps, remplirProgression, tempsAGarder, totauxTableau, ecartsGrille,
  lireTemps, formaterTemps,
} from '../logique/progression.js';
import { GRILLE, dispositionSemaine, heureDepuisPosition, heureGlissee } from '../logique/grille.js';
import { sport } from '../logique/sports.js';
import { echapperHtml, formaterDureeLongue } from '../logique/format.js';
import { message, pastilleSport, groupeChoix, brancherChoix, brancherEdition } from './composants.js';
import { icone, iconeSport } from './icones.js';
import { brancherGlisser } from './glisser.js';
import { sectionEmploiDuTemps, brancherEmploiDuTemps } from './emploi-du-temps.js';

export const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

// Grille de la semaine d'un bloc : un lien par séance placée, un bouton + par jour (sans heure).
function grilleBloc(grille, indexBloc, allures) {
  const { blocs, sansHeure } = dispositionSemaine(grille, allures);
  const heures = Array.from({ length: GRILLE.heureFin - GRILLE.heureDebut }, (_, i) => GRILLE.heureDebut + i);
  const jours = JOURS.map((nom, i) => ({ nom, jour: i + 1 }));
  const lien = (x, contenu, classe) => `<a class="${classe} sport-${x.sport}" href="#/emplacement?bloc=${indexBloc}&n=${x.emplacement}"
    data-emplacement="${x.emplacement}" data-case="${echapperHtml(`${x.jour}|${x.heure}|${x.titre}`)}" draggable="false" aria-label="${echapperHtml(`${JOURS[x.jour - 1]} ${x.heure ?? ''} ${x.titre}`)}" title="${echapperHtml(x.titre)}">${contenu}</a>`;
  return `<div class="grille">
      <div class="grille-ligne grille-entete"><span></span>${jours.map((j) => `<span>${echapperHtml(j.nom.slice(0, 3))}</span>`).join('')}</div>
      <div class="grille-ligne grille-sans-heure"><span class="grille-libelle">Sans heure</span>
        ${jours.map((j) => `<div class="grille-cellule" data-jour="${j.jour}">${sansHeure.filter((x) => x.jour === j.jour)
    .map((x) => lien(x, iconeSport(x.sport, 18), 'grille-puce')).join('')}
          <a class="grille-ajout" href="#/placer?bloc=${indexBloc}&jour=${j.jour}" aria-label="Ajouter une séance sans heure le ${echapperHtml(j.nom.toLowerCase())}">${icone('plus', 18)}</a></div>`).join('')}</div>
      <div class="grille-defilement"><div class="grille-corps" data-hauteur="${(GRILLE.heureFin - GRILLE.heureDebut) * GRILLE.pxParHeure}" data-bloc="${indexBloc}">
        <div class="grille-heures" aria-hidden="true">${heures.map((h) => `<span data-haut="${(h - GRILLE.heureDebut) * GRILLE.pxParHeure}">${h} h</span>`).join('')}</div>
        ${jours.map((j) => `<div class="grille-jour" data-jour="${j.jour}">${blocs.filter((b) => b.jour === j.jour).map((b) => lien(b.seance,
    `<span class="grille-bloc-visuel" data-decalage="${b.haut_px - b.toucher_haut_px}" data-hauteur-visuel="${b.hauteur_px}">
      ${iconeSport(b.seance.sport, 16)}<span class="grille-bloc-heure">${echapperHtml(b.seance.heure)}</span>
      <span class="grille-bloc-titre">${echapperHtml(b.seance.titre)}</span></span>`, 'grille-bloc')
    .replace('<a ', `<a data-haut="${b.toucher_haut_px}" data-hauteur="${b.toucher_hauteur_px}" data-colonne="${b.colonne}" data-nb="${b.nbColonnes}" `)).join('')}</div>`).join('')}
      </div></div>
    </div>`;
}

// D-54 : séances du bloc en liste (titre complet, la grille est étroite sur téléphone), du lundi au dimanche,
// par heure, les séances sans heure en tête du jour. Toucher une ligne ouvre la séance comme dans la grille.
function listeSeancesBloc(grille, indexBloc, allures) {
  if (!grille.length) return '';
  const triees = [...grille].sort((a, b) => a.jour - b.jour || (a.heure ?? '').localeCompare(b.heure ?? ''));
  return `<h3 class="sous-titre">Séances de la semaine</h3><ul class="liste-seances-bloc">${triees.map((x) => `<li>
    <a href="#/emplacement?bloc=${indexBloc}&n=${x.emplacement}">${pastilleSport(x.sport)}
      <span class="jour-seance-bloc">${echapperHtml(JOURS[x.jour - 1].slice(0, 3))}${x.heure ? ` ${echapperHtml(x.heure)}` : ''}</span>
      <span class="seance-type-titre">${echapperHtml(x.titre)}</span>
      <span class="doux">${x.sport === 'REPOS' ? '' : echapperHtml(formaterDureeLongue(volumeSeance_s(x, allures)))}</span></a>
    <button type="button" class="retirer ecriture" data-retirer="${x.emplacement}" aria-label="${echapperHtml(`Retirer ${x.titre} de ce bloc`)}">${icone('fermer', 18)}</button></li>`).join('')}</ul>`;
}

// Classes CSS des barres (fixes : jamais construites à partir des données).
const CLASSES_ZONES = { Z1: 'barre-Z1', Z2: 'barre-Z2', Z3: 'barre-Z3', Z4: 'barre-Z4', Z5: 'barre-Z5', sans: 'barre-sans-zone' };
const PASTILLES_ZONES = { Z1: 'zone-Z1', Z2: 'zone-Z2', Z3: 'zone-Z3', Z4: 'zone-Z4', Z5: 'zone-Z5', sans: 'zone-vide' };
const LIBELLES_ZONES = { Z1: 'Z1', Z2: 'Z2', Z3: 'Z3', Z4: 'Z4', Z5: 'Z5', sans: 'Sans zone' };
const jjmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
// Durée courte pour le graphique et le tableau : "45'" ou "3h10".
const dureeCourte = (s) => {
  const m = Math.round(s / 60);
  return m < 60 ? `${m}'` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
};

// D-54 : montée en charge du bloc ouvert, semaine par semaine : barres empilées du temps par zone, courbe du volume,
// puis tableau du temps passé dans chaque zone. Sans objectif, seule la semaine de la grille est montrée.
function carteMonteeCharge({ plan, indexBloc, grille, allures, nomBloc }) {
  const semaines = semainesDuBloc({ plan, indexBloc, grille, allures });
  if (!semaines.some((s) => s.volume_s > 0)) return '';
  const largeur = 320;
  const hauteur = 170;
  const g = geometrieMonteeCharge(semaines, { largeur, hauteur, haut: 26, bas: 30 });
  const libelle = (s) => (s.type === 'COUPURE' ? 'Coupure' : `S${s.rang}`);
  const svg = `<svg class="graphique-montee" viewBox="0 0 ${largeur} ${hauteur}" role="img"
    aria-label="${echapperHtml(`Montée en charge : ${semaines.map((s) => `${libelle(s)} ${formaterDureeLongue(s.volume_s)}`).join(', ')}`)}">
    ${g.colonnes.map((c) => c.segments.map((x) => `<rect x="${c.x}" y="${x.y}" width="${c.largeur}" height="${x.hauteur}" class="${echapperHtml(CLASSES_ZONES[x.zone])}"></rect>`).join('')).join('')}
    ${semaines.length > 1 ? `<polyline class="courbe-montee" points="${g.courbe}"></polyline>` : ''}
    ${g.colonnes.map((c, i) => `<circle class="point-montee" cx="${c.point.x}" cy="${c.point.y}" r="3.5"></circle>
      <text class="etiquette-montee" x="${c.point.x}" y="${Math.max(c.point.y - 9, 11)}">${echapperHtml(dureeCourte(semaines[i].volume_s))} · ${echapperHtml(semaines[i].pct)} %</text>
      <text class="semaine-montee" x="${c.point.x}" y="${hauteur - 16}">${echapperHtml(libelle(semaines[i]))}</text>
      ${semaines[i].lundi ? `<text class="date-montee" x="${c.point.x}" y="${hauteur - 4}">${echapperHtml(jjmm(semaines[i].lundi))}</text>` : ''}`).join('')}
  </svg>`;
  const zones = ZONES_CHARGE.filter((z) => semaines.some((s) => s.zones[z] > 0));
  const tableau = `<div class="tableau-zones-defilement"><table class="tableau-zones-bloc">
    <thead><tr><th scope="col">Zone</th>${semaines.map((s) => `<th scope="col">${echapperHtml(libelle(s))}</th>`).join('')}</tr></thead>
    <tbody>${zones.map((z) => `<tr><th scope="row"><span class="pastille-zone ${PASTILLES_ZONES[z]}"></span>${LIBELLES_ZONES[z]}</th>
      ${semaines.map((s) => `<td>${s.zones[z] ? echapperHtml(dureeCourte(s.zones[z])) : '-'}</td>`).join('')}</tr>`).join('')}
      <tr class="ligne-total"><th scope="row">Total</th>${semaines.map((s) => `<td>${echapperHtml(dureeCourte(s.volume_s))}</td>`).join('')}</tr></tbody>
  </table></div>`;
  const aide = semaines.length === 1 && !semaines[0].lundi
    ? message('info', "Définis ton objectif pour voir la montée en charge semaine par semaine.")
    : '';
  return `<div class="carte"><h2>Montée en charge · ${echapperHtml(nomBloc)}</h2>${aide}${svg}${tableau}
    <p class="doux">Temps passé dans chaque zone, semaine par semaine, avec la surcharge du plan.</p></div>`;
}

// --- D-59 : durée, coupure et temps par sport du bloc ---

const PAS = [[0, 'Pareil'], [5, '+5 min'], [10, '+10 min'], [15, '+15 min'], [20, '+20 min'], [30, '+30 min'], [45, '+45 min'], [60, '+1 h']];
const COUPURES = [[0, 'Aucune'], [1, '1 sem.'], [2, '2 sem.'], [3, '3 sem.']];

// Valeurs du formulaire pour le bloc affiché ; resume : ce bloc dans vueDuPlan (temps calculés semaine par semaine).
function etatDuBloc(bloc, resume, grille, allures, reglages, mesSports) {
  const parSport = volumesParSport(grille, allures);
  return {
    parSport,
    nom: bloc.nom,
    travail: resume.travail,
    coupures: resume.coupures,
    coupure_pct: resume.manuel ? bloc.coupure_pct : reglages.coupure,
    progression: bloc.progression ?? BLOC_PAR_DEFAUT.progression,
    temps: tableauTemps(resume.cibles, parSport, resume.travail, mesSports), // F-163
  };
}

function tableau(etat) {
  const colonnes = Array.from({ length: etat.travail }, (_, j) => j);
  const lignes = Object.entries(etat.temps);
  return `<table class="table-temps"><thead><tr><th scope="col"><span class="lecteur">Sport</span></th>
      ${colonnes.map((j) => `<th scope="col">S${j + 1}</th>`).join('')}${etat.coupures ? '<th scope="col">Coup.</th>' : ''}</tr></thead>
    <tbody>${lignes.map(([s, l]) => `<tr><th scope="row"><span class="sport-temps sport-${s}">${iconeSport(s, 18)}<span class="nom-sport">${echapperHtml(sport(s).libelle)}</span></span></th>
      ${colonnes.map((j) => `<td><input data-sport="${s}" data-semaine="${j}" value="${echapperHtml(formaterTemps(l[j]))}" autocomplete="off" aria-label="${echapperHtml(`${sport(s).libelle}, semaine ${j + 1}`)}"></td>`).join('')}
      ${etat.coupures ? `<td class="cellule-coupure" data-coupure="${s}"></td>` : ''}</tr>`).join('')}
      <tr class="ligne-total"><th scope="row">Total</th>${colonnes.map((j) => `<td data-total="${j}"></td>`).join('')}${etat.coupures ? '<td data-total="coupure"></td>' : ''}</tr></tbody></table>`;
}

function formulaireBloc(etat, resume) {
  const choix = (id, libelle, options, valeur) => `<div class="champ"><label for="${id}">${libelle}</label><select id="${id}">
    ${options.map(([v, l]) => `<option value="${v}" ${v === valeur ? 'selected' : ''}>${echapperHtml(l)}</option>`).join('')}</select></div>`;
  return `<form id="form-bloc" novalidate><fieldset class="champs-formulaire">
      <div class="champ"><label for="nom-bloc">Nom</label><input id="nom-bloc" maxlength="40" value="${echapperHtml(etat.nom)}"></div>
      <div class="trois-colonnes">
        ${choix('travail-bloc', 'Travail', Array.from({ length: Math.max(12, etat.travail) }, (_, i) => [i + 1, `${i + 1} sem.`]), etat.travail)}
        ${choix('coupures-bloc', 'Coupure', COUPURES, etat.coupures)}
        <div class="champ"><label for="coupure-pct">Volume (%)</label><input id="coupure-pct" inputmode="numeric" value="${echapperHtml(etat.coupure_pct)}"></div>
      </div>
      <p class="aide aide-coupure">En coupure, ce volume par rapport à la dernière semaine de travail (durées et répétitions).</p>
      <h3 class="sous-titre">Temps par semaine</h3>
      ${resume.manuel ? '' : message('info', 'Ces temps viennent de la hausse automatique. Change ce que tu veux puis enregistre : ce bloc suivra alors tes temps à toi.')}
      <div class="tableau-temps" id="tableau-temps">${tableau(etat)}</div>
      <div class="remplir"><label for="sport-remplir">Monter chaque semaine</label>
        <select id="sport-remplir"><option value="">Tous</option>${Object.keys(etat.temps).map((s) => `<option value="${s}">${echapperHtml(sport(s).libelle)}</option>`).join('')}</select>
        <select id="pas-remplir" aria-label="Temps ajouté chaque semaine">${PAS.map(([v, l]) => `<option value="${v}" ${v === 15 ? 'selected' : ''}>${echapperHtml(l)}</option>`).join('')}</select>
        <button type="button" class="bouton" id="remplir">Remplir</button></div>
      <div id="ecarts-bloc" aria-live="polite"></div>
      ${groupeChoix('progression', 'Quand le temps augmente', [{ valeur: 'VOLUME', libelle: "Plus d'endurance" }, { valeur: 'MIXTE', libelle: 'Plus de tout' }], etat.progression)}
      <p class="aide aide-progression" id="aide-progression-bloc"></p>
    </fieldset>
    <div class="erreurs" id="erreurs-bloc" aria-live="polite"></div>
    <div class="actions-bloc">
      <button type="submit" class="bouton principal" data-enregistrer>Enregistrer le bloc</button>
      <button type="button" class="bouton ecriture" id="dupliquer-bloc">Dupliquer</button>
      <button type="button" class="bouton danger ecriture" id="supprimer-bloc">Supprimer</button>
    </div></form>`;
}

const AIDES_PROGRESSION = {
  VOLUME: "Tes sorties faciles s'allongent, tes fractionnés gardent le même nombre de répétitions.",
  MIXTE: 'Tout augmente, y compris le nombre de répétitions des fractionnés.',
};

// Bloc ouvert : réglages, semaine type, montée en charge. vue : vueDuPlan ; messageHtml : résultat de la dernière écriture.
export function sectionBlocs(preparation, allures, indexBloc, { plan = [], vue, messageHtml = '', emploi, mesSports }) {
  const { blocs, seances, reglages } = preparation;
  if (!blocs.length) return '';
  const bloc = blocs[indexBloc];
  const grille = grilleDuBloc(bloc, seances);
  return `<div class="carte" id="carte-bloc"><h2>${indexBloc + 1}. ${echapperHtml(bloc.nom)}</h2>
    <div id="resultat-bloc" aria-live="polite">${messageHtml}</div>
    ${formulaireBloc(etatDuBloc(bloc, vue.blocs[indexBloc], grille, allures, reglages, mesSports), vue.blocs[indexBloc])}</div>
    <div class="carte" id="carte-semaine"><h2>Semaine type · ${echapperHtml(bloc.nom)}</h2>
    <p class="doux">Séances placées : <strong>${echapperHtml(formaterDureeLongue(volumeSemaine_s(grille, allures)))}</strong>.
      Touche une case vide pour placer une séance. Garde le doigt appuyé sur une séance pour la déplacer.</p>
    <div id="resultat-semaine" aria-live="polite"></div>
    ${sectionEmploiDuTemps(emploi.semaines, emploi.disponibilites)}
    ${grilleBloc(grille, indexBloc, allures)}${listeSeancesBloc(grille, indexBloc, allures)}</div>
    ${carteMonteeCharge({ plan, indexBloc, grille, allures, nomBloc: bloc.nom })}`;
}

// Positions de la grille (CSP : pas de style dans le HTML, element.style est permis) et toucher d'une case vide.
export function brancherGrille(zone) {
  const corps = zone.querySelector('.grille-corps');
  if (!corps) return;
  corps.style.height = `${corps.dataset.hauteur}px`;
  corps.querySelectorAll('[data-haut]').forEach((el) => {
    el.style.top = `${el.dataset.haut}px`;
    if (el.dataset.hauteur) {
      el.style.height = `${el.dataset.hauteur}px`;
      el.style.left = `${(Number(el.dataset.colonne) / Number(el.dataset.nb)) * 100}%`;
      el.style.width = `${100 / Number(el.dataset.nb)}%`;
    }
  });
  // Le lien couvre la zone de toucher (44 px au moins) ; le bloc coloré garde la hauteur de la séance.
  corps.querySelectorAll('.grille-bloc-visuel').forEach((v) => {
    v.style.marginTop = `${v.dataset.decalage}px`;
    v.style.height = `${v.dataset.hauteurVisuel}px`;
  });
  corps.querySelectorAll('.grille-jour').forEach((colonne) => {
    colonne.addEventListener('click', (ev) => {
      if (ev.target !== colonne) return; // une séance a été touchée
      const y = ev.clientY - colonne.getBoundingClientRect().top;
      location.hash = `#/placer?bloc=${corps.dataset.bloc}&jour=${colonne.dataset.jour}&heure=${heureDepuisPosition(y)}`;
    });
  });
}

// Formulaire du bloc : le tableau se recalcule à chaque saisie (totaux, coupure, écarts avec les séances placées).
function brancherFormulaire(form, etat, plafond_h) {
  const $ = (sel) => form.querySelector(sel);
  const pct = () => { const n = Number($('#coupure-pct').value.trim()); return Number.isInteger(n) ? n : NaN; };
  function majTotaux() {
    const totaux = totauxTableau(etat.temps, etat.travail);
    totaux.forEach((m, j) => { $(`[data-total="${j}"]`).textContent = formaterTemps(m); });
    if (etat.coupures) {
      const reduit = (m) => (etat.coupure_pct > 0 ? formaterTemps((m * etat.coupure_pct) / 100) : '-');
      for (const [s, l] of Object.entries(etat.temps)) $(`[data-coupure="${s}"]`).textContent = reduit(l.at(-1));
      $('[data-total="coupure"]').textContent = reduit(totaux.at(-1));
    }
    $('#coupure-pct').disabled = !etat.coupures;
    const textes = ecartsGrille(etat.temps, etat.parSport).map((e) => (e.type === 'SANS_SEANCE'
      ? `${sport(e.sport).libelle} : ${formaterTemps(e.voulu_min)} voulu, mais aucune séance placée dans la semaine type.`
      : `${sport(e.sport).libelle} : ${formaterTemps(e.voulu_min)} voulu pour ${formaterTemps(e.place_min)} placé. Ajoute une séance, sinon celles d'ici seront très allongées.`));
    if (plafond_h && totaux.some((m) => m > plafond_h * 60)) textes.push(`Une semaine dépasse ton plafond de ${formaterTemps(plafond_h * 60)}.`);
    $('#ecarts-bloc').innerHTML = textes.map((t) => message('info', t)).join('');
  }
  function majTableau() {
    $('#tableau-temps').innerHTML = tableau(etat);
    majTotaux();
  }
  const majAide = () => { $('#aide-progression-bloc').textContent = AIDES_PROGRESSION[etat.progression] ?? ''; };
  $('#tableau-temps').addEventListener('input', (ev) => {
    const minutes = lireTemps(ev.target.value);
    ev.target.classList.toggle('invalide', minutes === null);
    etat.temps[ev.target.dataset.sport][Number(ev.target.dataset.semaine)] = minutes ?? NaN;
    majTotaux();
  });
  $('#tableau-temps').addEventListener('change', (ev) => {
    const minutes = lireTemps(ev.target.value);
    if (minutes !== null) ev.target.value = formaterTemps(minutes);
  });
  $('#tableau-temps').addEventListener('focusin', (ev) => ev.target.select?.());
  $('#travail-bloc').addEventListener('change', (ev) => {
    etat.travail = Number(ev.target.value);
    etat.temps = redimensionnerTemps(etat.temps, etat.travail);
    majTableau();
  });
  $('#coupures-bloc').addEventListener('change', (ev) => { etat.coupures = Number(ev.target.value); majTableau(); });
  $('#coupure-pct').addEventListener('input', () => { etat.coupure_pct = pct(); majTotaux(); });
  $('#remplir').addEventListener('click', () => {
    etat.temps = remplirProgression(etat.temps, $('#sport-remplir').value || null, Number($('#pas-remplir').value));
    majTableau();
  });
  brancherChoix(form, (_, valeur) => { etat.progression = valeur; majAide(); });
  majTotaux();
  majAide();
}

// Séances de la grille à glisser vers un autre jour ou une autre heure (quart d'heure), ou vers "Sans heure" (D-59).
// gene(jour, heure, duree) : vrai si le créneau visé est occupé (F-155), la séance tenue passe alors en alerte.
function brancherSeancesGlissees(zone, grille, { deplacer, gene, allures }) {
  const corps = zone.querySelector('.grille-corps');
  const cellules = [...zone.querySelectorAll('.grille-cellule')];
  const colonnes = [...zone.querySelectorAll('.grille-jour')];
  zone.querySelectorAll('.grille [data-emplacement]').forEach((lien) => {
    const seance = grille.find((s) => s.emplacement === Number(lien.dataset.emplacement));
    const visuel = lien.querySelector('.grille-bloc-visuel') ?? lien;
    const heureVisuel = lien.querySelector('.grille-bloc-heure');
    const geneAuDepart = () => gene(seance.jour, seance.heure, dureeOccupee_s(seance, allures));
    let origine = null;
    let cible = null;
    const surligner = (el) => [...cellules, ...colonnes].forEach((c) => c.classList.toggle('cible-glissee', c === el));
    brancherGlisser(lien, {
      actif: () => navigator.onLine,
      surDebut: () => {
        const r = visuel.getBoundingClientRect();
        origine = { x: r.left + r.width / 2, haut: r.top + window.scrollY, prise: null };
        lien.classList.add('tenue');
      },
      surBouge: ({ x, y }) => {
        origine.prise ??= { x, y: y + window.scrollY };
        const dx = x - origine.prise.x;
        const dy = y + window.scrollY - origine.prise.y;
        lien.style.transform = `translate(${dx}px, ${dy}px)`;
        const centre = origine.x + dx;
        const rang = colonnes.findIndex((c) => centre <= c.getBoundingClientRect().right);
        const jour = rang === -1 ? 7 : rang + 1;
        const cadre = corps.getBoundingClientRect();
        const dansGrille = y >= cadre.top && seance.sport !== 'REPOS'; // un repos n'a pas d'heure
        const heure = dansGrille ? heureGlissee(origine.haut + dy - window.scrollY - cadre.top) : null;
        cible = { jour, heure };
        if (heureVisuel) heureVisuel.textContent = heure ?? '-';
        lien.classList.toggle('chevauche', gene(jour, heure, dureeOccupee_s(seance, allures)));
        surligner(dansGrille ? colonnes[jour - 1] : cellules[jour - 1]);
      },
      surFin: async ({ annule }) => {
        surligner(null);
        const change = cible && (cible.jour !== seance.jour || cible.heure !== (seance.heure ?? null));
        lien.classList.add('en-attente');
        if (annule || !change || !(await deplacer(seance, cible))) {
          lien.classList.remove('tenue', 'en-attente');
          lien.style.transform = '';
          lien.classList.toggle('chevauche', geneAuDepart());
          if (heureVisuel) heureVisuel.textContent = seance.heure;
        }
      },
    });
  });
}

// Boutons du bloc ouvert. recharger(texte, indexBloc, zone du message) réaffiche l'écran ; echec(cible, e) affiche l'erreur.
export function brancherBlocs(zone, { preparation, allures, vue, indexBloc, recharger, echec, emploi, mesSports }) {
  const { blocs, seances, reglages } = preparation;
  if (!blocs.length) return;
  const $ = (sel) => zone.querySelector(sel);
  // Le bloc visé doit être toujours le même dans la préparation relue (revue finale I-2).
  const nom = blocs[indexBloc].nom;
  const surBloc = (transformer) => (b) => { verifierPosition(b, indexBloc, nom); return transformer(b); };
  const ecrire = async (transformer, texte, index, cible, ou = 'bloc') => {
    try {
      await modifierPreparation((p) => ({ reglages: p.reglages, blocs: transformer(p.blocs ?? []) }));
      recharger(texte, index, ou);
      return true;
    } catch (e) { echec(cible, e); return false; }
  };
  const grille = grilleDuBloc(blocs[indexBloc], seances);
  const etat = etatDuBloc(blocs[indexBloc], vue.blocs[indexBloc], grille, allures, reglages, mesSports);
  brancherFormulaire($('#form-bloc'), etat, reglages.plafond_h);
  brancherEdition($('#form-bloc'), { lecture: false });
  $('#form-bloc').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const { travail, coupures, coupure_pct, progression } = etat;
    const reglesBloc = { nom: $('#nom-bloc').value.trim(), travail, coupures, coupure_pct, progression, temps: tempsAGarder(etat.temps, etat.parSport) };
    const erreurs = Object.values(validerBlocs(reglerBloc([blocs[indexBloc]], 0, reglesBloc)));
    if (erreurs.length) { $('#erreurs-bloc').innerHTML = message('erreur', erreurs.join(' ')); return; }
    ecrire(surBloc((b) => reglerBloc(b, indexBloc, reglesBloc)), 'Bloc enregistré.', indexBloc, '#erreurs-bloc');
  });
  $('#dupliquer-bloc').addEventListener('click', () => ecrire(surBloc((b) => dupliquerBloc(b, indexBloc)), 'Bloc dupliqué : change ses temps et sa semaine type.', indexBloc + 1, '#erreurs-bloc'));
  $('#supprimer-bloc').addEventListener('click', () => {
    if (!confirm(`Supprimer le bloc "${nom}" ? Ses séances restent dans Mes séances.`)) return; // texte, pas du HTML
    ecrire(surBloc((b) => supprimerBloc(b, indexBloc)), 'Bloc supprimé. Renvoie le plan pour mettre ton calendrier à jour.', Math.max(0, indexBloc - 1), '#erreurs-bloc', 'plan');
  });

  // D-59 : déplacer une séance dans la semaine type en la glissant, ou la retirer du bloc.
  const surSeance = (s, transformer) => (b) => { verifierPosition(b, indexBloc, nom, s.emplacement, s.id); return transformer(b); };
  const gene = brancherEmploiDuTemps(zone, emploi.semaines, emploi.disponibilites); // F-155
  brancherSeancesGlissees(zone, grille, { gene, allures, deplacer: (s, { jour, heure }) => ecrire(
    surSeance(s, (b) => modifierEmplacement(b, indexBloc, s.emplacement, { jour, heure })),
    `Séance déplacée : ${JOURS[jour - 1].toLowerCase()}${heure ? ` à ${heure}` : ', sans heure'}.`, indexBloc, '#resultat-semaine', 'semaine', // texte, pas du HTML
  ) });
  zone.querySelectorAll('[data-retirer]').forEach((bouton) => bouton.addEventListener('click', () => {
    const s = grille.find((x) => x.emplacement === Number(bouton.dataset.retirer));
    if (!confirm(`Retirer "${s.titre}" de ce bloc ? Elle reste dans Mes séances.`)) return; // texte, pas du HTML
    ecrire(surSeance(s, (b) => retirerEmplacement(b, indexBloc, s.emplacement)), 'Séance retirée du bloc.', indexBloc, '#resultat-semaine', 'semaine');
  }));
}
