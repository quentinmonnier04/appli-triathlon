// Démarrage de l'application et routeur par ancre (5.2, 9.1).

import { demarrerSession, estConnecte, lireTheme } from './api/session.js';
import { appliquerTheme } from './ui/theme.js';
import { afficherBienvenue } from './ui/bienvenue.js';
import { afficherAccueil } from './ui/accueil.js';
import { afficherReglages } from './ui/reglages.js';
import { afficherActivites } from './ui/activites.js';
import { afficherActivite } from './ui/activite.js';
import { afficherAgenda } from './ui/agenda.js';
import { afficherProgrammer } from './ui/programmer.js';
import { afficherProfil } from './ui/profil.js';
import { afficherBilan } from './ui/bilan.js';
import { afficherForme } from './ui/forme.js';
import { afficherPerformances } from './ui/performances.js';
import { afficherSeuils } from './ui/seuils.js';
import { afficherControle } from './ui/controle.js';
import { afficherMateriel } from './ui/materiel.js';
import { afficherObjectif } from './ui/objectif.js';
import { afficherImportPlan } from './ui/import-plan.js';
import { afficherRepartition } from './ui/repartition.js';
import { afficherSeances } from './ui/seances.js';
import { afficherPlacer, afficherEmplacement } from './ui/placement.js';
import { afficherCoach } from './ui/coach.js';
import { afficherEntraineur } from './ui/entraineur.js';
import { afficherDisponibilites } from './ui/disponibilites.js';
import { afficherImportCaptures } from './ui/import-captures.js';
import { demarrerNavigation, terminerVers } from './ui/navigation.js';

const conteneur = document.getElementById('app');
const navigation = document.getElementById('navigation');

// Écrans livrés (9.1) : L0 (bienvenue, accueil, réglages), L1 (activités, détail), L3 (agenda), L4 (programmer), L5 (profil), L6 (bilan), L8 (objectif, séances de la semaine type).
const ROUTES = {
  bienvenue: afficherBienvenue,
  accueil: afficherAccueil,
  reglages: afficherReglages,
  activites: afficherActivites,
  activite: afficherActivite,
  agenda: afficherAgenda,
  seance: afficherProgrammer,
  profil: afficherProfil,
  bilan: afficherBilan,
  performances: afficherPerformances, // E-12, ouvert depuis le Profil (lot LP)
  seuils: afficherSeuils, // E-21, ouvert depuis le Profil (lot LS)
  controle: afficherControle, // E-14, ouvert depuis Réglages (lot LC1)
  materiel: afficherMateriel, // E-13, ouvert depuis le Profil (lot LC2)
  forme: afficherForme, // historique de la forme, ouvert depuis le widget Forme (F-26)
  objectif: afficherObjectif,
  'importer-plan': afficherImportPlan, // E-18, ouvert depuis Objectif et plan (F-134)
  repartition: afficherRepartition, // E-20, ouvert depuis l'aperçu du plan (F-136)
  seances: afficherSeances, // Mes séances depuis le Profil (D-24)
  'seance-type': afficherProgrammer,
  placer: afficherPlacer, // F-88
  emplacement: afficherEmplacement, // F-88
  coach: afficherCoach, // E-15, ouvert depuis le Profil (lot LCO)
  entraineur: afficherEntraineur, // E-16, côté athlète (lot LCO)
  disponibilites: afficherDisponibilites, // E-17, ouvert depuis l'agenda ou le Profil (lot LD)
  'importer-captures': afficherImportCaptures, // E-19, ouvert depuis Mes disponibilités (F-157)
};
// Écrans accessibles sans identifiants (F-04).
const ROUTES_PUBLIQUES = ['bienvenue', 'reglages'];

// Paramètres de l'ancre (ex. #/agenda?vue=mois&date=2026-11-22 -> { vue, date }).
function parametresCourants() {
  return Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] ?? ''));
}

// Lit "#/route/param?..." et renvoie les segments du chemin (ex. ['activite', 'i123']).
function segmentsCourants() {
  return location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
}

// Remet la page où elle était, dès que son contenu est assez haut ; abandonné si l'utilisateur touche l'écran.
let arreterPlace = () => {};
function remettreEnPlace(haut) {
  arreterPlace();
  let actif = true;
  const limite = performance.now() + 3000;
  arreterPlace = () => { actif = false; };
  for (const geste of ['touchstart', 'wheel', 'keydown']) window.addEventListener(geste, arreterPlace, { once: true, passive: true });
  const essayer = () => {
    if (!actif) return;
    const possible = document.documentElement.scrollHeight - window.innerHeight >= haut;
    if (possible || performance.now() > limite) { window.scrollTo(0, haut); return; }
    requestAnimationFrame(essayer);
  };
  essayer();
}

