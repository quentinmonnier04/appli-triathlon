// Composants d'affichage partagés (ENF-22). Produisent du HTML ; aucun calcul métier.

import {
  echapperHtml, formaterDuree, formaterDureeLongue, formaterDistance, formaterKmCourt, formaterVitesse, formaterDateCourte, formaterHorodatage, formaterEntier, decouperUnite, formaterJourMois,
} from '../logique/format.js';
import { formaterDureeSaisie, DUREE_CHAMP_VIDE, resumeEtapes } from '../logique/seance.js';
import { MESSAGES, formaterMessage } from '../logique/messages.js';
import { sport } from '../logique/sports.js';
import { barresSeance, rectanglesGraphique } from '../logique/graphique-seance.js';
import { graduationsZones } from '../logique/cibles.js';
import { estSeanceExercices, normaliserBloc, detailExercice, detailTours } from '../logique/renforcement.js';
import { icone, iconeSport } from './icones.js';

// Message d'état : type 'succes', 'erreur' ou 'info' ; le texte est échappé.
export function message(type, texte, lienHtml = '') {
  return `<div class="message ${type}" role="${type === 'erreur' ? 'alert' : 'status'}">
    <span class="message-icone">${icone(type)}</span><span>${echapperHtml(texte)}${lienHtml ? ' ' + lienHtml : ''}</span></div>`;
}

// Message correspondant à une ErreurApi (5.4, 9.5) : M-02 pour les identifiants, M-07 sinon.
// lienReglages : ajoute le lien vers Réglages (inutile quand on y est déjà).
export function messageErreurApi(erreur, { lienReglages = true } = {}) {
  // Préparation illisible, pas encore migrée ou changée ailleurs (L8, revue finale) : message propre à l'erreur.
  if (['ILLISIBLE', 'MIGRATION', 'CHANGEE', 'TROP_LONG'].includes(erreur?.type)) return message('erreur', erreur.message);
  if (erreur?.type === 'IDENTIFIANTS') {
    return message('erreur', MESSAGES['M-02'], lienReglages ? '<a href="#/reglages">Ouvrir les réglages</a>' : '');
  }
  return message('erreur', MESSAGES['M-07']);
}

// Squelette de chargement (ENF-22).
export function squelette() {
  return '<div class="carte" aria-busy="true" aria-label="Chargement"><div class="squelette grand"></div><div class="squelette"></div><div class="squelette"></div></div>';
}

// Bandeau hors ligne avec la date des données affichées (ENF-06, M-03).
export function bandeauHorsLigne(chargeLe) {
  return message('info', formaterMessage('M-03', formaterHorodatage(chargeLe)));
}

// Icône du sport dans sa couleur (ENF-18, ENF-19 : couleur + icône), avec le nom du sport pour les lecteurs d'écran.
export function pastilleSport(code) {
  const s = sport(code);
  return `<span class="pastille sport-${s.code}" role="img" aria-label="${echapperHtml(s.libelle)}">${iconeSport(s.code)}</span>`;
}

// Bouton ou lien rond d'action de l'en-tête (retour, rafraîchir, réglages...) avec une icône SVG.
export function boutonIcone(nom, libelle, { href = null, id = null, classe = '' } = {}) {
  const attributs = `class="icone-bouton${classe ? ' ' + classe : ''}"${id ? ` id="${id}"` : ''} aria-label="${echapperHtml(libelle)}"`;
  const estRetour = nom === 'retour' || nom === 'fermer' ? ' data-retour' : ''; // D-76 : écran précédent, href = écran parent en secours
  return href ? `<a ${attributs}${estRetour} href="${href}">${icone(nom, 22)}</a>` : `<button type="button" ${attributs}>${icone(nom, 22)}</button>`;
}

// Petite flèche des cartes cliquables.
export function flecheLien() {
  return `<span class="lien-fleche">${icone('fleche', 20)}</span>`;
}

