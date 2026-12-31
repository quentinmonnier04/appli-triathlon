// Écran E-05 "Programmer une séance" : création (F-40), séance structurée par blocs (F-41) envoyée sous forme
// de texte Intervals.icu (F-42), modification et suppression (F-43), déplacement (F-44), duplication (F-45),
// repos (F-46), bibliothèque Intervals.icu (F-47). Écriture en ligne seulement (ENF-07, D-05).
// Routes : #/seance/nouvelle?date=...&depuis=...  et  #/seance/{id}
// L8 : le même éditeur sert aux séances de la semaine type (F-81) : #/seance-type/nouvelle?jour=N&heure=hh:mm et #/seance-type/{id}.
// Heure facultative pour toutes les séances (F-40, F-81).
// F-165, D-65 : une nouvelle séance est "à faire" ou "déjà faite" (#/seance/nouvelle?faite=1, &depuis=ID pour une séance prévue) ;
// une séance faite devient une activité. D-77 : #/seance/nouvelle?activite=ID (vérifié) modifie une séance faite saisie à la main.
// LCO (F-144, D-52) : ?athlete=ID (vérifié) écrit dans le calendrier d'un athlète que je coache ; retour à l'écran Coach.

import { lireSeance, creerSeance, modifierSeance, deplacerSeance, supprimerSeance } from '../api/evenements.js';
import { creerSeanceFaite, modifierSeanceFaite, rafraichirDetail, activiteDeLaSeance } from '../api/activites.js';
import { validerSeanceFaite, externalIdFaite, versEditeur } from '../logique/seance-faite.js';
import { ECHELLE_RPE, libelleEchelle } from '../logique/ressenti.js';
import { listerModeles } from '../api/bibliotheque.js';
import {
  lirePreparation, modifierPreparation, lireSeanceBibliotheque, enregistrerSeanceBibliotheque, supprimerSeanceBibliotheque,
  enregistrerVariante,
} from '../api/preparation.js';
import { ajouterEmplacement, utilisationsSeance } from '../logique/blocs.js';
import {
  TYPES_BLOC, CIBLES, cibleParDefaut, contenuVersTexte, dureeTotaleBlocs, validerSeance, modeleParDefaut,
  lireDureeSaisie, lireDistanceSaisie, totauxRecalcules, lireDureeEtape, formaterDureeSaisie, formaterDureeEtape, formaterDureeChamp, DUREE_CHAMP_VIDE,
} from '../logique/seance.js';
import {
  EXERCICES_COURANTS, estSeanceExercices, exerciceVide, blocExercicesVide, estBlocExercices, normaliserBloc, lireDureeExercice, lireCharge,
  chargeSaisie, LONGUEUR_NOM,
} from '../logique/renforcement.js';
import { allureTexte, lireAllure } from '../logique/allures.js';
import { cibleZone, lireCadence, seuilManquant } from '../logique/cibles.js';
import { lireMesSports } from '../api/session.js';
import { sport, SPORTS_CHOIX } from '../logique/sports.js';
import { jourISO, dateParametre, ajouterJours } from '../logique/dates.js';
import { MESSAGES } from '../logique/messages.js';
import { echapperHtml, formaterDureeLongue, formaterDistance } from '../logique/format.js';
import {
  message, messageErreurApi, squelette, graphiqueSeance, listeEtapes, boutonIcone, boutonCrayon, boutonAnnuler, brancherEdition, listeExercices,
  groupeChoix, brancherChoix, chargerLectureDescription,
} from './composants.js';
import { icone, iconeSport } from './icones.js';
import { lireAlluresSeuil, lireReglagesSports } from '../api/profil.js';
import { typesProposes, libelleType } from '../logique/types-seance.js';
import { JOURS } from './blocs.js';
import { idAthleteValide } from '../logique/coach.js';
import { lireDisponibilites } from '../api/disponibilites.js';
import { occupationsDuJour, creneauxLibres, conflits, aDesDisponibilites } from '../logique/disponibilites.js';
import { volumeSeance_s, dureeOccupee_s, distanceSansAllure } from '../logique/plan.js';
import { bandeJour, placerBande } from './emploi-du-temps.js';
import { terminerVers } from './navigation.js';

// Message affiché après un enregistrement, quand l'écran se réaffiche en lecture (D-27).
let messageEnAttente = '';

// Sports programmables (types reconnus par Intervals.icu) et repos (note du calendrier).
const SPORTS_PROGRAMMABLES = ['NATATION', 'VELO', 'CAP', 'RENFO', 'AUTRE', 'REPOS'];

// Nouvelle étape vide, en durée par défaut.
const etapeVide = (zone = null) => ({ duree_s: null, distance_m: null, zone, mode: 'duree' });

function nouveauBloc(type, sportCode) {
  const cible = cibleParDefaut(sportCode);
  if (type === 'REPETITIONS') return { type, cible, repetitions: 5, effort: etapeVide(4), recup: etapeVide(1) };
  return { type, cible, etape: etapeVide({ ECHAUFFEMENT: 2, CONTINU: 3, RETOUR_CALME: 1 }[type]) };
}

// Mode d'affichage d'une étape (durée ou distance), déduit des valeurs si besoin.
const modeEtape = (e) => e.mode ?? (e.distance_m ? 'distance' : 'duree');

// Copie des blocs sans les informations propres au formulaire (mode).
function blocsPropres(blocs) {
  const propre = (e) => (e ? { ...(modeEtape(e) === 'distance' ? { distance_m: e.distance_m } : { duree_s: e.duree_s }), zone: e.zone, ...(e.allure_s || Number.isNaN(e.allure_s) ? { allure_s: e.allure_s } : {}), ...(e.cadence || Number.isNaN(e.cadence) ? { cadence: e.cadence } : {}) } : null);
  return blocs.map((b) => (estBlocExercices(b) ? normaliserBloc(b) : b.type === 'REPETITIONS'
    ? { type: b.type, cible: b.cible, repetitions: b.repetitions, effort: propre(b.effort), recup: b.recup ? propre(b.recup) : null }
    : { type: b.type, cible: b.cible, etape: propre(b.etape) }));
}

// --- Rendu des blocs (F-41) ---

// Chaque zone est chiffrée selon le sport et le profil (F-176) ; allure précise en course (F-169), cadence à vélo.
function champsEtape(e, chemin, libelle, { sport: codeSport, reglages, cible }) {
  const mode = modeEtape(e);
  const chiffres = (z) => { const p = cibleZone(z, cible, codeSport, reglages); return p ? ` : ${echapperHtml(p)}` : ''; };
  return `<div class="etape"><div class="etape-tete"><span class="etape-libelle">${libelle}</span>
      <div class="bascule" role="group" aria-label="Durée ou distance">
        <button type="button" class="${mode === 'duree' ? 'actif' : ''}" data-mode="${chemin}" data-valeur="duree">Durée</button>
        <button type="button" class="${mode === 'distance' ? 'actif' : ''}" data-mode="${chemin}" data-valeur="distance">Distance</button>
      </div></div>
    <div class="etape-champs">
      ${mode === 'duree'
    ? `<label>Durée (m:ss)<input inputmode="numeric" data-champ="${chemin}.duree_s" value="${formaterDureeEtape(e.duree_s)}" placeholder="4:00"></label>`
    : `<label>Distance (m)<input inputmode="numeric" data-champ="${chemin}.distance_m" value="${e.distance_m ?? ''}" placeholder="400"></label>`}
      <label class="etape-allure">Zone<select data-champ="${chemin}.zone">
        <option value="">Aucune</option>${[1, 2, 3, 4, 5].map((z) => `<option value="${z}" ${e.zone === z ? 'selected' : ''}>Z${z}${chiffres(z)}</option>`).join('')}
      </select></label>
      ${codeSport === 'CAP' ? `<label class="etape-allure">Ou allure précise (min/km)<input data-champ="${chemin}.allure_s" value="${e.allure_s ? allureTexte(e.allure_s) : ''}" placeholder="4:30"></label>` : ''}
      ${codeSport === 'VELO' ? `<label class="etape-allure">Cadence (tr/min, facultatif)<input inputmode="numeric" data-champ="${chemin}.cadence" value="${e.cadence ? String(Number(e.cadence)) : ''}" placeholder="90"></label>` : ''}
    </div></div>`;
}