let passage = 0; // numéro du dernier affichage demandé

// haut (D-76) : place dans la page quand on revient sur un écran, sinon null.
async function afficherRoute(haut = null) {
  const numero = ++passage;
  const segments = segmentsCourants();
  const route = segments[0] ?? '';
  const connecte = await estConnecte();
  if (numero !== passage) return; // un autre écran a été ouvert entre-temps
  // F-04 : sans identifiants, tout renvoie vers l'écran de bienvenue (sauf Réglages)
  if (!connecte && !ROUTES_PUBLIQUES.includes(route)) return terminerVers('#/bienvenue');
  if (connecte && (route === 'bienvenue' || !ROUTES[route])) return terminerVers('#/accueil');
  if (!ROUTES[route]) return terminerVers('#/bienvenue');

  navigation.classList.toggle('masque', !connecte);
  // Le détail dépend de l'onglet Activités ; les Réglages s'ouvrent depuis le Profil (9.1) ; le bilan depuis l'Accueil.
  const onglet = { disponibilites: 'agenda', 'importer-captures': 'agenda', activite: 'activites', reglages: 'profil', seances: 'profil', performances: 'profil', seuils: 'profil', controle: 'profil', materiel: 'profil', coach: 'profil', entraineur: 'profil', bilan: 'accueil', forme: 'accueil', objectif: 'accueil', 'importer-plan': 'accueil', repartition: 'accueil', 'seance-type': 'accueil', placer: 'accueil', emplacement: 'accueil' }[route] ?? route;
  navigation.querySelectorAll('a').forEach((a) => a.classList.toggle('actif', a.dataset.onglet === onglet));
  // Chaque écran a sa propre zone : un écran quitté qui finit de charger n'écrit plus par-dessus le suivant (D-76).
  const zone = document.createElement('div');
  conteneur.replaceChildren(zone);
  arreterPlace();
  window.scrollTo(0, 0);
  const affichage = ROUTES[route](zone, segments, parametresCourants());
  if (haut) remettreEnPlace(haut);
  await affichage;
}

// Bandeau "Nouvelle version disponible" (risque 5.7).
function proposerMiseAJour(travailleur) {
  const zone = document.getElementById('maj');
  zone.innerHTML = '<div class="bandeau"><span>Nouvelle version disponible</span>'
    + '<button type="button" class="bouton principal">Recharger</button></div>';
  zone.querySelector('button').addEventListener('click', () => travailleur.postMessage('ACTIVER'));
}

function enregistrerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // updateViaCache "none" : sw.js est toujours redemandé au serveur pour savoir s'il y a une nouvelle version (D-36).
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) proposerMiseAJour(reg.waiting);
    // L'appli installée revient souvent de l'arrière-plan sans être rouverte : on cherche alors une nouvelle version.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    reg.addEventListener('updatefound', () => {
      const nouveau = reg.installing;
      nouveau.addEventListener('statechange', () => {
        if (nouveau.state === 'installed' && navigator.serviceWorker.controller) proposerMiseAJour(nouveau);
      });
    });
  });
  let rechargement = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (rechargement) return;
    rechargement = true;
    location.reload();
  });
}

async function demarrer() {
  // D-21 : GitHub Pages ne permet pas l'en-tête frame-ancestors ; l'appli refuse de s'ouvrir dans le cadre d'une
  // autre page (protection contre le détournement de clic).
  if (window.top !== window.self) {
    conteneur.textContent = "Ouvre l'application directement, pas dans une autre page.";
    return;
  }
  enregistrerServiceWorker();
  await demarrerSession();
  appliquerTheme(await lireTheme()); // ENF-16 : choix manuel enregistré dans Réglages
  demarrerNavigation();
  document.addEventListener('ecran-change', (ev) => afficherRoute(ev.detail.haut));
  // Connexion ou déconnexion depuis Réglages : mise à jour de la barre de navigation.
  document.addEventListener('connexion-changee', async () => {
    navigation.classList.toggle('masque', !(await estConnecte()));
  });
  await afficherRoute();
}

demarrer();