// Chiffre en grand suivi de son unité en petit (design E) ; rien si la valeur est absente.
// libelle : texte lu par les lecteurs d'écran avant la valeur (ex. "Distance").
function chiffre(libelle, texte, classe = 'chiffre') {
  const v = decouperUnite(texte);
  if (!v) return '';
  return `<span class="${classe}"><span class="lecteur">${echapperHtml(libelle)} : </span>${echapperHtml(v.valeur)}${v.unite ? `<span class="unite"> ${echapperHtml(v.unite)}</span>` : ''}</span>`;
}

// Une statistique : petite étiquette et valeur ; rien si la valeur est absente.
export function stat(etiquette, valeur) {
  if (valeur === null || valeur === undefined) return '';
  return `<div class="stat"><span class="stat-valeur">${echapperHtml(valeur)}</span><span class="stat-etiquette">${echapperHtml(etiquette)}</span></div>`;
}

// Sport dans la bande de l'Agenda (F-33, D-66) : icône entourée d'un anneau (part du temps total), kilomètres et nom ;
// un sport sans distance (renfo) garde sa durée (D-67).
// l : ligne de totauxParSport. L'anneau utilise des attributs SVG (pas de style en ligne, CSP).
// prevu : anneau en 20 tirets, pour distinguer le prévu du réalisé (F-32, D-81) ; un tiret coloré par tranche de 5 % du temps.
export function anneauSport(l, { prevu = false } = {}) {
  const libelle = echapperHtml(sport(l.sport).libelle);
  const duree = formaterDureeLongue(l.duree_s);
  const km = formaterKmCourt(l.distance_m);
  const tirets = prevu ? `${'3 2 '.repeat(Math.max(1, Math.round(l.pct / 5)))}0 100` : `${l.pct} ${100 - l.pct}`;
  const arc = l.pct > 0 ? `<circle class="anneau-part" cx="22" cy="22" r="19.5" pathLength="100" stroke-dasharray="${tirets}" transform="rotate(-90 22 22)"/>` : '';
  return `<li class="anneau-sport sport-${l.sport}" aria-label="${libelle} : ${km ? `${km}, ` : ''}${duree}, ${l.pct} % du temps">
    <span class="anneau${prevu ? ' anneau-prevu' : ''}" aria-hidden="true"><svg viewBox="0 0 44 44"><circle class="anneau-fond" cx="22" cy="22" r="19.5" pathLength="100"${prevu ? ' stroke-dasharray="3 2" transform="rotate(-90 22 22)"' : ''}/>${arc}</svg>${iconeSport(l.sport)}</span>
    <strong>${km ?? duree}</strong><span class="doux">${libelle}</span></li>`;
}

