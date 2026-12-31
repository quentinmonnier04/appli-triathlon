// Écran E-18 "Importer un plan" (F-134) : la consigne à donner à Claude, la zone où coller sa réponse, l'aperçu du plan,
// sa répartition dans les semaines réelles selon Mes disponibilités (F-135, F-136), puis l'enregistrement dans Mes séances et dans les blocs. Rien n'est envoyé à Claude par l'appli (ENF-12) : c'est
// l'utilisateur qui copie et colle. Écriture en ligne seulement (ENF-07).

import { lireObjectif, enregistrerObjectif } from '../api/objectif.js';
import { lirePreparation, importerPreparation } from '../api/preparation.js';
import { lireAlluresSeuil, lireReglagesSports } from '../api/profil.js';
import { lirePlanClaude, apercuImport, consigneClaude, TEXTE_MAX } from '../logique/import-plan.js';
import { REGLAGES_PAR_DEFAUT, dureeOccupee_s, alluresCompletes, estSansCourse, reglagesPourObjectif } from '../logique/plan.js';
import { placerSurCreneauxLibres } from '../logique/repartition.js';
import { aDesDisponibilites } from '../logique/disponibilites.js';
import { formaterTemps } from '../logique/progression.js';
import { jourISO } from '../logique/dates.js';
import { sport } from '../logique/sports.js';
import { echapperHtml, formaterDate } from '../logique/format.js';
import { message, messageErreurApi, squelette, boutonIcone, groupeChoix, brancherChoix, pastilleSport, surveillerReseau, graphiqueSeance, ligneCible, chargerLectureDescription } from './composants.js';
import { monterRepartition, disponibilitesAJour } from './repartition.js';

const jjmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

// Texte en cours de saisie, gardé si l'on quitte l'écran pour aller sur Claude (perdu à la fermeture de l'appli).
let brouillon = '';

// Un bloc : sa durée, ses temps, et les séances de sa semaine.
function apercuBloc(bloc, resume, plan, allures, reglagesSports) {
  const temps = (s) => formaterTemps(s / 60);
  const montee = resume.premiere_s === resume.derniere_s ? temps(resume.premiere_s) : `${temps(resume.premiere_s)} à ${temps(resume.derniere_s)}`;
  const lignes = [...bloc.emplacements].sort((a, b) => a.jour - b.jour || ((a.heure ?? '') < (b.heure ?? '') ? -1 : 1)).map((e) => {
    const s = plan.seances[Number(e.seanceId)];
    return `<li>${pastilleSport(s.sport)}<span>${JOURS[e.jour - 1]}${e.heure ? ` ${echapperHtml(e.heure)}` : ''}</span>
      <span class="seance-type-titre">${echapperHtml(s.titre)}</span><span class="doux">${dureeOccupee_s(s, allures) > 0 ? echapperHtml(temps(dureeOccupee_s(s, allures))) : ''}</span>
      ${graphiqueSeance(s, allures, { compact: true })}${ligneCible(s, reglagesSports)}</li>`;
  }).join('');
  return `<details class="semaine-plan"><summary><span class="semaine-corps"><span class="semaine-texte">
      <span><strong>${echapperHtml(bloc.nom)}</strong></span><span>${echapperHtml(montee)}</span></span>
      <span class="doux">${pluriel(resume.travail, 'semaine')}${resume.coupures ? ` + ${resume.coupures} de coupure` : ''}${resume.debut ? ` · ${jjmm(resume.debut)} au ${jjmm(resume.fin)}` : ''}</span></span></summary>
    <ul class="seances-semaine">${lignes}</ul></details>`;
}

