// Écran E-04 "Agenda" : vues mois (F-30), semaine (F-31) et 30 jours (F-35), prévu en contour et réalisé
// en plein (F-32), totaux de la période (F-33), détail d'un jour (F-34). Cache d'abord (5.5, ENF-06, ENF-11).

import { lirePeriodeEnCache, rafraichirPeriode, lireVitessesEnCache, rafraichirVitesses } from '../api/agenda.js';
import { VUES, periodeAgenda, deplacerPeriode, libellePeriode, elementsParJour, joursAffiches } from '../logique/agenda.js';
import { totauxPeriode } from '../logique/totaux.js';
import { totauxParSport } from '../logique/profil.js';
import { volumePrevu } from '../logique/volume-prevu.js';
import { estPerime } from '../logique/activites.js';
import { grilleMois, jourISO } from '../logique/dates.js';
import { sport } from '../logique/sports.js';
import {
  echapperHtml, formaterDateHeure, formaterDistance, formaterDuree, formaterDureeLongue, formaterEntier, formaterKm,
} from '../logique/format.js';
import {
  bandeauHorsLigne, carteActivite, carteSeancePrevue, messageErreurApi, squelette, stat, boutonIcone, anneauSport,
} from './composants.js';
import { icone } from './icones.js';
import { grilleSemaine, brancherGrilleSemaine } from './semaine.js';
import { brancherBalayage, entrerParLeCote } from './balayage.js';
import { creerDeplaceur, brancherDeplacementSemaine, brancherDeplacementMois, fermerBandeau } from './deplacement.js';
import { lireDisponibilites, actualiserCalendriers } from '../api/disponibilites.js';
import { lireAlluresSeuil, lireReglagesSports } from '../api/profil.js';
import { noterAdresse, ouvrir } from './navigation.js';

// date = période affichée ; jour = jour choisi dans la vue mois (F-34), facultatif.
const lien = (vue, date, jour = null) => `#/agenda?vue=${vue}&date=${date}${jour ? `&jour=${jour}` : ''}`;

// F-33, D-66 : totaux du réalisé sur la période affichée, puis une bande avec un anneau par sport pratiqué.
function blocTotaux(activites) {
  const t = totauxPeriode(activites);
  const parSport = totauxParSport(activites);
  return `<div class="carte"><div class="stats totaux-agenda">
    ${stat('Durée', formaterDureeLongue(t.duree_s))}
    ${stat('Distance', formaterDistance(t.distance_m, 'VELO') ?? '0,00 km')}
    ${stat('Dénivelé +', `${formaterEntier(t.denivele_m)} m`)}
    ${stat('Activités', String(t.nombre))}
  </div>
  ${parSport.length ? `<ul class="totaux-sports" aria-label="Par sport">${parSport.map(anneauSport).join('')}</ul>` : ''}</div>`;
}

// F-33, D-79 : période à venir, même récap calculé sur les séances prévues.
function blocTotauxPrevus(prevues, vitesses) {
  const { seances, estimee } = volumePrevu(prevues, vitesses);
  if (!seances.length) return '';
  const t = totauxPeriode(seances);
  return `<div class="carte"><div class="etiquette-carte">Prévu</div><div class="stats totaux-agenda totaux-prevus">
    ${stat('Durée', formaterDureeLongue(t.duree_s))}
    ${stat('Distance', formaterKm(t.distance_m))}
    ${stat('Séances', String(t.nombre))}
  </div>
  <ul class="totaux-sports" aria-label="Prévu par sport">${totauxParSport(seances).map((l) => anneauSport(l, { prevu: true })).join('')}</ul>
  ${estimee ? '<p class="doux petit-texte">Km estimés avec ta vitesse moyenne quand la séance est en durée.</p>' : ''}</div>`;
}

// D-82 : sous une activité qui remplace une séance prévue, un lien discret vers ce qui était prévu.
function lienPrevu(p) {
  const duree = formaterDuree(p.duree_s);
  return `<a class="lien-prevu" href="#/seance/${encodeURIComponent(p.id)}">Prévu : ${echapperHtml(p.titre)}${duree ? ` · ${echapperHtml(duree)}` : ''}</a>`;
}

// Prévu puis réalisé d'un jour (F-31, F-34) ; activités cliquables vers leur détail.
function contenuJour(elements, reglages) {
  if (!elements || (!elements.prevues.length && !elements.activites.length)) return '<p class="doux jour-vide">Rien ce jour-là.</p>';
  return elements.prevues.map((s) => carteSeancePrevue(s, { reglages })).join('') + elements.activites.map((a) => carteActivite(a) + (a.prevue ? lienPrevu(a.prevue) : '')).join('');
}

