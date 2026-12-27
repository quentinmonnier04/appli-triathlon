// Grille où l'on peint les heures occupées au doigt (F-158) : un glissement prend les heures, à la demi-heure près, sur un
// ou plusieurs jours ; un appui prend une heure ; repasser sur une heure prise la libère. La colonne des heures, à gauche,
// reste libre pour faire défiler la page. Les heures exactes se règlent aussi au clavier, sous la grille.

import { changerHeures, enHeure, enMinutes, estPris, heureTouchee, heuresDuGeste } from '../logique/horaires.js';
import { boutonIcone } from './composants.js';

const JOURS = ['Tous les jours', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const DEBUT = 5; // première heure affichée
const FIN = 24;
const PX_PAR_HEURE = 26;
const SEUIL = 6; // px avant qu'un appui devienne un glissement

// colonnes : jours affichés ([0] = tous les jours pareil). heures : { jour: [[début, fin]] }. surChange(heures).
export function brancherGrilleHeures(zone, colonnes, depart, surChange) {
  let heures = structuredClone(depart);
  let geste = null; // { id, colonne, minute, x, y, avant, ajouter, actif }

  zone.innerHTML = `<p class="aide lecture-heures" aria-hidden="true">Glisse de haut en bas pour noter tes heures.</p>
    ${colonnes[0] ? `<div class="tetes-heures"><span></span>${colonnes.map((j) => `<span>${JOURS[j].slice(0, 3)}</span>`).join('')}</div>` : ''}
    <div class="peinture"><div class="echelle-heures" aria-hidden="true">${Array.from({ length: (FIN - DEBUT) / 2 + 1 }, (_, i) => DEBUT + 1 + i * 2).filter((h) => h < FIN).map((h) => `<span data-heure="${h}">${h} h</span>`).join('')}</div>
      <div class="colonnes-heures" aria-hidden="true">${colonnes.map((j) => `<div class="colonne-heures" data-jour-peint="${j}"></div>`).join('')}</div></div>
    <details class="aide-dispo"><summary>Régler les heures exactes</summary><div class="heures-exactes"></div></details>`;
  const surface = zone.querySelector('.colonnes-heures');
  const lecture = zone.querySelector('.lecture-heures');
  const exactes = zone.querySelector('.heures-exactes');
  zone.querySelector('.peinture').style.height = `${(FIN - DEBUT) * PX_PAR_HEURE}px`;
  zone.querySelectorAll('.echelle-heures span').forEach((s) => { s.style.top = `${(Number(s.dataset.heure) - DEBUT) * PX_PAR_HEURE}px`; });
  surface.style.setProperty('--heure', `${PX_PAR_HEURE}px`);

  const peindre = () => {
    zone.querySelectorAll('.colonne-heures').forEach((c) => {
      c.replaceChildren(...heures[c.dataset.jourPeint].filter(([, b]) => b > DEBUT * 60).map(([a, b]) => {
        const bloc = document.createElement('div');
        const haut = Math.max(a, DEBUT * 60);
        bloc.className = 'heures-prises';
        bloc.style.top = `${((haut - DEBUT * 60) / 60) * PX_PAR_HEURE}px`;
        bloc.style.height = `${((b - haut) / 60) * PX_PAR_HEURE}px`;
        bloc.textContent = colonnes[0] ? `${enHeure(a)} ${enHeure(b)}` : `${enHeure(a)} à ${enHeure(b)}`;
        return bloc;
      }));
    });
  };
  const listerExactes = () => {
    exactes.innerHTML = colonnes.map((j) => `<div class="champ"><span class="etiquette-champ">${JOURS[j]}</span>
      ${heures[j].map(([a, b], i) => `<div class="ligne-periode" data-jour-exact="${j}" data-rang="${i}">
        <div class="champ"><label for="exact-${j}-${i}-a">De</label><input type="time" id="exact-${j}-${i}-a" value="${enHeure(a)}"></div>
        <div class="champ"><label for="exact-${j}-${i}-b">À</label><input type="time" id="exact-${j}-${i}-b" value="${b === 1440 ? '23:59' : enHeure(b)}"></div>
        ${boutonIcone('fermer', 'Retirer ces heures').replace('<button', '<button data-retirer-heures')}</div>`).join('')}
      <button type="button" class="bouton" data-ajouter-heures="${j}">Ajouter des heures</button></div>`).join('');
  };
  const valider = (nouvelles) => { heures = nouvelles; peindre(); listerExactes(); surChange(structuredClone(heures)); };

  const position = (ev) => {
    const r = surface.getBoundingClientRect();
    const colonne = Math.max(0, Math.min(colonnes.length - 1, Math.floor(((ev.clientX - r.left) / r.width) * colonnes.length)));
    const minute = Math.max(DEBUT * 60, Math.min(FIN * 60 - 1, DEBUT * 60 + ((ev.clientY - r.top) / PX_PAR_HEURE) * 60));
    return { colonne, minute };
  };
  // Heures après le geste : même tranche sur toutes les colonnes traversées.
  const appliquer = (g, arrivee, [debut, fin]) => {
    const suite = structuredClone(g.avant);
    for (let c = Math.min(g.colonne, arrivee); c <= Math.max(g.colonne, arrivee); c += 1) suite[colonnes[c]] = changerHeures(suite[colonnes[c]], debut, fin, g.ajouter);
    lecture.textContent = `${g.ajouter ? 'Occupé' : 'Libre'} de ${enHeure(debut)} à ${enHeure(fin)}`;
    return suite;
  };

  surface.addEventListener('pointerdown', (ev) => {
    if (geste || ev.button !== 0) return;
    const p = position(ev);
    geste = { id: ev.pointerId, ...p, x: ev.clientX, y: ev.clientY, avant: heures, ajouter: !estPris(heures[colonnes[p.colonne]], p.minute), actif: false };
    surface.setPointerCapture(ev.pointerId);
  });
  surface.addEventListener('pointermove', (ev) => {
    if (!geste || ev.pointerId !== geste.id) return;
    if (!geste.actif && Math.hypot(ev.clientX - geste.x, ev.clientY - geste.y) < SEUIL) return;
    geste.actif = true;
    const p = position(ev);
    heures = appliquer(geste, p.colonne, heuresDuGeste(geste.minute, p.minute));
    peindre();
  });
  surface.addEventListener('pointerup', (ev) => {
    if (!geste || ev.pointerId !== geste.id) return;
    const g = geste;
    geste = null;
    valider(g.actif ? heures : appliquer(g, g.colonne, heureTouchee(g.minute)));
  });
  surface.addEventListener('pointercancel', (ev) => {
    if (!geste || ev.pointerId !== geste.id) return;
    heures = geste.avant;
    geste = null;
    peindre();
  });
  surface.addEventListener('touchmove', (ev) => { if (ev.cancelable) ev.preventDefault(); }, { passive: false });
  surface.addEventListener('contextmenu', (ev) => ev.preventDefault());

  // Heures exactes : une ligne incomplète ou à l'envers n'est pas prise en compte.
  exactes.addEventListener('change', (ev) => {
    const ligne = ev.target.closest('[data-jour-exact]');
    if (!ligne) return;
    const [de, a] = [...ligne.querySelectorAll('input')].map((i) => i.value);
    const jour = ligne.dataset.jourExact;
    if (!de || !a || a <= de) { lecture.textContent = "L'heure de fin doit être après l'heure de début."; return; }
    const fin = a === '23:59' ? 1440 : enMinutes(a);
    lecture.textContent = `Occupé de ${de} à ${a}`;
    // Liste pas redessinée : la roue de l'iPhone resterait sans champ. validerSaisie réunit les tranches qui se touchent.
    heures = { ...heures, [jour]: heures[jour].map((h, i) => (i === Number(ligne.dataset.rang) ? [enMinutes(de), fin] : h)) };
    peindre();
    surChange(structuredClone(heures));
  });
  exactes.addEventListener('click', (ev) => {
    const ajout = ev.target.closest('[data-ajouter-heures]');
    const retrait = ev.target.closest('[data-retirer-heures]');
    if (ajout) {
      const jour = ajout.dataset.ajouterHeures;
      const fin = heures[jour].at(-1)?.[1] ?? 480;
      const debut = Math.min(fin + (heures[jour].length ? 60 : 0), 1380);
      valider({ ...heures, [jour]: changerHeures(heures[jour], debut, debut + 60, true) });
    } else if (retrait) {
      const { jourExact, rang } = retrait.closest('[data-jour-exact]').dataset;
      valider({ ...heures, [jourExact]: heures[jourExact].filter((_, i) => i !== Number(rang)) });
    }
  });
  peindre();
  listerExactes();
}