// Carte d'une séance prévue, dessinée en contour pour la distinguer du réalisé (F-32) ; elle ouvre la modification (F-43).
// reglages : seuils et zones par sport, pour chiffrer les zones (F-176).
// href : lien construit par l'appelant (ex. séance d'un athlète coaché, F-144) ; mention : texte ajouté après "Prévu".
export function carteSeancePrevue(s, { href = null, mention = '', reglages = {} } = {}) {
  if (s.objectif) return carteObjectif(s);
  const details = [formaterDuree(s.duree_s), formaterDistance(s.distance_m, s.sport)].filter(Boolean).join(' · ');
  const sp = sport(s.sport);
  return `<a class="carte carte-prevue sport-${sp.code}" href="${href ?? `#/seance/${encodeURIComponent(s.id)}`}">
    <div class="carte-activite-tete"><span class="pastille pastille-contour sport-${sp.code}" role="img" aria-label="${echapperHtml(sp.libelle)}">${iconeSport(sp.code)}</span>
      <div class="carte-activite-titre"><strong>${echapperHtml(s.titre)}</strong>
        <span class="doux">${s.faite ? 'Fait' : 'Prévu'}${mention ? ` · ${echapperHtml(mention)}` : ''} · ${s.heure ? `${echapperHtml(s.heure)} · ` : ''}${echapperHtml(sp.libelle)}${details ? ' · ' + echapperHtml(details) : ''}</span></div></div>
    ${noteCourte(s)}</a>${detailSeance(s, reglages)}`;
}

// Carte de la course objectif dans l'agenda (F-80) : elle ouvre l'écran Objectif.
function carteObjectif(s) {
  const sp = sport(s.sport);
  return `<a class="carte carte-prevue carte-objectif" href="#/objectif">
    <div class="carte-activite-tete"><span class="pastille pastille-objectif" role="img" aria-label="Objectif">${icone('drapeau')}</span>
      <div class="carte-activite-titre"><strong>${echapperHtml(s.titre)}</strong>
        <span class="doux">Objectif · ${echapperHtml(s.sport === 'ENCHAINEMENT' ? 'Triathlon' : sp.libelle)}</span></div></div></a>`;
}

// Carte d'une activité (F-11, design E) : sport en majuscules dans sa couleur avec son icône, titre, date et heure à droite,
// chiffres clés en grand (distance, durée), vitesse ou allure et charge en second.
// apercu : place réservée pour l'aperçu du tracé GPS (F-71), remplie par ui/carte.js.
// grille : variante de l'accueil (F-21) avec les chiffres en colonnes et leur libellé dessous ; prefixeDate : ex. "Dernière activité".
export function carteActivite(a, { apercu = false, grille = false, prefixeDate = '' } = {}) {
  const sp = sport(a.sport);
  const vitesse = formaterVitesse(a.sport, a.distance_m, a.duree_s);
  const libelleVitesse = a.sport === 'VELO' ? 'Vitesse' : 'Allure';
  const charge = formaterEntier(a.charge);
  // Variante de l'accueil : date courte jj/mm, pour laisser la place au sport et au titre.
  const date = grille ? formaterJourMois(a.date) : formaterDateCourte(a.date, a.heure);
  const tete = `<div class="carte-tete"><span class="sport-titre">${iconeSport(sp.code)}<span class="sport-titre-texte">${echapperHtml(sp.libelle)} · ${echapperHtml(a.titre)}</span></span>
      <span class="carte-date">${prefixeDate ? `${echapperHtml(prefixeDate)} · ` : ''}${echapperHtml(date)}</span></div>`;
  let corps;
  if (grille) {
    const colonnes = [
      [formaterDistance(a.distance_m, a.sport), 'Distance'],
      [formaterDureeSaisie(a.duree_s) || null, 'Durée'],
      [vitesse, libelleVitesse],
      [charge, 'Charge'],
    ].filter(([v]) => v).map(([v, l]) => {
      const d = decouperUnite(v);
      return `<div class="chiffre-colonne"><span class="chiffre">${echapperHtml(d.valeur)}</span><span class="chiffre-libelle">${echapperHtml(d.unite || l.toLowerCase())}</span></div>`;
    });
    corps = `<div class="chiffres-grille colonnes-${colonnes.length}">${colonnes.join('')}</div>`;
  } else {
    corps = `<div class="chiffres">
      ${chiffre('Distance', formaterDistance(a.distance_m, a.sport))}
      ${chiffre('Durée', formaterDuree(a.duree_s))}
      ${chiffre(libelleVitesse, vitesse, 'chiffre-second')}
      ${charge !== null ? `<span class="chiffre-second"><span class="lecteur">Charge : </span>${charge}<span class="unite"> charge</span></span>` : ''}</div>`;
  }
  return `<a class="carte carte-activite sport-${sp.code}" href="#/activite/${encodeURIComponent(a.id)}">
    ${tete}${corps}${apercu && a.a_gps ? `<span class="apercu-trace sport-${sp.code}" data-apercu="${echapperHtml(a.id)}"></span>` : ''}</a>`;
}

// Groupe de boutons à choix unique (F-60, F-62) : options [{ valeur, libelle, icone? }].
// "court" : affiche la valeur au lieu du libellé (grille du RPE), le libellé passe en info-bulle.
export function groupeChoix(champ, etiquette, options, valeur, { court = false } = {}) {
  return `<div class="champ"><span class="etiquette-champ" id="etiquette-${champ}">${echapperHtml(etiquette)}</span>
    <div class="choix-groupe${court ? ' choix-court' : ''}${options.length === 4 ? ' choix-quatre' : ''}" role="radiogroup" aria-labelledby="etiquette-${champ}">
      ${options.map((o) => `<button type="button" class="filtre" role="radio" aria-checked="${o.valeur === valeur}"
        data-champ="${champ}" data-valeur="${o.valeur}"${court ? ` title="${echapperHtml(o.libelle)}" aria-label="${o.valeur} : ${echapperHtml(o.libelle)}"` : ''}>
        ${o.icone ? `<span aria-hidden="true">${o.icone}</span> ` : ''}${court ? o.valeur : echapperHtml(o.libelle)}</button>`).join('')}
    </div><div class="aide" id="aide-${champ}"></div></div>`;
}

// Branche les groupes de choix d'un formulaire : un appui choisit, un second appui retire le choix.
// surChangement(champ, valeur ou null) est appelé à chaque changement.
export function brancherChoix(racine, surChangement) {
  racine.querySelectorAll('[role="radio"][data-champ]').forEach((bouton) => {
    bouton.addEventListener('click', () => {
      const champ = bouton.dataset.champ;
      const choisi = bouton.getAttribute('aria-checked') !== 'true';
      racine.querySelectorAll(`[data-champ="${champ}"]`).forEach((b) => b.setAttribute('aria-checked', 'false'));
      bouton.setAttribute('aria-checked', String(choisi));
      const v = bouton.dataset.valeur;
      surChangement(champ, choisi ? (/^\d+$/.test(v) ? Number(v) : v) : null); // valeur numérique ou code (ex. sport)
    });
  });
}

// ENF-07 : sans réseau, les boutons d'écriture sont désactivés avec le message M-04.
// Les écouteurs se retirent d'eux-mêmes quand le formulaire quitte la page.
export function surveillerReseau(formulaire, zoneMessage, boutons) {
  function maj() {
    if (!formulaire.isConnected) {
      window.removeEventListener('online', maj);
      window.removeEventListener('offline', maj);
      return;
    }
    const enLigne = navigator.onLine;
    zoneMessage.innerHTML = enLigne ? '' : message('info', MESSAGES['M-04']);
    boutons.forEach((b) => { b.disabled = !enLigne; });
  }
  window.addEventListener('online', maj);
  window.addEventListener('offline', maj);
  maj();
}

// Exercices d'une séance de renfo (F-161) : un titre par bloc, une ligne par exercice. Balises span : la liste est aussi
// affichée dans des boutons et des liens.
export function listeExercices(seance) {
  return `<span class="exercices">${seance.blocs.map(normaliserBloc).map((b) => {
    const titre = [b.nom, detailTours(b)].filter(Boolean).join(' · ');
    return `${titre ? `<span class="exercices-titre">${echapperHtml(titre)}</span>` : ''}${b.exercices.map((e) => `<span class="exercice-ligne">
      <span>${echapperHtml(e.nom)}</span> <span class="exercice-detail">${echapperHtml(detailExercice(e))}</span></span>`).join('')}`;
  }).join('')}</span>`;
}

// D-85 : une séance n'affiche que l'essentiel ; ses exercices et ses consignes se déplient au toucher. Une note d'une
// ligne reste visible : la replier ne ferait pas gagner de place.
const estNoteCourte = (s) => !estSeanceExercices(s) && s.description?.length <= 60 && !s.description.includes('\n');
export function noteCourte(s) {
  return estNoteCourte(s) ? `<p class="description-seance">${echapperHtml(s.description)}</p>` : '';
}
// F-176 : étapes d'une séance structurée, chaque zone avec sa cible. L'unité ne se sépare pas de son nombre en fin de ligne.
const texteCible = (t) => echapperHtml(t).replace(/ (?=\/km|\/100 m|W\b|bpm|tr\/min|km\/h)/g, '\u00a0');
export function listeEtapes(s, reglages = {}) {
  return resumeEtapes(s.blocs, s.sport, reglages[s.sport]).map((l) => `<li><strong>${echapperHtml(l.nom)}</strong><span>${texteCible(l.detail)}</span></li>`).join('');
}
export function detailSeance(s, reglages = {}) {
  const exercices = estSeanceExercices(s);
  const etapes = !exercices && s.blocs?.length > 0;
  const consignes = s.description && !estNoteCourte(s);
  if (!exercices && !etapes && !consignes) return '';
  const titre = exercices ? resumeExercices(s) : !etapes ? 'Voir les consignes' : consignes ? 'Étapes et consignes' : 'Voir les étapes';
  return `<details class="detail-seance"><summary>${titre}</summary>
    ${exercices ? listeExercices(s) : ''}${etapes ? `<ol class="etapes-lues">${listeEtapes(s, reglages)}</ol>` : ''}${consignes ? `<p class="consignes-completes">${echapperHtml(s.description)}</p>` : ''}</details>`;
}
export function resumeExercices(s) {
  const nb = s.blocs.reduce((n, b) => n + normaliserBloc(b).exercices.length, 0);
  return `${nb} exercice${nb > 1 ? 's' : ''}`;
}

// Graphique des blocs d'une séance (F-41, F-84, F-20) : une barre par étape, largeur = durée, hauteur et
// couleur = zone ; barre en pointillés = durée estimée (étape en distance sans allure seuil). '' si rien à dessiner.
export function graphiqueSeance(seance, allures = {}, { compact = false } = {}) {
  if (estSeanceExercices(seance)) return compact ? detailSeance({ blocs: seance.blocs }) : listeExercices(seance); // D-85
  const largeur = 300;
  const hauteur = compact ? 40 : 80;
  const barres = barresSeance(seance, allures);
  const rectangles = rectanglesGraphique(barres, largeur, hauteur);
  if (!rectangles.length) return '';
  return `<svg class="graphique-seance${compact ? ' compact' : ''}" viewBox="0 0 ${largeur} ${hauteur}" preserveAspectRatio="none"
    role="img" aria-label="Profil de la séance, ${formaterDuree(barres.total_s)}">
    ${rectangles.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.largeur}" height="${r.hauteur}" class="${r.classe}"></rect>`).join('')}</svg>`;
}

