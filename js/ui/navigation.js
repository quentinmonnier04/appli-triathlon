// Navigation entre les écrans (D-76) : le chemin suivi est gardé dans l'historique du navigateur, un cran par écran, pour que
// le bouton retour de l'appli et le geste retour du téléphone fassent la même chose. Règles : logique/navigation.js.
// L'événement "ecran-change" (detail.haut : place où revenir dans la page, ou null) demande l'affichage de l'adresse.

import { cheminVers, cleEcran, peutReculer } from '../logique/navigation.js';

let pile = [];
let enAttente = null; // adresse à afficher une fois l'historique remonté

const annoncer = (haut = null) => document.dispatchEvent(new CustomEvent('ecran-change', { detail: { haut } }));
const poser = (adresse) => history.replaceState({ pile }, '', adresse);

// Ouvre une adresse. Un écran déjà dans le chemin n'est pas empilé une deuxième fois : on y remonte.
export function ouvrir(adresse, { remplace = false } = {}) {
  if (enAttente) return;
  const { pile: suivante, reculer, ajouter } = cheminVers(pile, adresse, { remplace });
  if (reculer) {
    enAttente = adresse;
    history.go(-reculer); // suite dans "popstate"
    return;
  }
  if (ajouter) {
    history.replaceState({ pile, haut: window.scrollY }, '');
    pile = suivante;
    history.pushState({ pile }, '', adresse);
  } else {
    pile = suivante;
    poser(adresse);
  }
  annoncer();
}

// Après une action (enregistrement, suppression) : l'écran affiché est terminé, le retour n'y ramène pas.
// zone (facultatif) : contenu de l'écran qui a lancé l'action ; s'il a été quitté pendant l'envoi, on reste où on est.
export function terminerVers(adresse, zone = null) {
  if (!zone || zone.isConnected) ouvrir(adresse, { remplace: true });
}

// Bouton retour : écran précédent ; "parent" si l'appli a été ouverte directement sur cet écran.
export function retour(parent) {
  if (enAttente) return;
  if (peutReculer(pile)) history.back();
  else terminerVers(parent);
}

// Change l'adresse de l'écran affiché sans le redessiner (onglet, semaine, jour choisi). Sans effet s'il a été quitté.
export function noterAdresse(adresse) {
  if (enAttente || cleEcran(pile.at(-1)) !== cleEcran(adresse)) return;
  pile = [...pile.slice(0, -1), adresse];
  poser(adresse);
}

export function demarrerNavigation() {
  history.scrollRestoration = 'manual';
  pile = history.state?.pile ?? [location.hash]; // rechargement de la page : même chemin
  poser(location.hash || '#/');

  window.addEventListener('popstate', (ev) => {
    if (!ev.state?.pile) { // adresse tapée à la main
      pile = cheminVers(pile, location.hash).pile;
      poser(location.hash);
      annoncer();
      return;
    }
    pile = ev.state.pile;
    if (enAttente) {
      const adresse = enAttente;
      enAttente = null;
      pile = [...pile.slice(0, -1), adresse];
      poser(adresse);
      annoncer();
    } else annoncer(ev.state.haut ?? null);
  });

  document.addEventListener('click', (ev) => {
    const lien = ev.target.closest?.('a[href^="#/"]');
    if (!lien || ev.defaultPrevented || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || lien.target) return;
    ev.preventDefault();
    const adresse = lien.getAttribute('href');
    if ('retour' in lien.dataset) retour(adresse);
    else ouvrir(adresse);
  });
}