// Aperçu en trois cartes : le plan et les choix, la répartition des semaines (F-136, remplie par ui/repartition.js), l'import.
function sectionApercu({ plan, objectif, blocsActuels, apercu, allures, reglagesSports, changeObjectif, choix }) {
  const { vue, debut, passees, libres } = apercu;
  const nb = vue.semaines.length;
  const infos = [];
  if (passees) infos.push(`Ce plan commence le ${jjmm(debut)}. ${passees > 1 ? `Ses ${passees} premières semaines sont passées ou en cours : elles ne seront pas envoyées` : 'Sa première semaine est passée ou en cours : elle ne sera pas envoyée'} dans le calendrier. Les autres gardent leurs dates.`);
  if (libres) infos.push(`Le plan commencera le ${jjmm(debut)}, dans ${pluriel(libres, 'semaine')}.`);
  if (!plan.objectif && !objectif) infos.push("Le plan ne donne pas de date de fin : après l'import, définis ton objectif pour placer les semaines dans le calendrier et éviter tes créneaux occupés.");
  const sports = [...new Set(plan.seances.map((s) => s.sport))].map((c) => sport(c).libelle).join(', ');
  return `<div class="carte" id="apercu-import"><h2>Ton plan</h2>
    <p>${pluriel(nb, 'semaine')}${nb > plan.blocs.reduce((t, b) => t + b.semaines, 0) ? ' (affûtage compris)' : ''}, ${pluriel(plan.blocs.length, 'bloc')}, ${pluriel(plan.seances.length, 'séance')} différente${plan.seances.length > 1 ? 's' : ''} : ${echapperHtml(sports)}.</p>
    ${plan.objectif ? `<p class="doux">${estSansCourse(plan.objectif) ? 'Programme' : 'Objectif'} : ${echapperHtml(plan.objectif.nom)}, ${estSansCourse(plan.objectif) ? "jusqu'au" : 'le'} ${echapperHtml(formaterDate(plan.objectif.date))}.</p>` : ''}
    ${infos.map((t) => message('info', t)).join('')}
    ${changeObjectif ? groupeChoix('objectif-import', 'Objectif', [
    { valeur: 'PLAN', libelle: `Prendre celui du plan (${jjmm(plan.objectif.date)})` }, // texte, pas du HTML : groupeChoix échappe
    { valeur: 'GARDER', libelle: `Garder ${objectif.nom} (${jjmm(objectif.date)})` }, // texte, pas du HTML : groupeChoix échappe
  ], choix.prendreObjectif ? 'PLAN' : 'GARDER') : ''}
    ${blocsActuels ? groupeChoix('mode-import', `Tu as déjà ${pluriel(blocsActuels, 'bloc')}`, [
    { valeur: 'REMPLACER', libelle: 'Les remplacer' }, { valeur: 'AJOUTER', libelle: 'Ajouter à la suite' },
  ], choix.ajouter ? 'AJOUTER' : 'REMPLACER') : ''}
    <h3 class="sous-titre">Contenu des blocs</h3>
    <div class="liste-semaines">${plan.blocs.map((b, i) => apercuBloc(b, vue.blocs[i], plan, allures, reglagesSports)).join('')}</div></div>
    ${debut ? '<div class="carte"><h2>Répartition des semaines</h2><div id="repartition-import"></div></div>' : ''}
    <div class="carte"><div id="resultat-enregistrement" aria-live="polite"></div>
    <div class="pile"><button type="button" class="bouton principal ecriture" id="enregistrer-plan">Importer ce plan</button></div></div>`;
}