// F-176, D-87 : le même graphique avec un axe vertical gradué, une graduation par limite de zone : allure en course et en
// natation, watts à vélo. Sans seuil dans le profil, le graphique seul.
export function graphiqueGradue(seance, allures = {}, reglages = {}) {
  const r = reglages[seance.sport];
  const axe = graduationsZones(seance.sport, r);
  const largeur = 300;
  const hauteur = 100;
  const barres = barresSeance(seance, allures);
  const rectangles = rectanglesGraphique(barres, largeur, hauteur, axe && r);
  if (!rectangles.length || estSeanceExercices(seance)) return '';
  const lignes = axe ? axe.valeurs.map((v, i) => (v ? `<line x1="0" x2="${largeur}" y1="${(4 - i) * 20}" y2="${(4 - i) * 20}"></line>` : '')).join('') : '';
  return `<div class="graphique-gradue">${axe ? `<div class="axe-zones" aria-hidden="true"><span class="axe-unite">${echapperHtml(axe.unite)}</span>
      ${[...axe.valeurs].reverse().map((v) => `<span>${echapperHtml(v)}</span>`).join('')}</div>` : ''}
    <svg class="graphique-seance" viewBox="0 0 ${largeur} ${hauteur}" preserveAspectRatio="none"
      role="img" aria-label="Profil de la séance, ${formaterDuree(barres.total_s)}">${lignes}
      ${rectangles.map((x) => `<rect x="${x.x}" y="${x.y}" width="${x.largeur}" height="${x.hauteur}" class="${x.classe}"></rect>`).join('')}</svg></div>`;
}