// Un exercice (F-160) : nom, séries, répétitions ou durée, charge et repos.
const modeExercice = (e) => e.mode ?? (e.duree_s ? 'duree' : 'repetitions');
const secondes = (s) => (Number.isFinite(s) ? (s ? formaterDureeEtape(s) : '0') : '');

function rendreExercice(e, i, j, nb) {
  const chemin = `blocs.${i}.exercices.${j}`;
  const mode = modeExercice(e);
  const nom = echapperHtml(e.nom || `Exercice ${j + 1}`);
  return `<div class="etape exercice"><div class="exercice-tete">
      <label class="exercice-nom"><span class="lecteur">Nom de l'exercice ${j + 1}</span><input data-champ="${chemin}.nom" list="exercices-courants" maxlength="${LONGUEUR_NOM}" autocomplete="off"
        value="${echapperHtml(e.nom)}" placeholder="Ex. Squat"></label>
      ${j ? `<button type="button" class="icone-bouton petit" data-monter="${i}.${j}" aria-label="Monter : ${nom}">${icone('monter', 18)}</button>` : ''}
      ${nb > 1 ? `<button type="button" class="icone-bouton petit" data-retirer-exercice="${i}.${j}" aria-label="Retirer : ${nom}">${icone('fermer', 18)}</button>` : ''}</div>
    <div class="bascule" role="group" aria-label="Répétitions ou durée">
      <button type="button" class="${mode === 'repetitions' ? 'actif' : ''}" data-mode-exercice="${chemin}" data-valeur="repetitions">Répétitions</button>
      <button type="button" class="${mode === 'duree' ? 'actif' : ''}" data-mode-exercice="${chemin}" data-valeur="duree">Durée</button></div>
    <div class="etape-champs exercice-champs">
      <label>Séries<input inputmode="numeric" data-champ="${chemin}.series" value="${e.series ?? ''}" placeholder="3"></label>
      ${mode === 'duree'
    ? `<label>Durée (s)<input data-champ="${chemin}.duree_s" value="${secondes(e.duree_s)}" placeholder="45 ou 1:30"></label>`
    : `<label>Répétitions<input inputmode="numeric" data-champ="${chemin}.repetitions" value="${e.repetitions ?? ''}" placeholder="10"></label>`}
      <label>Charge (kg)<input inputmode="decimal" data-champ="${chemin}.charge_kg" value="${chargeSaisie(e.charge_kg)}" placeholder="Aucune"></label>
      <label>Repos (s)<input data-champ="${chemin}.repos_s" value="${secondes(e.repos_s)}" placeholder="90 ou 1:30"></label>
    </div>
    <label class="case-cote"><input type="checkbox" data-champ="${chemin}.par_cote"${e.par_cote ? ' checked' : ''}> De chaque côté</label></div>`;
}

// Bloc d'exercices (F-160) : un nom facultatif, un nombre de tours (circuit) et ses exercices.
function rendreBlocExercices(b, i, nb) {
  return `<div class="carte bloc seulement-edition" data-bloc="${i}">
    <div class="bloc-tete"><strong>Bloc ${i + 1}</strong>
      ${nb > 1 ? `<button type="button" class="icone-bouton petit" data-retirer="${i}" aria-label="Retirer ce bloc">${icone('fermer', 18)}</button>` : ''}</div>
    <div class="etape-champs bloc-exercices-champs">
      <label>Nom (facultatif)<input data-champ="blocs.${i}.nom" maxlength="${LONGUEUR_NOM}" value="${echapperHtml(b.nom)}" placeholder="Ex. Haut du corps"></label>
      <label>Tours<input inputmode="numeric" data-champ="blocs.${i}.tours" value="${b.tours ?? ''}" placeholder="1"></label>
      ${b.tours > 1 ? `<label>Repos entre les tours (s)<input data-champ="blocs.${i}.repos_tours_s" value="${secondes(b.repos_tours_s)}" placeholder="120 ou 2:00"></label>` : ''}
    </div>
    ${b.exercices.map((e, j) => rendreExercice(e, i, j, b.exercices.length)).join('')}
    <div class="erreur-bloc" data-erreur="blocs.${i}" role="alert"></div>
    <button type="button" class="bouton" data-ajouter-exercice="${i}">${icone('plus', 18)} Exercice</button></div>`;
}

function rendreBloc(b, i, codeSport, reglages) {
  const contexte = { sport: codeSport, reglages, cible: b.cible };
  const titre = TYPES_BLOC.find((t) => t.code === b.type).libelle;
  const cible = `<label class="cible">Cible<select data-champ="blocs.${i}.cible">
    ${CIBLES.map((c) => `<option value="${c.code}" ${b.cible === c.code ? 'selected' : ''}>${echapperHtml(c.libelle)}</option>`).join('')}</select></label>`;
  let corps;
  if (b.type === 'REPETITIONS') {
    corps = `<label class="repetitions">Nombre de répétitions<input inputmode="numeric" data-champ="blocs.${i}.repetitions" value="${b.repetitions ?? ''}"></label>
      ${champsEtape(b.effort, `blocs.${i}.effort`, 'Effort', contexte)}
      ${b.recup ? champsEtape(b.recup, `blocs.${i}.recup`, 'Récupération', contexte) : ''}
      <button type="button" class="lien-action seulement-edition" data-recup="${i}">${b.recup ? 'Retirer la récupération' : '+ Ajouter une récupération'}</button>`;
  } else {
    corps = champsEtape(b.etape, `blocs.${i}.etape`, titre, contexte);
  }
  return `<div class="carte bloc" data-bloc="${i}">
    <div class="bloc-tete"><strong>${titre}</strong>
      <button type="button" class="icone-bouton petit seulement-edition" data-retirer="${i}" aria-label="Retirer ce bloc">${icone('fermer', 18)}</button></div>
    ${cible}${corps}<div class="erreur-bloc" data-erreur="blocs.${i}"></div></div>`;
}