// F-30 : grille du mois ; points pleins = activités, cercles = séances prévues (F-32).
function vueMois(date, parJour, jourChoisi, aujourdhui) {
  const cases = grilleMois(date).flat().map((d) => {
    if (!d) return '<span class="case-agenda vide"></span>';
    const e = parJour[d] ?? { prevues: [], activites: [] };
    const marques = e.activites.slice(0, 3).map((a) => `<span class="point sport-${a.sport}"></span>`).join('')
      + e.prevues.slice(0, 2).map((p) => `<span class="cercle sport-${p.sport}"></span>`).join('');
    const libelle = [`${Number(d.slice(8, 10))}`,
      e.activites.length ? `${e.activites.length} réalisée(s) : ${e.activites.map((a) => sport(a.sport).libelle).join(', ')}` : '',
      e.prevues.length ? `${e.prevues.length} prévue(s)` : ''].filter(Boolean).join(', ');
    return `<button type="button" class="case-agenda${d === aujourdhui ? ' aujourdhui' : ''}${d === jourChoisi ? ' choisi' : ''}"
      data-jour="${d}" aria-label="${echapperHtml(libelle)}" aria-pressed="${d === jourChoisi}">
      <span class="mini-numero">${Number(d.slice(8, 10))}</span><span class="marques">${marques}</span></button>`;
  }).join('');
  return `<div class="grille-agenda" role="group" aria-label="Jours du mois">
    ${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((j) => `<span class="mini-entete" aria-hidden="true">${j}</span>`).join('')}${cases}</div>
    <div class="legende"><span class="legende-plein">Réalisé</span><span class="legende-contour">Prévu</span></div>
    <p class="doux aide-glisser">Appui long sur un jour : déplacer sa séance.</p>`;
}

// F-31 / F-35, D-28 : liste jour par jour, seulement les jours occupés, du plus récent au plus ancien (toutes les vues).
function vueListe(debut, fin, parJour, aujourdhui, reglages) {
  const jours = joursAffiches(debut, fin, parJour);
  if (!jours.length) return '<p class="doux jour-vide">Rien sur cette période.</p>';
  return jours.map((d) => `<section class="jour-agenda" id="jour-${d}">
    <h2 class="titre-jour${d === aujourdhui ? ' aujourdhui' : ''}">${echapperHtml(formaterDateHeure(d, null))}${d === aujourdhui ? ' · aujourd\'hui' : ''}</h2>
    ${contenuJour(parJour[d], reglages)}</section>`).join(''); // pas de bouton par jour : le + de la barre suffit
}