// F-168 : lecture des étapes dans une description, chargée à part : ses expressions régulières (lookbehind) demandent
// Safari 16.4 ; sur un appareil plus ancien, null et le reste de l'appli marche normalement.
export function chargerLectureDescription() {
  return import('../logique/description-seance.js').catch(() => null);
}

// --- Mode lecture et modification des formulaires (D-27) ---
// Après un enregistrement, un formulaire passe en lecture : champs figés, boutons masqués, un petit crayon seul.
// Le crayon ouvre la modification : Enregistrer les modifications (actif seulement après un changement et en ligne),
// Supprimer et les autres actions, Annuler. Structure attendue dans le formulaire :
//   <fieldset class="champs-formulaire"> : les champs ; [data-crayon] : le crayon (ou option crayon) ;
//   [data-enregistrer] : le bouton d'enregistrement ; [data-annuler] : facultatif ; .action-edition : actions masquées en lecture.

// Bouton crayon, à placer dans le formulaire (coin haut droit d'une carte) ou dans l'en-tête de l'écran.
export function boutonCrayon(libelle = 'Modifier') {
  return `<button type="button" class="icone-bouton bouton-crayon" data-crayon aria-label="${echapperHtml(libelle)}">${icone('crayon', 20)}</button>`;
}

// Bouton Annuler du mode modification (absent pour un nouvel élément : rien à retrouver).
export function boutonAnnuler() {
  return '<button type="button" class="bouton action-edition" data-annuler>Annuler</button>';
}

