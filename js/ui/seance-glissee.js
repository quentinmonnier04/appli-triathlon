// Une séance d'une grille de la semaine à glisser vers un autre jour ou une autre heure (quart d'heure), ou vers
// "Sans heure" : semaine type d'un bloc (D-59) et semaine de l'agenda (F-167).

import { GRILLE, heureGlissee } from '../logique/grille.js';
import { brancherGlisser } from './glisser.js';

const dansCadre = (el, x, y) => {
  const r = el.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
};

// seance : { jour, heure, sport }. gene(jour, heure) : vrai si le créneau visé est occupé (la séance tenue passe en alerte).
// deplacer({ jour, heure, semaine }) : promesse, faux si la séance doit revenir à sa place.
// voisines (facultatif) : zones fixes [data-voisine="-1|1"] en bas de l'écran, pour changer de semaine.
// surCible(cible ou null) : créneau visé pendant le geste, null au relâchement.
export function brancherSeanceGlissee(zone, lien, seance, { duree_s, actif, gene, deplacer, voisines = null, surCible = () => {} }) {
  const corps = zone.querySelector('.grille-corps');
  const cellules = [...zone.querySelectorAll('.grille-cellule')];
  const colonnes = [...zone.querySelectorAll('.grille-jour')];
  const visuel = lien.querySelector('.grille-bloc-visuel') ?? lien;
  const heureVisuel = lien.querySelector('.grille-bloc-heure');
  const zonesVoisines = voisines ? [...voisines.querySelectorAll('[data-voisine]')] : [];
  const cibles = [...cellules, ...colonnes, ...zonesVoisines];
  let origine = null;
  let cible = null;
  let depot = null; // place que prendra la séance, dessinée sous le doigt au quart d'heure près
  const surligner = (el) => cibles.forEach((c) => c.classList.toggle('cible-glissee', c === el));

  brancherGlisser(lien, {
    actif,
    bas: () => (voisines ? voisines.offsetHeight : 0),
    surDebut: () => {
      const r = visuel.getBoundingClientRect();
      origine = { x: r.left + r.width / 2, haut: r.top + window.scrollY, prise: null };
      cible = null;
      lien.classList.add('tenue');
      depot = document.createElement('span');
      depot.className = `depot sport-${seance.sport}`;
      depot.style.height = `${Math.max(GRILLE.hauteurMin, Math.round(((duree_s || 3600) / 3600) * GRILLE.pxParHeure))}px`;
      if (voisines) voisines.hidden = false;
    },
    surBouge: ({ x, y }) => {
      origine.prise ??= { x, y: y + window.scrollY };
      const dx = x - origine.prise.x;
      const dy = y + window.scrollY - origine.prise.y;
      lien.style.transform = `translate(${dx}px, ${dy}px)`;
      const voisine = zonesVoisines.find((z) => dansCadre(z, x, y));
      if (voisine) { // même jour, même heure, semaine d'à côté
        cible = { jour: seance.jour, heure: seance.heure ?? null, semaine: Number(voisine.dataset.voisine) };
        depot.remove();
        lien.classList.remove('chevauche');
        surligner(voisine);
      } else {
        const centre = origine.x + dx;
        const rang = colonnes.findIndex((c) => centre <= c.getBoundingClientRect().right);
        const jour = rang === -1 ? 7 : rang + 1;
        const cadre = corps.getBoundingClientRect();
        const dansGrille = y >= cadre.top && seance.sport !== 'REPOS'; // un repos n'a pas d'heure
        const heure = dansGrille ? heureGlissee(origine.haut + dy - window.scrollY - cadre.top) : null;
        cible = { jour, heure, semaine: 0 };
        lien.classList.toggle('chevauche', gene(jour, heure));
        surligner(dansGrille ? colonnes[jour - 1] : cellules[jour - 1]);
        if (dansGrille) {
          const min = Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3, 5));
          depot.style.top = `${((min - GRILLE.heureDebut * 60) / 60) * GRILLE.pxParHeure}px`;
          if (depot.parentElement !== colonnes[jour - 1]) colonnes[jour - 1].append(depot);
        } else depot.remove();
      }
      if (heureVisuel) heureVisuel.textContent = cible.heure ?? '-';
      surCible(cible);
    },
    surFin: async ({ annule }) => {
      surligner(null);
      depot.remove();
      if (voisines) voisines.hidden = true;
      surCible(null);
      const change = cible && (cible.semaine || cible.jour !== seance.jour || cible.heure !== (seance.heure ?? null));
      lien.classList.add('en-attente');
      if (annule || !change || !(await deplacer(cible))) {
        lien.classList.remove('tenue', 'en-attente');
        lien.style.transform = '';
        lien.classList.toggle('chevauche', gene(seance.jour, seance.heure));
        if (heureVisuel) heureVisuel.textContent = seance.heure;
      }
    },
  });
}