// venuDe (F-159) : période ouverte en glissant { sens, haut, hauteur }, haut = place du contenu à l'écran avant le geste.
export async function afficherAgenda(conteneur, segments, params = {}, venuDe = null) {
  const aujourdhui = jourISO();
  const vue = VUES.some((v) => v.code === params.vue) ? params.vue : 'mois';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? '') ? params.date : aujourdhui;
  const { debut, fin } = periodeAgenda(vue, date);
  const aVenir = debut > aujourdhui; // le récap porte alors sur le prévu (D-79)
  const contientAujourdhui = aujourdhui >= debut && aujourdhui <= fin;
  // Mois : jour choisi = paramètre "jour" s'il est dans le mois, sinon aujourd'hui s'il y est.
  const jourDemande = /^\d{4}-\d{2}-\d{2}$/.test(params.jour ?? '') && params.jour >= debut && params.jour <= fin ? params.jour : null;
  let jourChoisi = vue === 'mois' ? (jourDemande ?? (contientAujourdhui ? aujourdhui : null)) : null;

  conteneur.innerHTML = `
    <div class="entete"><h1 class="titre-ecran">Agenda</h1>
      ${boutonIcone('rafraichir', 'Rafraîchir', { id: 'rafraichir' })}</div>
    <nav class="onglets-vue" aria-label="Vue de l'agenda">
      ${VUES.map((v) => `<a href="${lien(v.code, date)}" class="${v.code === vue ? 'actif' : ''}" ${v.code === vue ? 'aria-current="page"' : ''}>${echapperHtml(v.libelle)}</a>`).join('')}
    </nav>
    <div class="navigation-periode">
      ${boutonIcone('precedent', 'Période précédente', { href: lien(vue, deplacerPeriode(vue, date, -1)) })}
      <span class="libelle-periode">${echapperHtml(libellePeriode(vue, debut, fin))}</span>
      ${boutonIcone('suivant', 'Période suivante', { href: lien(vue, deplacerPeriode(vue, date, 1)) })}
    </div>
    ${contientAujourdhui ? '' : `<div class="retour-aujourdhui"><a class="bouton" href="${lien(vue, aujourdhui)}">Revenir à aujourd'hui</a></div>`}
    <div id="etat"></div>
    <div id="periode-visee" class="periode-visee" aria-hidden="true" hidden></div>
    ${vue === 'semaine' ? `<div id="semaines-voisines" class="semaines-voisines" aria-hidden="true" hidden>${[-1, 1].map((sens) => {
    const p = periodeAgenda(vue, deplacerPeriode(vue, date, sens));
    return `<div data-voisine="${sens}">${icone(sens < 0 ? 'precedent' : 'suivant', 20)}<span>${sens < 0 ? 'Semaine précédente' : 'Semaine suivante'}<b>${echapperHtml(libellePeriode(vue, p.debut, p.fin))}</b></span></div>`;
  }).join('')}</div>` : ''}
    <div id="balayage" class="balayage"><div id="totaux"></div>
    <div id="contenu"></div></div>`;

  const $ = (sel) => conteneur.querySelector(sel);
  const contenu = $('#contenu');

  // F-159 : la page reste à la même hauteur quand on glisse d'une période à l'autre, pour comparer les mêmes heures.
  const garderPlace = (haut) => { if (venuDe && window.scrollY > 0) window.scrollBy(0, contenu.getBoundingClientRect().top - haut); };
  if (venuDe) {
    contenu.style.minHeight = `${venuDe.hauteur}px`; // le temps du chargement
    garderPlace(venuDe.haut);
    entrerParLeCote($('#balayage'), venuDe.sens);
  }
  // Sans passer par le routeur, qui remonterait en haut de la page.
  function changerPeriode(sens) {
    const { top: haut, height: hauteur } = contenu.getBoundingClientRect();
    const cible = deplacerPeriode(vue, date, sens);
    noterAdresse(lien(vue, cible));
    afficherAgenda(conteneur, segments, { vue, date: cible }, { sens, haut, hauteur });
  }
  brancherBalayage($('#balayage'), $('#periode-visee'), {
    libelle: (sens) => {
      const p = periodeAgenda(vue, deplacerPeriode(vue, date, sens));
      return libellePeriode(vue, p.debut, p.fin);
    },
    surChange: (sens) => { fermerBandeau(); changerPeriode(sens); },
  });
  let donnees = null;

  // F-167 : séances prévues à glisser. L'écran n'est jamais redessiné sous le doigt.
  let version = 0; // augmente à chaque déplacement : une lecture commencée avant ne remplace pas l'affichage
  let aRedessiner = false;
  const deplaceur = creerDeplaceur({
    prevues: () => donnees.prevues,
    remplacer: (prevues) => { version += 1; donnees = { ...donnees, prevues }; afficher(); },
    recharger: () => rafraichir(),
    vivant: () => conteneur.contains(contenu),
  });
  const finGlissement = () => { if (aRedessiner && conteneur.contains(contenu)) afficher(); };
  // F-152 : la semaine montre aussi les créneaux occupés ; allures pour la durée des séances en distance.
  let [disponibilites, allures] = vue === 'semaine' ? await Promise.all([lireDisponibilites(), lireAlluresSeuil().catch(() => ({}))]) : [null, {}];
  const vitessesLues = aVenir ? await lireVitessesEnCache().catch(() => null) : null;
  let vitesses = vitessesLues?.vitesses ?? {};
  if (!conteneur.contains(contenu)) return; // écran quitté entre-temps
  // F-176 : cibles chiffrées des zones, ajoutées dès que les seuils sont connus.
  let reglagesSports = {};
  lireReglagesSports().then((r) => { reglagesSports = r; if (donnees && conteneur.contains(contenu)) afficher(); }).catch(() => {});

  // F-34, D-28 : jour touché dans la grille du mois. Un jour occupé est déjà dans la liste sous la grille : on y
  // descend. Un jour vide affiche un message et le bouton pour y programmer une séance.
  function afficherJour(defiler = false) {
    if (vue !== 'mois' || !donnees) return;
    const zoneJour = $('#jour-vide');
    if (!zoneJour) return;
    contenu.querySelectorAll('.jour-agenda.choisi').forEach((x) => x.classList.remove('choisi'));
    const section = jourChoisi ? $(`#jour-${jourChoisi}`) : null;
    if (section) {
      zoneJour.innerHTML = '';
      section.classList.add('choisi');
      if (defiler) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    zoneJour.innerHTML = jourChoisi
      ? `<div class="carte"><h2 class="titre-jour">${echapperHtml(formaterDateHeure(jourChoisi, null))}</h2><p class="doux jour-vide">Rien ce jour-là.</p>
        <a class="bouton bouton-programmer" href="#/seance/nouvelle?date=${jourChoisi}">${icone('plus', 18)} ${jourChoisi < aujourdhui ? 'Ajouter une séance faite' : 'Programmer ce jour'}</a></div>`
      : '';
  }

  function afficher() {
    aRedessiner = document.body.classList.contains('glissement');
    if (aRedessiner) return; // F-167 : redessiné au relâchement
    const parJour = elementsParJour(donnees.activites, donnees.prevues);
    const { top: haut } = contenu.getBoundingClientRect();
    $('#totaux').innerHTML = aVenir ? blocTotauxPrevus(donnees.prevues, vitesses) : blocTotaux(donnees.activites);
    contenu.innerHTML = vue === 'mois'
      ? `${vueMois(date, parJour, jourChoisi, aujourdhui)}<div id="jour-vide"></div>${vueListe(debut, fin, parJour, aujourdhui, reglagesSports)}`
      : `${vue === 'semaine' ? grilleSemaine({ lundi: debut, parJour, disponibilites, allures, aujourdhui }) : ''}${vueListe(debut, fin, parJour, aujourdhui, reglagesSports)}`;
    brancherGrilleSemaine(contenu); // F-152
    const bulle = $('#periode-visee');
    if (vue === 'semaine') {
      brancherDeplacementSemaine(contenu, {
        lundi: debut, prevues: Object.values(parJour).flatMap((j) => j.prevues), disponibilites, allures, bulle, voisines: $('#semaines-voisines'), deplaceur,
        ouvrirSemaine: changerPeriode, revenir: () => { ouvrir(lien(vue, date)); }, surFin: finGlissement,
      });
    } else if (vue === 'mois') brancherDeplacementMois(contenu, { parJour, bulle, deplaceur, surFin: finGlissement });
    contenu.style.minHeight = '';
    garderPlace(haut);
    afficherJour();
  }

  async function rafraichir() {
    const bouton = $('#rafraichir');
    bouton?.classList.add('tourne');
    try {
      const versionLue = version;
      const frais = await rafraichirPeriode(debut, fin);
      if (!conteneur.contains(contenu)) return; // écran quitté entre-temps
      if (versionLue !== version || deplaceur.occupe()) return; // relu après l'envoi du déplacement (F-167)
      donnees = frais;
      $('#etat').innerHTML = '';
      afficher();
    } catch (e) {
      if (!conteneur.contains(contenu)) return;
      if (donnees && e.type !== 'IDENTIFIANTS') {
        $('#etat').innerHTML = bandeauHorsLigne(donnees.charge_le); // ENF-06
      } else {
        $('#etat').innerHTML = messageErreurApi(e); // ENF-22
        if (!donnees) contenu.innerHTML = '<div class="pile"><button type="button" class="bouton" id="reessayer">Réessayer</button></div>';
        $('#reessayer')?.addEventListener('click', () => { contenu.innerHTML = squelette(); rafraichir(); });
      }
    } finally {
      bouton?.classList.remove('tourne');
    }
  }

  // Toucher un jour du mois (F-34) : l'adresse garde le jour choisi sans recharger l'écran.
  contenu.addEventListener('click', (ev) => {
    const caseJour = ev.target.closest('[data-jour]');
    if (!caseJour) return;
    jourChoisi = caseJour.dataset.jour;
    noterAdresse(lien('mois', date, jourChoisi));
    contenu.querySelectorAll('.case-agenda.choisi').forEach((c) => { c.classList.remove('choisi'); c.setAttribute('aria-pressed', 'false'); });
    caseJour.classList.add('choisi');
    caseJour.setAttribute('aria-pressed', 'true');
    afficherJour(true);
  });
  $('#rafraichir').addEventListener('click', rafraichir);

  // F-154 : calendriers suivis par un lien, rechargés en arrière-plan.
  if (vue === 'semaine') {
    actualiserCalendriers().then(async (change) => {
      if (!change || !conteneur.contains(contenu)) return;
      disponibilites = await lireDisponibilites();
      if (donnees) afficher();
    }).catch(() => {});
  }
  // D-79 : vitesses moyennes relues en arrière-plan ; sans réseau, les dernières connues ou les valeurs par défaut.
  if (aVenir && vitessesLues?.jour !== aujourdhui) {
    rafraichirVitesses().then((v) => {
      vitesses = v;
      if (donnees && conteneur.contains(contenu)) afficher();
    }).catch(() => {});
  }
  donnees = await lirePeriodeEnCache(debut, fin);
  if (donnees) afficher();
  else contenu.innerHTML = squelette() + squelette(); // ENF-22 : chargement
  if (!donnees || estPerime(donnees.charge_le)) await rafraichir();
}