export async function afficherProgrammer(conteneur, segments, params = {}) {
  const modeType = segments[0] === 'seance-type'; // séance de la bibliothèque Mes séances (F-81, F-88)
  const id = segments[1] && segments[1] !== 'nouvelle' ? decodeURIComponent(segments[1]) : null;
  // Mes séances ouvert depuis le Profil (D-24) : l'éditeur y revient ; valeur contrôlée (D-21).
  const ecranType = modeType && params.retour === 'seances' ? '#/seances' : '#/objectif';
  const athleteId = modeType ? null : idAthleteValide(params.athlete); // F-144
  const suffixeAthlete = athleteId ? `?athlete=${encodeURIComponent(athleteId)}` : '';
  const ecranCoach = `#/coach${suffixeAthlete}`;
  const activiteId = !modeType && !id && !athleteId && /^i?\d+$/.test(params.activite ?? '') ? params.activite : null; // D-77
  const retour = modeType ? ecranType : activiteId ? `#/activite/${activiteId}` : (athleteId ? ecranCoach : '#/agenda');
  const titreEcran = modeType ? (id ? 'Mes séances' : 'Nouvelle séance')
    : athleteId ? (id ? 'Séance de mon athlète' : 'Pour mon athlète') : (id ? 'Séance' : 'Programmer');
  conteneur.innerHTML = `<div class="entete entete-retour">${boutonIcone('retour', 'Retour', { href: retour })}
    <span class="titre-petit">${titreEcran}</span><span class="espace-bouton"></span></div>${squelette()}`;

  // État du formulaire : nouvelle séance, copie (F-45) ou séance existante (F-43).
  // La date de l'adresse est contrôlée avant d'être insérée dans la page (D-21).
  let etat = { date: dateParametre(params.date, jourISO()), sport: 'CAP', titre: '', duree_s: null, distance_m: null, description: '', blocs: [] };
  // Mes séances (F-88) : une séance n'a ni jour ni heure ; créée depuis une case d'un bloc, elle y est placée
  // (#/seance-type/nouvelle?bloc=N&jour=J&heure=hh:mm, paramètres vérifiés, D-21).
  const heureValide = (h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h ?? '');
  const placement = modeType && !id && /^\d+$/.test(params.bloc ?? '')
    ? { bloc: Number(params.bloc), jour: Math.min(7, Math.max(1, Number(params.jour) || 1)), heure: heureValide(params.heure) ? params.heure : null }
    : null;
  etat.heure = !modeType && heureValide(params.heure) ? params.heure : null;
  // F-165 : séance déjà faite, pour une nouvelle séance de mon calendrier. Un jour passé la propose d'office,
  // tant que l'utilisateur n'a pas choisi lui-même.
  const aujourdhui = jourISO();
  const peutEtreFaite = !modeType && !id && !athleteId;
  let modeChoisi = params.faite === '1' || Boolean(activiteId);
  let faite = peutEtreFaite && (modeChoisi || etat.date < aujourdhui);
  let activiteFaite = null; // séance faite en cours de modification (D-77)
  let prevueId = null; // séance prévue que l'on déclare faite
  const externalId = externalIdFaite(etat.date);
  let dejaTente = false;
  etat = { ...etat, rpe: null, duree_reelle_s: null, commentaire: '' };
  let utilisations = 0;
  let structuree = false;
  const mesSports = athleteId ? SPORTS_CHOIX : await lireMesSports(); // F-163
  const autresBlocs = { endurance: [], exercices: [] }; // blocs mis de côté quand on change de sport
  if (!mesSports.includes(etat.sport)) etat.sport = mesSports[0];
  let banque = []; // Mes séances : types libres déjà utilisés, proposés dans l'éditeur (D-25)
  // D-27 : séance ouverte depuis une case d'un bloc (#/seance-type/{id}?bloc=N&n=K, vérifié) : avant d'enregistrer,
  // choix entre cette case, tout le bloc ou partout.
  let caseBloc = null;
  try {
    const preparation = modeType ? await lirePreparation() : null;
    if (modeType) banque = (preparation.seances ?? []).filter((x) => !x.retiree);
    if (activiteId) {
      activiteFaite = (await rafraichirDetail(activiteId)).activite;
      etat = { ...etat, ...versEditeur(activiteFaite) };
      structuree = etat.blocs.length > 0;
    }
    const source = activiteId ? null : id ?? (modeType ? null : params.depuis);
    if (source) {
      const s = modeType ? await lireSeanceBibliotheque(source) : await lireSeance(source, athleteId);
      if (modeType) {
        utilisations = utilisationsSeance(preparation.blocs ?? [], source);
        banque = banque.filter((x) => x.id !== source);
        const b = /^\d+$/.test(params.bloc ?? '') ? preparation.blocs?.[Number(params.bloc)] : null;
        const n = /^\d+$/.test(params.n ?? '') ? Number(params.n) : null;
        if (b && n !== null && String(b.emplacements[n]?.seanceId) === String(source)) {
          caseBloc = {
            index: Number(params.bloc), nom: b.nom, n, emplacement: b.emplacements[n],
            dansLeBloc: b.emplacements.filter((x) => String(x.seanceId) === String(source)).length,
          };
        }
        delete s.jour;
        s.heure = null;
      }
      etat = { ...etat, ...s, date: id ? s.date : etat.date, blocs: s.blocs ?? [], description: s.description ?? '' };
      structuree = Boolean(s.blocs?.length);
      if (s.sport === 'REPOS') faite = false;
      if (faite && modeChoisi && s.sport !== 'REPOS' && /^\d+$/.test(source)) {
        prevueId = source;
        etat.date = s.date < aujourdhui ? s.date : aujourdhui;
        etat.heure = s.date <= aujourdhui ? s.heure : null;
      }
    }
  } catch (e) {
    conteneur.querySelector('.carte')?.remove();
    conteneur.insertAdjacentHTML('beforeend', messageErreurApi(e));
    return;
  }
  if (!conteneur.isConnected) return;

  const origine = { distance_m: etat.distance_m, duree_s: etat.duree_s }; // avant modification (D-77)
  const sportAffiche = (c) => c === 'REPOS' || c === etat.sport || mesSports.includes(c); // F-163
  // Une séance de renfo neuve commence par ses exercices (F-160).
  if (!id && !activiteId && etat.sport === 'RENFO' && !etat.blocs.length && !etat.description) { structuree = true; etat.blocs = [blocExercicesVide()]; }

  // D-27 : une séance déjà enregistrée s'ouvre en lecture ; le crayon (en-tête) ouvre la modification.
  conteneur.innerHTML = `
    <div class="entete entete-retour">${boutonIcone('retour', 'Retour', { href: retour })}
      <span class="titre-petit">${titreEcran}</span><span class="espace-bouton">${id ? boutonCrayon('Modifier la séance') : ''}</span></div>
    <div id="hors-ligne"></div>${messageEnAttente}<div id="info-faite"></div>
    <form id="formulaire" novalidate>
      <fieldset class="champs-formulaire">
      ${peutEtreFaite && !prevueId && !activiteId ? `<div class="bascule large" role="group" aria-label="Séance à faire ou déjà faite">
        <button type="button" data-faite="non">À faire</button><button type="button" data-faite="oui">Déjà faite</button></div>` : ''}
      <div id="etapes-lecture" class="seulement-lecture"></div>
      <div class="carte">
        <div class="champ"><span class="etiquette-champ">Sport</span>
          <div class="choix-sport" role="group" aria-label="Sport">
            ${SPORTS_PROGRAMMABLES.map((c) => `<button type="button" class="filtre filtre-sport sport-${c}${sportAffiche(c) ? '' : ' masque'}" data-sport="${c}">${iconeSport(c, 18)} ${echapperHtml(sport(c).libelle)}</button>`).join('')}
            ${SPORTS_PROGRAMMABLES.every(sportAffiche) ? '' : '<button type="button" class="filtre seulement-edition" id="autres-sports">Plus de sports</button>'}
          </div></div>
        ${modeType
    ? (utilisations > 1 && !caseBloc ? message('info', `Utilisée dans ${utilisations} blocs : la modification s'applique partout.`) : '')
    : `<div class="champ"><label for="date">Date</label><input type="date" id="date" value="${echapperHtml(etat.date)}" required></div>
        <div class="champ"><label for="heure">Heure (facultatif)</label><input type="time" id="heure" value="${echapperHtml(etat.heure ?? '')}"></div><div id="zone-dispo"></div>`}
        <div class="champ"><label for="titre">Titre</label><input id="titre" maxlength="80" value="${echapperHtml(etat.titre)}" placeholder="Ex. Fractionné 6 x 800 m"></div>
        ${modeType ? '<div class="champ" id="zone-type"></div>' : ''}
        <div id="zone-bibliotheque"></div>
      </div>
      <div id="zone-contenu"></div>
      <div id="zone-faite"></div>
      </fieldset>
      <div id="resultat" aria-live="polite"></div>
      <div class="pile">
        <button type="submit" class="bouton principal" id="enregistrer" data-enregistrer>${libelleEnregistrer()}</button>
        ${modeType && id && !etat.retiree ? '<button type="button" class="bouton danger action-edition" id="supprimer">Supprimer de Mes séances</button>' : ''}
        ${id && !modeType && !athleteId && etat.sport !== 'REPOS' && etat.date <= aujourdhui ? `<a class="bouton principal seulement-lecture" id="faite" href="#/seance/nouvelle?depuis=${encodeURIComponent(id)}&faite=1">Je l'ai faite</a>` : ''}
        ${id && !modeType ? `<button type="button" class="bouton action-edition" id="deplacer">Déplacer vers...</button>
          <div id="zone-deplacer" class="carte masque action-edition"><div class="champ"><label for="nouvelle-date">Nouvelle date</label>
            <input type="date" id="nouvelle-date" value="${echapperHtml(etat.date)}"></div>
            <button type="button" class="bouton principal" id="valider-deplacement">Déplacer</button></div>
          <a class="bouton action-edition" href="#/seance/nouvelle?depuis=${encodeURIComponent(id)}${athleteId ? `&athlete=${encodeURIComponent(athleteId)}` : ''}">Dupliquer</a>
          <button type="button" class="bouton danger action-edition" id="supprimer">Supprimer</button>` : ''}
        ${id ? '<button type="button" class="bouton principal seulement-lecture" id="enregistrer-etapes" hidden>Enregistrer ce plan structuré</button>' : ''}
        ${id ? boutonAnnuler() : ''}
      </div>
    </form>`;
  messageEnAttente = '';

  const $ = (sel) => conteneur.querySelector(sel);
  const form = $('#formulaire');
  let allures = await lireAlluresSeuil(); // étapes en distance du graphique (F-41)
  function libelleEnregistrer() {
    if (id || activiteId) return 'Enregistrer les modifications';
    if (modeType) return placement ? 'Enregistrer et placer dans le bloc' : 'Enregistrer dans Mes séances';
    return faite ? 'Enregistrer la séance faite' : 'Enregistrer';
  }

  // ENF-07 : sans réseau, les boutons d'écriture sont désactivés avec le message M-04.
  function majReseau() {
    if (!conteneur.contains(form)) { // écran quitté : on retire les écouteurs
      window.removeEventListener('online', majReseau);
      window.removeEventListener('offline', majReseau);
      return;
    }
    const enLigne = navigator.onLine;
    $('#hors-ligne').innerHTML = enLigne ? '' : message('info', MESSAGES['M-04']);
    // Le bouton Enregistrer est géré par le mode lecture et modification (brancherEdition, D-27).
    form.querySelectorAll('#deplacer, #enregistrer-etapes, #valider-deplacement, #supprimer').forEach((b) => { b.disabled = !enLigne; });
  }
  window.addEventListener('online', majReseau);
  window.addEventListener('offline', majReseau);

  // F-153 : créneaux libres du jour choisi (un appui remplit l'heure) et avertissement si la séance chevauche un
  // créneau occupé. Mon calendrier seulement : je ne connais pas les disponibilités d'un athlète que je coache.
  const disponibilites = modeType || athleteId ? null : await lireDisponibilites();
  function majDispo() {
    const zone = $('#zone-dispo');
    const date = $('#date')?.value;
    if (!zone || !disponibilites) return;
    if (faite || !date || etat.sport === 'REPOS' || !aDesDisponibilites(disponibilites)) { zone.innerHTML = ''; return; }
    const occupations = occupationsDuJour(disponibilites, date);
    const duree = structuree ? dureeOccupee_s({ sport: etat.sport, blocs: blocsPropres(etat.blocs) }, allures)
      : $('#duree') ? lireDureeSaisie($('#duree').value) || null : etat.duree_s;
    const genes = conflits($('#heure').value, duree, occupations);
    const texteGenes = `Chevauche ${genes.map((o) => o.titre + ' (' + o.debut + ' à ' + o.fin + ')').join(', ')}.`; // texte, pas du HTML : échappé par message()
    const libres = creneauxLibres(occupations);
    zone.innerHTML = `${genes.length ? message('erreur', texteGenes) : ''}
      <div class="champ"><span class="etiquette-champ">Ton emploi du temps ce jour-là</span>
        ${bandeJour(occupations, { sport: etat.sport, heure: $('#heure').value, duree_s: duree })}</div>
      <div class="champ seulement-edition"><span class="etiquette-champ" id="etiquette-libres">Créneaux libres ce jour-là</span>
        ${libres.length ? `<div class="choix-groupe" role="group" aria-labelledby="etiquette-libres">${libres.map((l) => `<button type="button" class="filtre" data-creneau="${echapperHtml(l.debut)}">${echapperHtml(l.debut)} à ${echapperHtml(l.fin)}</button>`).join('')}</div>`
    : '<p class="doux">Aucun créneau libre entre 6 h et 22 h.</p>'}</div>`;
    placerBande(zone); // F-155
  }

  // D-25 : type de la séance de la banque (liste fixe du sport, types libres déjà utilisés, ou texte libre).
  function rendreType() {
    const zone = $('#zone-type');
    if (!zone) return;
    if (etat.sport === 'REPOS') { zone.innerHTML = ''; return; }
    zone.innerHTML = `<span class="etiquette-champ" id="etiquette-type">Type de séance</span>
      <div class="choix-groupe" role="group" aria-labelledby="etiquette-type">
        ${typesProposes(etat.sport, banque).map((t) => `<button type="button" class="filtre" data-type-seance="${echapperHtml(t)}">${echapperHtml(t)}</button>`).join('')}
      </div>
      <input id="type-seance" maxlength="30" value="${echapperHtml(etat.type_seance ?? '')}" placeholder="Ou écris ton propre type" aria-labelledby="etiquette-type">`;
    majChoixType();
  }
  function majChoixType() {
    const choisi = libelleType($('#type-seance')?.value);
    form.querySelectorAll('[data-type-seance]').forEach((b) => {
      const actif = b.dataset.typeSeance === choisi;
      b.classList.toggle('actif', actif);
      b.setAttribute('aria-pressed', String(actif));
    });
  }

  // F-165 : ce qui change entre une séance à faire et une séance faite.
  function majMode() {
    if (!peutEtreFaite) return;
    conteneur.querySelector('.titre-petit').textContent = activiteId ? 'Modifier la séance' : faite ? 'Séance faite' : 'Programmer';
    form.querySelectorAll('[data-faite]').forEach((b) => {
      const actif = (b.dataset.faite === 'oui') === faite;
      b.classList.toggle('actif', actif);
      b.setAttribute('aria-pressed', String(actif));
    });
    const repos = form.querySelector('[data-sport="REPOS"]');
    if (repos) repos.hidden = faite;
    $('#enregistrer').textContent = libelleEnregistrer();
  }

  // Une séance d'endurance faite se note en durée et distance ; son contenu prévu devient le commentaire.
  function resumerBlocs() {
    if (!faite || !structuree || estSeanceExercices(etat)) return;
    const blocs = blocsPropres(etat.blocs);
    if (blocs.length && !Object.keys(validerSeance({ ...etat, titre: 'x', blocs })).length) {
      etat.duree_s = etat.duree_s || Math.round(volumeSeance_s({ sport: etat.sport, blocs }, allures) / 60) * 60 || null;
      etat.description = contenuVersTexte({ ...etat, blocs });
    }
    structuree = false;
  }

  function changerMode(versFaite) {
    if (faite === versFaite) return;
    lireChampsSimples();
    faite = versFaite;
    if (faite && etat.sport === 'REPOS') {
      etat.sport = mesSports[0];
      if (etat.titre === 'Repos') { etat.titre = ''; $('#titre').value = ''; }
    }
    resumerBlocs();
    rendreContenu();
  }

  function rendreFaite() {
    majMode();
    const zone = $('#zone-faite');
    if (!faite) { zone.innerHTML = ''; return; }
    const exercices = structuree && estSeanceExercices(etat);
    zone.innerHTML = `<div class="carte"><div class="etiquette-carte">Comment ça s'est passé</div>
      ${exercices ? `<div class="champ"><label for="duree-reelle">Durée réelle (h:mm, facultatif)</label>
        <input type="time" id="duree-reelle" data-duree step="60" value="${formaterDureeChamp(etat.duree_reelle_s)}">
        <div class="aide">Laisse 00:00 pour garder la durée estimée avec tes exercices.</div></div>` : ''}
      ${groupeChoix('rpe', 'Effort perçu (RPE, facultatif)', ECHELLE_RPE, etat.rpe, { court: true })}
      ${exercices ? `<div class="champ"><label for="commentaire">Commentaire (facultatif)</label>
        <textarea id="commentaire" rows="3" maxlength="2000">${echapperHtml(etat.commentaire)}</textarea></div>` : ''}</div>`;
    const aide = () => { zone.querySelector('#aide-rpe').textContent = libelleEchelle(ECHELLE_RPE, etat.rpe) ?? ''; };
    aide();
    brancherChoix(zone, (champ, valeur) => { etat.rpe = valeur; aide(); });
  }

  // Contenu selon le sport et le mode : repos (F-46), séance simple (F-40) ou structurée (F-41).
  function rendreContenu() {
    form.querySelectorAll('[data-sport]').forEach((b) => b.classList.toggle('actif', b.dataset.sport === etat.sport));
    rendreType();
    rendreFaite(); // F-165
    queueMicrotask(majDispo); // après le dessin des champs de durée (F-153)
    const zone = $('#zone-contenu');
    $('#zone-bibliotheque').innerHTML = etat.sport === 'REPOS' ? ''
      : '<div class="seulement-edition"><button type="button" class="lien-action" id="ouvrir-bibliotheque">Partir d\'une séance enregistrée</button><div id="bibliotheque"></div></div>';
    if (etat.sport === 'REPOS') {
      zone.innerHTML = `<div class="carte"><p class="doux">Une note "Repos" sera ajoutée à ton calendrier.</p>
        <div class="champ"><label for="description">Note (facultatif)</label><textarea id="description" rows="3">${echapperHtml(etat.description)}</textarea></div></div>`;
      return;
    }
    const bascule = faite && etat.sport !== 'RENFO' ? '' : `<div class="bascule large seulement-edition" role="group" aria-label="Type de séance">
      <button type="button" class="${structuree ? '' : 'actif'}" data-structure="non">Simple</button>
      <button type="button" class="${structuree ? 'actif' : ''}" data-structure="oui">${etat.sport === 'RENFO' ? 'Exercices' : 'Structurée'}</button></div>`;
    if (!structuree) {
      zone.innerHTML = `${bascule}<div class="carte">
        <div class="deux-colonnes">
          <div class="champ"><label for="duree">Durée (h:mm)</label><input type="time" id="duree" data-duree step="60" value="${formaterDureeChamp(etat.duree_s)}"></div>
          <div class="champ"><label for="distance">Distance (${etat.sport === 'NATATION' ? 'm' : 'km'})</label>
            <input id="distance" inputmode="decimal" value="${etat.distance_m ? (etat.sport === 'NATATION' ? etat.distance_m : String(etat.distance_m / 1000).replace('.', ',')) : ''}"></div>
        </div>
        <div class="champ"><label for="description">${faite ? 'Commentaire (facultatif)' : 'Description'}</label><textarea id="description" rows="5" placeholder="Contenu de la séance">${echapperHtml(etat.description)}</textarea>
          ${faite ? '' : '<div class="aide">Décris tes intervalles, par exemple "15 min échauffement, 5 x 3 min à 250 W, récup 2 min" : l\'appli crée les étapes.</div>'}</div>
      </div><div id="zone-etapes" aria-live="polite"></div>`;
      majEtapesLues();
      return;
    }
    if (estSeanceExercices(etat)) { // F-160, F-161 : en lecture, seule la liste des exercices reste affichée
      zone.innerHTML = `${bascule}
        ${etat.blocs.map((b, i) => rendreBlocExercices(b, i, etat.blocs.length)).join('')}
        <datalist id="exercices-courants">${EXERCICES_COURANTS.map((n) => `<option value="${echapperHtml(n)}"></option>`).join('')}</datalist>
        <button type="button" class="bouton seulement-edition bouton-ajout" data-ajouter="EXERCICES">${icone('plus', 18)} Bloc d'exercices</button>
        ${champConsignes()}
        <div class="carte"><div class="etiquette-carte">Ta séance</div><div id="apercu-exercices"></div><p class="doux" id="duree-estimee"></p></div>`;
      majApercu();
      return;
    }
    zone.innerHTML = `${bascule}
      <div class="seulement-edition">${etat.blocs.map((b, i) => rendreBloc(b, i, etat.sport, reglagesSports[etat.sport])).join('')}</div>
      <div class="ajout-blocs seulement-edition">${TYPES_BLOC.map((t) => `<button type="button" class="bouton" data-ajouter="${t.code}">${icone('plus', 18)} ${echapperHtml(t.libelle)}</button>`).join('')}</div>
      ${champConsignes()}
      <div class="carte seulement-edition"><div class="etiquette-carte">Aperçu envoyé à la montre</div>
        <div id="graphique"></div><ol class="etapes-lues" id="resume-etapes"></ol><div id="info-allure"></div>
        <pre class="apercu" id="apercu"></pre><p class="doux" id="duree-estimee"></p></div>`;
    majApercu();
  }

  // F-176 : séance ouverte en lecture, ses étapes et leurs cibles sont en haut de l'écran.
  function majEtapesLecture() {
    const blocs = structuree ? (estSeanceExercices(etat) ? null : blocsPropres(etat.blocs)) : etapesLues?.blocs;
    $('#etapes-lecture').innerHTML = !id || !blocs?.length ? '' : `<div class="carte"><h2>${echapperHtml($('#titre').value)}</h2>
      ${graphiqueSeance({ sport: etat.sport, blocs }, allures)}
      <ol class="etapes-lues">${listeEtapes({ sport: etat.sport, blocs }, reglagesSports)}</ol>${messageSeuil()}</div>`;
  }
  // F-169, F-176 : sans seuil dans le profil, les zones ne peuvent pas être chiffrées.
  function messageSeuil() {
    const manque = !athleteId && reglagesLus ? seuilManquant(etat.sport, reglagesSports[etat.sport]) : null;
    return manque ? message('info', `Ajoute ${manque} dans le Profil pour voir ${etat.sport === 'VELO' ? 'les watts' : 'les allures'} de chaque zone.`) : '';
  }

  // F-168 : étapes lues dans la description d'une séance simple, montrées pendant la saisie et enregistrées avec elle,
  // sauf si l'utilisateur garde le texte simple. Les seuils d'un athlète que je coache ne sont pas connus ici.
  let reglagesSports = {};
  let reglagesLus = false;
  let lecture = null; // logique/description-seance.js
  const dejaPassee = Boolean(id) && !modeType && etat.date < aujourdhui;
  let texteSimple = false;
  let etapesLues = null;
  function majEtapesLues() {
    const zone = $('#zone-etapes');
    etapesLues = !zone || !lecture || structuree || faite || dejaPassee ? null
      : lecture.blocsDepuisDescription(etat.description, { sport: etat.sport, titre: $('#titre').value, duree_s: etat.duree_s > 0 ? etat.duree_s : null, reglages: reglagesSports[etat.sport] });
    if ($('#enregistrer-etapes')) $('#enregistrer-etapes').hidden = !etapesLues;
    majEtapesLecture();
    if (!zone) return;
    if (!etapesLues) { zone.innerHTML = ''; return; }
    if (texteSimple) {
      zone.innerHTML = `<div class="carte seulement-edition"><p class="doux">La séance sera enregistrée en texte simple, sans étapes sur la montre.</p>
        <button type="button" class="lien-action" data-etapes="oui">Créer le plan structuré</button></div>`;
      return;
    }
    zone.innerHTML = `<div class="carte${id && !etapesLues.suppositions.length ? ' seulement-edition' : ''}"><div class="etiquette-carte">Plan structuré</div>
      ${id ? '<div class="seulement-edition">' : ''}${graphiqueSeance({ sport: etat.sport, blocs: etapesLues.blocs }, allures)}
      <ol class="etapes-lues">${listeEtapes({ sport: etat.sport, blocs: etapesLues.blocs }, reglagesSports)}</ol>${id ? '</div>' : ''}
      ${etapesLues.suppositions.length ? `<p class="doux">À vérifier :</p><ul class="etapes-suppositions">${etapesLues.suppositions.map((t) => `<li>${echapperHtml(t)}</li>`).join('')}</ul>` : ''}
      <p class="doux seulement-edition">Ces étapes seront enregistrées avec la séance. Ta description reste dans les consignes.</p>
      <div class="pile seulement-edition"><button type="button" class="bouton" data-etapes="modifier">Modifier les étapes</button>
        <button type="button" class="lien-action" data-etapes="non">Garder le texte simple</button></div></div>`;
  }
  chargerLectureDescription().then((m) => { if (form.isConnected) { lecture = m; majEtapesLues(); } });
  if (!athleteId) lireReglagesSports().then((r) => { if (form.isConnected) {
    reglagesSports = r; reglagesLus = true;
    allures = { ...Object.fromEntries(Object.values(r).filter((x) => x.allure_seuil_ms > 0).map((x) => [x.sport, x.allure_seuil_ms])), ...allures };
    if (structuree && !estSeanceExercices(etat) && !form.contains(document.activeElement)) rendreContenu(); // zones chiffrées dans les choix (F-176)
    else { majEtapesLues(); majApercu(); }
  } });

  // F-137 : consignes libres d'une séance structurée ; une séance d'exercices déjà faite a son commentaire à la place.
  const champConsignes = () => (faite ? '' : `<div class="carte"><div class="champ"><label for="description">Consignes (facultatif)</label>
    <textarea id="description" rows="4" maxlength="2000" placeholder="Ex. 250 W, cadence 90, tester la boisson">${echapperHtml(etat.description)}</textarea></div></div>`);

  // F-42 : texte de séance exactement tel qu'il sera envoyé.
  function majApercu() {
    majEtapesLecture();
    if ($('#apercu-exercices')) {
      const seance = { blocs: blocsPropres(etat.blocs).map((b) => ({ ...b, exercices: b.exercices.filter((e) => e.nom && e.series) })) };
      $('#apercu-exercices').innerHTML = listeExercices(seance);
      const duree = dureeTotaleBlocs(seance.blocs);
      $('#duree-estimee').textContent = duree ? `Durée estimée, repos compris : ${formaterDureeLongue(duree)}` : 'Ajoute un premier exercice.';
      return;
    }
    if (!$('#apercu')) return;
    const blocs = blocsPropres(etat.blocs);
    $('#apercu').textContent = blocs.length ? contenuVersTexte({ ...etat, blocs }) : 'Ajoute des blocs.';
    $('#graphique').innerHTML = graphiqueSeance({ sport: etat.sport, blocs }, allures); // F-41 : mis à jour en direct
    const complets = blocs.length && !Object.keys(validerSeance({ titre: 'x', date: etat.date, sport: etat.sport, blocs })).length;
    $('#resume-etapes').innerHTML = complets ? listeEtapes({ sport: etat.sport, blocs }, reglagesSports) : '';
    $('#info-allure').innerHTML = messageSeuil();
    const total = dureeTotaleBlocs(blocs);
    $('#duree-estimee').textContent = total ? `Durée estimée : ${formaterDureeLongue(total)}${distanceSansAllure([{ sport: etat.sport, blocs }]) ? ' (hors étapes en distance)' : ''}` : '';
  }

  // Met à jour l'état depuis un champ de bloc (data-champ = "blocs.0.effort.duree_s").
  function lireChampBloc(el) {
    const parties = el.dataset.champ.split('.');
    const cle = parties.pop();
    const cible = parties.reduce((o, p) => o[p], etat);
    const v = el.value.trim();
    if (Array.isArray(cible.exercices) || parties.includes('exercices')) { // F-160
      if (cle === 'nom') cible.nom = el.value;
      else if (cle === 'par_cote') cible.par_cote = el.checked;
      else if (cle === 'charge_kg') cible.charge_kg = lireCharge(v);
      else if (['duree_s', 'repos_s', 'repos_tours_s'].includes(cle)) cible[cle] = lireDureeExercice(v);
      else cible[cle] = v ? (/^\d+$/.test(v) ? Number(v) : NaN) : null;
      // Un circuit se fait en tours : une série par exercice, tant qu'aucun exercice n'est nommé.
      if (cle === 'tours' && cible.tours > 1 && !cible.exercices.some((e) => e.nom)) cible.exercices.forEach((e) => { e.series = 1; });
      return;
    }
    if (cle === 'duree_s') cible.duree_s = v ? lireDureeEtape(v) : null;
    else if (cle === 'distance_m') cible.distance_m = v && /^\d+$/.test(v) ? Number(v) : null;
    else if (cle === 'allure_s') cible.allure_s = lireAllure(v); // F-169
    else if (cle === 'cadence') cible.cadence = lireCadence(v); // F-176
    else if (cle === 'zone') cible.zone = v ? Number(v) : null;
    else if (cle === 'repetitions') cible.repetitions = /^\d+$/.test(v) ? Number(v) : null;
    else if (cle === 'cible') cible.cible = v;
  }

  // F-160 : exercices en renfo, blocs d'endurance ailleurs ; les blocs de l'autre famille sont gardés de côté.
  const modeleDepart = () => (etat.sport === 'RENFO' ? [blocExercicesVide()] : modeleParDefaut(etat.sport));
  function changerFamille(ancien) {
    if ((ancien === 'RENFO') === (etat.sport === 'RENFO') || etat.sport === 'REPOS') return;
    if (etat.sport !== 'RENFO' && !estSeanceExercices(etat)) return; // blocs d'endurance : valables partout
    const [quittee, voulue] = etat.sport === 'RENFO' ? ['endurance', 'exercices'] : ['exercices', 'endurance'];
    autresBlocs[quittee] = etat.blocs;
    etat.blocs = autresBlocs[voulue];
    if (etat.sport === 'RENFO' && !etat.description && !etat.duree_s) structuree = true;
    if (structuree && !etat.blocs.length) etat.blocs = modeleDepart();
  }

  // Lit les champs simples (titre, date, durée, distance, description) dans l'état.
  function lireChampsSimples() {
    etat.titre = $('#titre').value.trim();
    if ($('#type-seance')) etat.type_seance = libelleType($('#type-seance').value);
    if ($('#date')) etat.date = $('#date').value;
    etat.heure = $('#heure')?.value || null;
    if ($('#description')) etat.description = $('#description').value;
    if ($('#duree-reelle')) etat.duree_reelle_s = lireDureeSaisie($('#duree-reelle').value) || null;
    if ($('#commentaire')) etat.commentaire = $('#commentaire').value;
    if ($('#duree')) etat.duree_s = $('#duree').value.trim() ? (lireDureeSaisie($('#duree').value) ?? -1) || null : null;
    if ($('#distance')) {
      const metres = lireDistanceSaisie($('#distance').value, etat.sport);
      etat.distance_m = Number.isNaN(metres) ? -1 : metres;
    }
  }

  form.addEventListener('input', (ev) => {
    if (ev.target.id === 'type-seance') majChoixType();
    if (['commentaire', 'duree-reelle', 'description'].includes(ev.target.id)) lireChampsSimples(); // gardés quand l'écran se redessine
    if (['description', 'titre'].includes(ev.target.id) && structuree) majApercu();
    if (['description', 'titre', 'duree'].includes(ev.target.id) && !structuree) { lireChampsSimples(); majEtapesLues(); } // F-168
    if (ev.target.dataset.champ) { lireChampBloc(ev.target); majApercu(); }
  });
  form.addEventListener('change', (ev) => {
    if (ev.target.dataset.duree !== undefined && !ev.target.value) ev.target.value = DUREE_CHAMP_VIDE; // durée effacée (D-69)
    if (ev.target.dataset.champ) {
      lireChampBloc(ev.target);
      if (/^blocs\.\d+\.tours$/.test(ev.target.dataset.champ)) rendreContenu(); // le repos entre les tours apparaît avec 2 tours
      else majApercu();
    }
    // F-165 : un jour passé propose "Déjà faite", tant que l'utilisateur n'a pas choisi.
    if (ev.target.id === 'date' && peutEtreFaite && !modeChoisi && ev.target.value) changerMode(ev.target.value < aujourdhui);
    majDispo(); // date, heure ou durée changée (F-153)
  });
  form.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b || b.type === 'submit') return;
    const d = b.dataset;
    if (d.creneau) {
      $('#heure').value = d.creneau;
      majDispo();
    } else if (d.faite) {
      modeChoisi = true;
      changerMode(d.faite === 'oui');
    } else if (d.sport) {
      lireChampsSimples();
      const ancien = etat.sport;
      etat.sport = d.sport;
      if (etat.sport !== 'CAP') etat.blocs.forEach((bl) => [bl.etape, bl.effort, bl.recup].forEach((e) => { if (e) delete e.allure_s; })); // F-169
      if (etat.sport !== 'VELO') etat.blocs.forEach((bl) => [bl.etape, bl.effort, bl.recup].forEach((e) => { if (e) delete e.cadence; })); // F-176
      changerFamille(ancien);
      if (faite && etat.sport !== 'RENFO') structuree = false; // F-165
      // La cible par défaut suit le sport tant que les blocs n'ont pas été personnalisés.
      if (cibleParDefaut(ancien) !== cibleParDefaut(etat.sport)) etat.blocs.forEach((bl) => { if (bl.cible === cibleParDefaut(ancien)) bl.cible = cibleParDefaut(etat.sport); });
      if (etat.sport === 'REPOS' && !etat.titre) { etat.titre = 'Repos'; $('#titre').value = 'Repos'; }
      rendreContenu();
    } else if (d.etapes) { // F-168
      lireChampsSimples();
      texteSimple = d.etapes === 'non';
      if (d.etapes === 'modifier' && etapesLues) { etat.blocs = etapesLues.blocs; structuree = true; rendreContenu(); } else majEtapesLues();
    } else if (d.structure) {
      lireChampsSimples();
      structuree = d.structure === 'oui';
      if (structuree && !etat.blocs.length && etapesLues) etat.blocs = etapesLues.blocs; // F-168
      if (structuree && !etat.blocs.length) etat.blocs = modeleDepart();
      rendreContenu();
    } else if (d.ajouter) {
      etat.blocs.push(d.ajouter === 'EXERCICES' ? blocExercicesVide() : nouveauBloc(d.ajouter, etat.sport));
      rendreContenu();
    } else if (b.id === 'autres-sports') {
      form.querySelectorAll('[data-sport]').forEach((x) => x.classList.remove('masque'));
      b.remove();
    } else if (d.ajouterExercice) {
      const { exercices } = etat.blocs[Number(d.ajouterExercice)];
      const { series, repetitions, repos_s } = exercices.at(-1) ?? exerciceVide();
      exercices.push({ ...exerciceVide(), series, repetitions: repetitions ?? 10, repos_s }); // mêmes séries et repos que le précédent
      rendreContenu();
      form.querySelector(`[data-champ="blocs.${Number(d.ajouterExercice)}.exercices.${exercices.length - 1}.nom"]`)?.focus();
    } else if (d.retirerExercice || d.monter) {
      const [i, j] = (d.retirerExercice ?? d.monter).split('.').map(Number);
      const { exercices } = etat.blocs[i];
      const [exercice] = exercices.splice(j, 1);
      if (d.monter) exercices.splice(j - 1, 0, exercice);
      rendreContenu();
    } else if (d.modeExercice) {
      const e = d.modeExercice.split('.').reduce((o, p) => o[p], etat);
      e.mode = d.valeur;
      if (d.valeur === 'duree') e.repetitions = null; else e.duree_s = null;
      rendreContenu();
    } else if (d.retirer !== undefined) {
      etat.blocs.splice(Number(d.retirer), 1);
      rendreContenu();
    } else if (d.recup !== undefined) {
      const bloc = etat.blocs[Number(d.recup)];
      bloc.recup = bloc.recup ? null : etapeVide(1);
      rendreContenu();
    } else if (d.mode) {
      const e = d.mode.split('.').reduce((o, p) => o[p], etat);
      e.mode = d.valeur;
      if (d.valeur === 'duree') e.distance_m = null; else e.duree_s = null;
      rendreContenu();
    } else if (d.typeSeance) {
      const champ = $('#type-seance');
      champ.value = libelleType(champ.value) === d.typeSeance ? '' : d.typeSeance; // un 2e appui retire le type
      etat.type_seance = libelleType(champ.value);
      majChoixType();
    } else if (b.id === 'ouvrir-bibliotheque') {
      await ouvrirBibliotheque();
    } else if (d.modele) {
      utiliserModele(d.modele);
    }
  });

  // F-47 : modèles de la bibliothèque Intervals.icu.
  let modeles = [];
  async function ouvrirBibliotheque() {
    const zone = $('#bibliotheque');
    zone.innerHTML = '<div class="squelette"></div>';
    try {
      modeles = await listerModeles();
      const liste = modeles.filter((m) => m.sport === etat.sport);
      const autres = modeles.filter((m) => m.sport !== etat.sport);
      zone.innerHTML = modeles.length
        ? `<div class="liste-modeles">${[...liste, ...autres].map((m) => `<button type="button" class="modele" data-modele="${echapperHtml(m.id)}">
            <span class="sport-${sport(m.sport).code} modele-icone">${iconeSport(m.sport, 18)}</span><span>${echapperHtml(m.titre)}</span></button>`).join('')}</div>`
        : '<p class="doux">Aucune séance enregistrée pour l\'instant.</p>';
    } catch (e) {
      zone.innerHTML = messageErreurApi(e);
    }
  }

  function utiliserModele(idModele) {
    const m = modeles.find((x) => x.id === idModele);
    if (!m) return;
    etat = { ...etat, sport: SPORTS_PROGRAMMABLES.includes(m.sport) ? m.sport : 'AUTRE', titre: m.titre, duree_s: m.duree_s, distance_m: m.distance_m,
      description: m.description ?? '', blocs: m.blocs ?? [] };
    structuree = Boolean(m.blocs?.length);
    $('#titre').value = etat.titre;
    resumerBlocs();
    rendreContenu();
  }

  // Affiche les erreurs de validation près des champs.
  function afficherErreurs(erreurs) {
    form.querySelectorAll('.erreur-champ').forEach((e) => e.remove());
    form.querySelectorAll('.invalide').forEach((e) => e.classList.remove('invalide'));
    form.querySelectorAll('[data-erreur]').forEach((e) => { e.textContent = ''; });
    for (const [champ, texte] of Object.entries(erreurs)) {
      const zoneBloc = form.querySelector(`[data-erreur="${champ}"]`);
      if (zoneBloc) { zoneBloc.textContent = texte; continue; }
      const input = form.querySelector(`#${champ}`);
      if (input) {
        input.classList.add('invalide');
        input.insertAdjacentHTML('afterend', `<div class="erreur-champ" role="alert">${echapperHtml(texte)}</div>`);
      }
    }
  }

  // Envoi (F-40, F-43) ; en cas d'échec, le formulaire reste rempli (ENF-07 : rien n'est perdu en silence).
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    lireChampsSimples();
    majEtapesLues(); // F-168 : d'après le texte exactement enregistré
    const lues = etapesLues && !texteSimple ? etapesLues.blocs : [];
    const seance = { ...etat, blocs: structuree && etat.sport !== 'REPOS' ? blocsPropres(etat.blocs) : lues };
    if (faite && !seance.titre) seance.titre = sport(seance.sport).libelle;
    const erreurs = { ...validerSeance(seance), ...(faite ? validerSeanceFaite(seance, jourISO()) : {}) };
    if (modeType) delete erreurs.date; // une séance type a un jour, pas de date
    if (etat.duree_s === -1) erreurs.duree = 'Durée attendue en h:mm, par exemple 1:15.';
    if (etat.distance_m === -1) erreurs.distance = 'Distance invalide.';
    if (estSeanceExercices(seance)) seance.duree_s = null;
    if (structuree && etat.sport !== 'REPOS' && !seance.blocs.length) erreurs.titre = erreurs.titre ?? 'Ajoute au moins un bloc.';
    afficherErreurs(erreurs);
    if (Object.keys(erreurs).length) { $('#resultat').innerHTML = message('erreur', 'Corrige les champs signalés.'); return; }
    // D-27 : séance ouverte depuis une case d'un bloc : on demande d'abord où appliquer la modification.
    if (caseBloc) { demanderPortee(seance); return; }
    await enregistrer(seance, 'partout');
  });

  // Choix de la portée d'une modification faite depuis une case d'un bloc (D-27).
  function demanderPortee(seance) {
    const quand = JOURS[caseBloc.emplacement.jour - 1] + (caseBloc.emplacement.heure ? ' ' + caseBloc.emplacement.heure : ''); // échappé plus bas
    $('#resultat').innerHTML = `<div class="carte choix-portee" role="group" aria-labelledby="titre-portee">
      <h2 id="titre-portee">Appliquer la modification à...</h2>
      <button type="button" class="bouton principal" data-portee="case">Juste cette case (${echapperHtml(quand)})</button>
      ${caseBloc.dansLeBloc > 1 ? `<button type="button" class="bouton" data-portee="bloc">Tout le bloc ${echapperHtml(caseBloc.nom)}</button>` : ''}
      <button type="button" class="bouton" data-portee="partout">Toute la préparation (Mes séances et tous les blocs)</button>
      <button type="button" class="bouton" data-portee="annuler">Annuler</button>
      <p class="doux">Pour une case ou un bloc, une variante est ajoutée à Mes séances ; la séance d'origine ne change pas.</p></div>`;
    $('#resultat').querySelectorAll('[data-portee]').forEach((b) => b.addEventListener('click', () => {
      const portee = b.dataset.portee;
      $('#resultat').innerHTML = '';
      if (portee !== 'annuler') enregistrer(seance, portee);
    }));
    $('#resultat').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // Envoi (F-40, F-43, F-88) ; en cas d'échec, le formulaire reste rempli (ENF-07 : rien n'est perdu en silence).
  // Après l'enregistrement, l'écran se réaffiche en lecture avec le crayon (D-27), sauf une séance créée depuis une
  // case de bloc, qui ramène à la grille du bloc.
  async function enregistrer(seance, portee) {
    const bouton = $('#enregistrer');
    bouton.disabled = true;
    bouton.textContent = 'Enregistrement...'; // ENF-10
    if (faite) { await enregistrerFaite(seance); return; }
    const suffixe = params.retour === 'seances' ? '?retour=seances' : '';
    try {
      if (modeType) {
        if (portee === 'case' || portee === 'bloc') {
          const variante = await enregistrerVariante({ ...seance, id }, {
            idOrigine: id, indexBloc: caseBloc.index, nomBloc: caseBloc.nom, n: portee === 'case' ? caseBloc.n : null,
          });
          const ou = portee === 'case' ? 'dans cette case' : 'dans tout le bloc';
          messageEnAttente = message('succes', 'Variante "' + variante.titre + '" enregistrée dans Mes séances et placée ' + ou + '.'); // message() échappe
          terminerVers(`#/seance-type/${encodeURIComponent(variante.id)}?bloc=${caseBloc.index}&n=${caseBloc.n}`, conteneur);
          return;
        }
        const enregistree = await enregistrerSeanceBibliotheque({ ...seance, id });
        if (placement) {
          await modifierPreparation((p) => ({
            reglages: p.reglages,
            blocs: p.blocs?.[placement.bloc]
              ? ajouterEmplacement(p.blocs, placement.bloc, { seanceId: enregistree.id, jour: placement.jour, heure: placement.heure })
              : p.blocs ?? [],
          }));
          terminerVers(`#/objectif?bloc=${placement.bloc}&voir=semaine`, conteneur);
          return;
        }
        messageEnAttente = messageRecalcul(seance, enregistree) || message('succes', 'Séance enregistrée dans Mes séances.');
        if (id) afficherProgrammer(conteneur, segments, params);
        else terminerVers(`#/seance-type/${encodeURIComponent(enregistree.id)}${suffixe}`, conteneur);
        return;
      }
      const enregistree = id ? await modifierSeance(id, seance, athleteId) : await creerSeance(seance, athleteId);
      messageEnAttente = messageRecalcul(seance, enregistree) || message('succes', athleteId
        ? 'Séance enregistrée dans son calendrier. Elle partira sur sa montre.'
        : estSeanceExercices(seance) || seance.sport === 'REPOS' ? 'Séance enregistrée dans ton calendrier.' : 'Séance enregistrée. Elle partira sur ta montre.');
      if (id) afficherProgrammer(conteneur, segments, params);
      else terminerVers(`#/seance/${encodeURIComponent(enregistree.id)}${suffixeAthlete}`, conteneur);
    } catch (e) {
      $('#resultat').innerHTML = messageErreurApi(e);
      bouton.disabled = !navigator.onLine;
      bouton.textContent = libelleEnregistrer();
    }
  }

  // F-43, D-77 : distance ou durée recalculée avec les étapes de la description : le dire au lieu d'annoncer un succès.
  function messageRecalcul(voulue, enregistree) {
    const champs = totauxRecalcules(voulue, enregistree, origine);
    if (!champs.length) return '';
    const reste = champs.map((c) => (c === 'distance'
      ? `la distance reste à ${formaterDistance(enregistree.distance_m, voulue.sport) || '0'}`
      : `la durée reste à ${formaterDureeLongue(enregistree.duree_s ?? 0)}`)).join(' et ');
    return message('info', `Séance enregistrée, mais ${reste}. Si la description contient des étapes (lignes qui commencent par "-"), change-les : le total est calculé avec elles.`);
  }

  // F-165 : la séance faite devient une activité, puis son détail s'ouvre.
  async function enregistrerFaite(seance) {
    try {
      if (activiteFaite) { // D-77
        const perdus = await modifierSeanceFaite(activiteFaite, seance);
        if (!perdus.length) { terminerVers(`#/activite/${encodeURIComponent(activiteId)}?modifiee=1`, conteneur); return; }
        activiteFaite = (await rafraichirDetail(activiteId)).activite; // le prochain envoi part de ce qui est enregistré
        if (!form.isConnected) return;
        $('#resultat').innerHTML = message('erreur', `Ces changements n'ont pas été gardés : ${perdus.join(', ')}. Le reste est enregistré.`);
        $('#enregistrer').disabled = !navigator.onLine;
        $('#enregistrer').textContent = libelleEnregistrer();
        return;
      }
      const r = await creerSeanceFaite(seance, { externalId, prevueId, dejaTente });
      terminerVers(`#/activite/${encodeURIComponent(r.id)}?ajoutee=${r.complete ? '1' : 'partiel'}`, conteneur);
    } catch (e) {
      dejaTente = true;
      if (!form.isConnected) return;
      $('#resultat').innerHTML = messageErreurApi(e);
      $('#enregistrer').disabled = !navigator.onLine;
      $('#enregistrer').textContent = libelleEnregistrer();
    }
  }

  // Séance prévue déjà rattachée à une activité (saisie ou venue de la montre) : le bouton ouvre cette activité.
  if ($('#faite')) {
    const limite = ajouterJours(etat.date, 14);
    activiteDeLaSeance(id, etat.date, limite < aujourdhui ? limite : aujourdhui).then((a) => {
      if (!a || !$('#faite')) return;
      if (!a.seance_prevue_id) { // D-82 : rapprochée par le jour et le sport ; « Je l'ai faite » reste possible si ce n'est pas elle
        $('#info-faite').innerHTML = `${message('info', "Une activité du même sport a été faite ce jour-là : elle remplace cette séance dans l'agenda.")}
          <div class="pile"><a class="bouton" href="#/activite/${encodeURIComponent(a.id)}">Voir l'activité</a></div>`;
        return;
      }
      $('#faite').href = `#/activite/${encodeURIComponent(a.id)}`;
      $('#faite').textContent = 'Séance faite : voir le détail';
      // D-77 : ici on ne change que le prévu ; ce qui a été fait se corrige sur la séance faite.
      $('#info-faite').innerHTML = `${message('info', 'Cette séance est déjà faite. Ici, tu changes seulement ce qui était prévu.')}
        ${a.modifiable ? `<div class="pile"><a class="bouton principal" href="#/seance/nouvelle?activite=${encodeURIComponent(a.id)}">Modifier ce que j'ai fait</a></div>` : ''}`;
    }).catch(() => {});
  }

  $('#enregistrer-etapes')?.addEventListener('click', () => {
    $('#resultat').innerHTML = message('info', 'Enregistrement...'); // ENF-10
    form.requestSubmit();
  }); // F-168 : séance déjà enregistrée en texte

  if (id && modeType) {
    // F-88, D-27 : supprimer une séance de Mes séances ; si des blocs l'utilisent, elle y reste (et dans le plan).
    $('#supprimer')?.addEventListener('click', async () => {
      const blocs = utilisations ? ` Elle restera dans ${utilisations > 1 ? `les ${utilisations} blocs` : 'le bloc'} qui l'utilise${utilisations > 1 ? 'nt' : ''} et dans ton plan.` : '';
      if (!confirm(`Supprimer cette séance de Mes séances ?${blocs}`)) return;
      try {
        await supprimerSeanceBibliotheque(id);
        terminerVers(ecranType, conteneur);
      } catch (e) {
        $('#resultat').innerHTML = messageErreurApi(e);
      }
    });
  } else if (id) {
    // F-44 : déplacer vers une autre date.
    $('#deplacer').addEventListener('click', () => $('#zone-deplacer').classList.toggle('masque'));
    $('#valider-deplacement').addEventListener('click', async () => {
      const date = $('#nouvelle-date').value;
      if (!date) return;
      try {
        await deplacerSeance(id, date, etat.heure, athleteId); // F-44 : même heure
        terminerVers(athleteId ? ecranCoach : `#/agenda?vue=semaine&date=${date}`, conteneur);
      } catch (e) {
        $('#resultat').innerHTML = messageErreurApi(e);
      }
    });
    // F-43 : suppression après confirmation M-05.
    $('#supprimer').addEventListener('click', async () => {
      if (!confirm(athleteId ? 'Supprimer cette séance de son calendrier ?' : MESSAGES['M-05'])) return;
      try {
        await supprimerSeance(id, athleteId);
        terminerVers(athleteId ? ecranCoach : `#/agenda?vue=semaine&date=${encodeURIComponent(etat.date)}`, conteneur);
      } catch (e) {
        $('#resultat').innerHTML = messageErreurApi(e);
      }
    });
  }

  resumerBlocs();
  rendreContenu();
  majReseau();
  // D-27 : lecture pour une séance enregistrée ; Annuler recharge la séance telle qu'elle est enregistrée.
  brancherEdition(form, {
    lecture: Boolean(id), nouveau: !id, crayon: conteneur.querySelector('.entete [data-crayon]'),
    surAnnuler: () => afficherProgrammer(conteneur, segments, params),
  });
}