// lecture : état de départ (true pour un élément déjà enregistré) ; nouveau : élément pas encore enregistré
// (Enregistrer actif sans changement) ; crayon : bouton hors du formulaire ; surAnnuler : réaffiche les valeurs enregistrées ;
// reseau : false pour un réglage gardé sur l'appareil (enregistrable hors ligne).
// Renvoie { passer(enLecture), estModifie() }.
export function brancherEdition(form, { lecture = true, nouveau = false, crayon = null, surAnnuler = null, reseau = true } = {}) {
  const champs = form.querySelector('fieldset.champs-formulaire');
  const boutonModifier = crayon ?? form.querySelector('[data-crayon]');
  const enregistrer = form.querySelector('[data-enregistrer]');
  let modifie = false;
  const enLecture = () => form.classList.contains('en-lecture');
  function maj() {
    if (!form.isConnected) {
      window.removeEventListener('online', maj);
      window.removeEventListener('offline', maj);
      return;
    }
    if (enregistrer) enregistrer.disabled = (reseau && !navigator.onLine) || (!nouveau && !modifie); // ENF-07
  }
  function passer(versLecture) {
    // En lecture, un champ vide (heure, description...) est masqué.
    form.querySelectorAll('.champ').forEach((c) => {
      const saisies = c.querySelectorAll('input, textarea, select');
      c.classList.toggle('champ-vide', versLecture && saisies.length > 0 && [...saisies].every((x) => !x.value.trim()
        || (x.dataset.duree !== undefined && x.value === DUREE_CHAMP_VIDE))); // durée à zéro = pas de durée (D-69)
    });
    form.classList.toggle('en-lecture', versLecture);
    if (champs) champs.disabled = versLecture;
    if (boutonModifier) boutonModifier.hidden = !versLecture;
    modifie = false;
    maj();
  }
  const marquer = () => { if (!enLecture()) { modifie = true; maj(); } };
  form.addEventListener('input', marquer);
  form.addEventListener('change', marquer);
  champs?.addEventListener('click', (ev) => { if (ev.target.closest('button')) marquer(); });
  boutonModifier?.addEventListener('click', () => passer(false));
  form.querySelector('[data-annuler]')?.addEventListener('click', () => (surAnnuler ? surAnnuler() : passer(true)));
  window.addEventListener('online', maj);
  window.addEventListener('offline', maj);
  passer(lecture);
  return { passer, estModifie: () => modifie };
}