export async function afficherImportPlan(conteneur, segments = [], params = {}) {
  conteneur.innerHTML = `<div class="entete entete-retour">${boutonIcone('retour', 'Retour', { href: '#/objectif' })}
    <span class="titre-petit">Importer un plan</span><span class="espace-bouton"></span></div>
    <div id="ecran-import">${squelette()}</div>`;
  const zone = conteneur.querySelector('#ecran-import');
  const aujourdhui = jourISO();
  let objectif;
  let preparation;
  let allures;
  let disponibilites;
  let reglagesSports;
  let lecture;
  try {
    [objectif, preparation, allures, disponibilites, reglagesSports, lecture] = await Promise.all([lireObjectif(), lirePreparation(), lireAlluresSeuil(), disponibilitesAJour(), lireReglagesSports(), chargerLectureDescription()]);
  } catch (e) {
    if (!zone.isConnected) return;
    zone.innerHTML = `${messageErreurApi(e)}<div class="pile"><button type="button" class="bouton" id="reessayer">Réessayer</button></div>`;
    zone.querySelector('#reessayer').addEventListener('click', () => afficherImportPlan(conteneur, segments, params));
    return;
  }
  if (!zone.isConnected) return;

  zone.innerHTML = `<div id="hors-ligne-import"></div>
    <div class="carte"><h2>1. Donne la consigne à Claude</h2>
      <p class="doux">Copie-la, puis colle-la dans ta conversation avec Claude, celle où tu as fait ton plan ou une nouvelle. Claude te répondra au format de l'appli.${aDesDisponibilites(disponibilites) ? ' Elle contient tes heures occupées, sans le nom de tes cours ni de ton travail.' : ''}</p>
      <div class="pile"><button type="button" class="bouton principal" id="copier-consigne">Copier la consigne</button></div>
      <div id="resultat-copie" aria-live="polite"></div>
      <details class="aide-dispo"><summary>Voir la consigne</summary><div class="champ"><textarea id="consigne" rows="10" readonly aria-label="Consigne pour Claude"></textarea></div></details></div>
    <div class="carte"><h2>2. Colle sa réponse ici</h2>
      <div class="champ"><textarea id="texte-plan" rows="6" maxlength="${TEXTE_MAX}" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Réponse de Claude" placeholder="Toute la réponse de Claude"></textarea></div>
      <div id="resultat-lecture" aria-live="polite"></div>
      <div class="pile"><button type="button" class="bouton principal" id="lire-plan">Voir le plan</button>
        <label class="bouton" for="fichier-plan">Choisir un fichier (.json, .txt ou .md)</label>
        <input type="file" id="fichier-plan" class="lecteur" accept=".json,.txt,.md,application/json,text/plain"></div></div>
    <div id="zone-apercu"></div>`;
  const $ = (sel) => zone.querySelector(sel);
  $('#consigne').value = consigneClaude({ aujourdhui, objectif, disponibilites });
  $('#texte-plan').value = brouillon;
  $('#texte-plan').addEventListener('input', (ev) => { brouillon = ev.target.value; $('#zone-apercu').innerHTML = ''; });

  $('#copier-consigne').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('#consigne').value);
      $('#resultat-copie').innerHTML = message('succes', 'Consigne copiée. Colle-la dans Claude, puis reviens ici avec sa réponse.');
    } catch { // copie refusée par le navigateur : le texte est montré et sélectionné
      $('#consigne').closest('details').open = true;
      $('#consigne').select();
      $('#resultat-copie').innerHTML = message('info', "La copie n'a pas marché. Le texte est sélectionné : copie-le à la main.");
    }
  });

  $('#fichier-plan').addEventListener('change', async (ev) => {
    const fichier = ev.target.files?.[0];
    if (!fichier) return;
    if (fichier.size > TEXTE_MAX * 2) { $('#resultat-lecture').innerHTML = message('erreur', 'Fichier trop lourd pour un plan.'); ev.target.value = ''; return; }
    try {
      brouillon = await fichier.text();
      $('#texte-plan').value = brouillon;
      lire();
    } catch { $('#resultat-lecture').innerHTML = message('erreur', 'Fichier illisible.'); }
    ev.target.value = '';
  });
  $('#lire-plan').addEventListener('click', lire);

  function lire() {
    $('#zone-apercu').innerHTML = '';
    const { plan, erreurs, lues } = lirePlanClaude($('#texte-plan').value, aujourdhui,
      lecture && ((texte, s) => lecture.blocsDepuisDescription(texte, { ...s, reglages: reglagesSports[s.sport] })));
    if (!plan) {
      const suite = erreurs.length > 6 ? [...erreurs.slice(0, 6), `et ${erreurs.length - 6} autres points.`] : erreurs;
      $('#resultat-lecture').innerHTML = `${suite.map((t) => message('erreur', t)).join('')}
        ${$('#texte-plan').value.trim() ? '<div class="pile"><button type="button" class="bouton" id="copier-erreurs">Copier ces erreurs pour Claude</button></div>' : ''}`;
      $('#copier-erreurs')?.addEventListener('click', async (ev) => {
        try {
          await navigator.clipboard.writeText(`Mon appli refuse ce plan. Corrige ces points et redonne tout le JSON :\n- ${erreurs.join('\n- ')}`);
          ev.target.textContent = 'Erreurs copiées';
        } catch { ev.target.textContent = 'Copie impossible'; }
      });
      return;
    }
    // F-168 : séances dont les étapes viennent de la description.
    $('#resultat-lecture').innerHTML = lues.length ? message('info', `Étapes créées d'après la description pour ${pluriel(lues.length, 'séance')} : ${lues.slice(0, 5).join(', ')}${lues.length > 5 ? '...' : ''}. Tu peux les corriger dans Mes séances.`) : '';
    montrer(plan);
  }

  function montrer(lu) {
    const changeObjectif = Boolean(lu.objectif && objectif && (lu.objectif.date !== objectif.date || lu.objectif.sport !== objectif.sport || lu.objectif.nom !== objectif.nom));
    const choix = { prendreObjectif: Boolean(lu.objectif) && (!objectif || changeObjectif), ajouter: false };
    dessinerApercu(lu, changeObjectif, choix);
    $('#apercu-import').scrollIntoView({ block: 'start' });
  }

  // Redessiné quand l'objectif ou la place des blocs change : les dates des semaines changent, le placement est refait (F-135).
  function dessinerApercu(lu, changeObjectif, choix) {
    const blocsActuels = preparation.blocs?.length ?? 0;
    const vise = choix.prendreObjectif ? lu.objectif : objectif;
    const actuels = preparation.reglages ?? REGLAGES_PAR_DEFAUT;
    const reglages = reglagesPourObjectif({ ...actuels, affutage: (!choix.ajouter && lu.affutage) || actuels.affutage }, vise);
    const seances = lu.seances.map((s, i) => ({ ...s, id: String(i) }));
    const donnees = { seances, blocs: lu.blocs, reference: lu.blocs, reglages, dateCourse: vise?.date, allures, disponibilites, aujourdhui };
    let plan = lu;
    if (vise) {
      Object.assign(donnees, placerSurCreneauxLibres(donnees)); // blocs et sansPlace
      plan = { ...lu, blocs: donnees.blocs };
    }
    const carte = $('#zone-apercu');
    carte.innerHTML = sectionApercu({
      plan: lu, objectif, blocsActuels, allures, reglagesSports, changeObjectif, choix,
      apercu: apercuImport({ ...lu, affutage: choix.ajouter ? null : lu.affutage }, { reglages: actuels, objectif: vise, allures: alluresCompletes(allures), aujourdhui }),
    });
    if (vise) monterRepartition(carte.querySelector('#repartition-import'), donnees, (blocs) => { plan = { ...plan, blocs }; });
    brancherChoix(carte.querySelector('#apercu-import'), (champ, valeur) => {
      // Un second appui retire le choix (composant commun) : le choix par défaut est alors remis.
      if (champ === 'objectif-import') choix.prendreObjectif = valeur !== 'GARDER';
      else choix.ajouter = valeur === 'AJOUTER';
      dessinerApercu(lu, changeObjectif, choix);
      $(`[data-champ="${champ}"][aria-checked="true"]`)?.focus({ preventScroll: true });
    });
    surveillerReseau(carte.querySelector('#apercu-import'), $('#hors-ligne-import'), [...carte.querySelectorAll('.ecriture')]); // ENF-07

    carte.querySelector('#enregistrer-plan').addEventListener('click', async (ev) => {
      if (blocsActuels && !choix.ajouter && !confirm(`Remplacer ${blocsActuels > 1 ? `tes ${blocsActuels} blocs actuels` : 'ton bloc actuel'} par ce plan ? Tes séances restent dans Mes séances.`)) return;
      const bouton = ev.currentTarget;
      const resultat = carte.querySelector('#resultat-enregistrement');
      bouton.disabled = true;
      resultat.innerHTML = message('info', 'Import en cours...'); // ENF-10
      try {
        if (choix.prendreObjectif) {
          // L'objectif actuel est modifié (même identifiant) : ses séances déjà envoyées seront bien remplacées (F-86).
          // Temps visés gardés seulement si la course reste du même sport.
          objectif = await enregistrerObjectif({ ...(objectif ?? {}), ...plan.objectif, objectifs: objectif?.sport === plan.objectif.sport ? objectif.objectifs : null });
          choix.prendreObjectif = false; // une reprise après une erreur ne le crée pas deux fois
        }
        await importerPreparation(plan, { ajouter: choix.ajouter }, (fait, total) => {
          resultat.innerHTML = message('info', total ? `Séances enregistrées : ${fait} sur ${total}...` : 'Enregistrement des blocs...');
        });
        brouillon = '';
        zone.innerHTML = `<div class="carte"><h2>Plan importé</h2>
          ${message('succes', `${pluriel(plan.blocs.length, 'bloc')} dans Objectif et plan, ${pluriel(plan.seances.length, 'séance')} dans Mes séances.`)}
          <p>Il reste une étape : vérifie les semaines, puis envoie le plan dans ton calendrier pour le voir dans l'agenda et sur ta montre.</p>
          <div class="pile"><a class="bouton principal" href="#/objectif?voir=apercu">Vérifier et envoyer</a>
            <a class="bouton" href="#/objectif">Voir mes blocs</a></div></div>`;
        window.scrollTo(0, 0);
      } catch (e) {
        resultat.innerHTML = `${messageErreurApi(e)}<p class="doux">L'import n'est pas terminé. Touche Importer à nouveau : les séances déjà enregistrées ne seront pas créées deux fois.</p>`;
        bouton.disabled = !navigator.onLine;
      }
    });
  }
}
