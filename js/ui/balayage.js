// Glisser une page à gauche ou à droite avec le doigt (F-159) : le contenu suit le doigt, puis la période change ou
// revient en place. Un geste vertical fait défiler la page. À la souris, les flèches restent.

import { intentionGeste, sensBalayage } from '../logique/geste.js';

const BORD = 20; // px : le bord de l'écran est réservé au geste "retour" du téléphone

// Une bande qui défile elle-même à l'horizontale garde son propre geste.
function dansUneBande(element, zone) {
  for (let e = element; e && e !== zone; e = e.parentElement) {
    if (e.scrollWidth > e.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowX)) return true;
  }
  return false;
}

// libelle(sens) : texte de la période visée, affiché pendant le geste ; surChange(sens) : 1 = suivante, -1 = précédente.
export function brancherBalayage(zone, bulle, { libelle, surChange }) {
  let depart = null; // { x, y }
  let actif = false;
  let dx = 0;
  let points = []; // derniers points { x, t }, pour la vitesse au relâchement

  const terminer = (sens) => {
    depart = null;
    if (!actif) return;
    actif = false;
    bulle.hidden = true;
    zone.classList.remove('suit-le-doigt');
    zone.style.transform = '';
    if (sens) surChange(sens);
  };

  zone.addEventListener('touchstart', (ev) => {
    if (ev.touches.length > 1) { terminer(0); return; } // zoom à deux doigts
    const { clientX: x, clientY: y } = ev.touches[0];
    if (x < BORD || x > window.innerWidth - BORD || dansUneBande(ev.target, zone)) return;
    depart = { x, y };
    dx = 0;
    points = [{ x, t: ev.timeStamp }];
  }, { passive: true });

  zone.addEventListener('touchmove', (ev) => {
    if (!depart) return;
    if (document.body.classList.contains('glissement')) { depart = null; return; } // F-167 : une séance est tenue
    const { clientX: x, clientY: y } = ev.touches[0];
    if (!actif) {
      const intention = intentionGeste(x - depart.x, y - depart.y);
      if (intention === 'VERTICAL') depart = null;
      if (intention !== 'HORIZONTAL') return;
      actif = true;
      zone.classList.add('suit-le-doigt');
    }
    if (ev.cancelable) ev.preventDefault();
    dx = x - depart.x;
    points = [...points.filter((p) => ev.timeStamp - p.t < 100), { x, t: ev.timeStamp }];
    zone.style.transform = `translateX(${dx}px)`;
    if (dx) bulle.textContent = libelle(dx < 0 ? 1 : -1);
    bulle.classList.remove('alerte');
    bulle.hidden = false;
  }, { passive: false });

  zone.addEventListener('touchend', (ev) => {
    if (!actif) { depart = null; return; }
    if (ev.cancelable) ev.preventDefault(); // pas de clic : une heure ou une séance sous le doigt ne s'ouvre pas
    const recents = points.filter((p) => ev.timeStamp - p.t < 100);
    const duree = recents.length > 1 ? recents.at(-1).t - recents[0].t : 0;
    terminer(sensBalayage(dx, duree ? (recents.at(-1).x - recents[0].x) / duree : 0, window.innerWidth));
  });
  zone.addEventListener('touchcancel', () => terminer(0));
}

// Entrée de la nouvelle période du côté d'où elle vient.
export function entrerParLeCote(zone, sens) {
  zone.classList.add(sens > 0 ? 'entre-par-la-droite' : 'entre-par-la-gauche');
  zone.addEventListener('animationend', (ev) => {
    if (ev.target === zone) zone.classList.remove('entre-par-la-droite', 'entre-par-la-gauche');
  });
}
