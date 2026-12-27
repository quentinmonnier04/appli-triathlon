// Agenda : déplacer les séances prévues en les glissant (F-167). La séance prend sa nouvelle place tout de suite, l'envoi
// se fait derrière ; en cas d'échec elle revient où elle était. Vue semaine : jour et heure ; vue mois : jour seulement.

import { deplacerSeance } from '../api/evenements.js';
import { estDeplacable, appliquerDeplacements, dateVisee, libelleCreneau } from '../logique/deplacement.js';
import { occupationsDuJour, conflits } from '../logique/disponibilites.js';
import { dureeOccupee_s } from '../logique/plan.js';
import { MESSAGES } from '../logique/messages.js';
import { brancherGlisser } from './glisser.js';
import { brancherSeanceGlissee } from './seance-glissee.js';

// --- Bandeau en bas de l'écran : résultat et boutons, au-dessus de la barre de navigation ---

let bandeau = null;
let minuterie = null;

export function fermerBandeau() {
  clearTimeout(minuterie);
  bandeau?.remove();
  bandeau = null;
}

// actions : [{ libelle, action }] ; duree_ms : null = reste affiché jusqu'à un choix.
function afficherBandeau(texte, actions = [], { duree_ms = 7000, erreur = false } = {}) {
  fermerBandeau();
  bandeau = document.createElement('div');
  bandeau.className = `bandeau-action${actions.length > 1 ? ' choix-seance' : ''}`;
  bandeau.setAttribute('role', erreur ? 'alert' : 'status');
  const p = document.createElement('span');
  p.textContent = texte;
  bandeau.append(p);
  for (const { libelle, action } of actions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = libelle;
    b.addEventListener('click', () => { fermerBandeau(); action(); });
    bandeau.append(b);
  }
  document.body.append(bandeau);
  if (duree_ms) minuterie = setTimeout(fermerBandeau, duree_ms);
}
document.addEventListener('ecran-change', fermerBandeau); // un autre écran s'ouvre

// --- Envoi ---

let file = Promise.resolve(); // un envoi à la fois, dans l'ordre des gestes

// ecran : { prevues(), remplacer(prevues), recharger(), vivant() }. Renvoie deplacer(changements, texte) : vrai si le
// déplacement est pris en compte. changements : [{ id, date, heure }] ; ouvrir(sens) : semaine à montrer ensuite.
export function creerDeplaceur(ecran) {
  let enCours = 0;

  const poser = (changements) => { if (ecran.vivant()) ecran.remplacer(appliquerDeplacements(ecran.prevues(), changements)); };

  async function envoyer(changements, avant) {
    enCours += 1;
    const echecs = [];
    let erreur = null;
    file = file.then(async () => {
      for (const c of changements) {
        try { await deplacerSeance(c.id, c.date, c.heure); } catch (e) { erreur = e; echecs.push(avant.find((a) => a.id === c.id)); }
      }
    });
    await file;
    enCours -= 1;
    if (echecs.length) {
      poser(echecs);
      afficherBandeau(`${erreur.type === 'IDENTIFIANTS' ? MESSAGES['M-02'] : MESSAGES['M-07']} La séance est revenue à sa place.`, [], { erreur: true });
    }
    if (!enCours && ecran.vivant()) ecran.recharger();
    return !echecs.length;
  }

  return {
    occupe: () => enCours > 0,
    deplacer(changements, texte, { ouvrir = null } = {}) {
      if (!navigator.onLine) { afficherBandeau(MESSAGES['M-04'], [], { erreur: true }); return false; } // ENF-07
      const avant = ecran.prevues().filter((p) => changements.some((c) => c.id === p.id)).map(({ id, date, heure }) => ({ id, date, heure }));
      poser(changements);
      const envoi = envoyer(changements, avant);
      const annuler = async () => {
        await envoi;
        poser(avant);
        const fait = await envoyer(avant, changements);
        if (fait && ouvrir) ouvrir(0); // la séance est revenue dans la semaine d'où elle venait
      };
      afficherBandeau(texte, [{ libelle: 'Annuler', action: annuler }]);
      if (ouvrir) envoi.then((fait) => { if (fait && ecran.vivant()) ouvrir(1); });
      return true;
    },
  };
}

// --- Vue semaine ---

// bulle : texte du créneau visé en haut de l'écran ; voisines : zones "semaine précédente / suivante".
// ouvrirSemaine(sens) : affiche la semaine d'à côté ; revenir() : la semaine de départ.
export function brancherDeplacementSemaine(zone, { lundi, prevues, disponibilites, allures, bulle, voisines, deplaceur, ouvrirSemaine, revenir, surFin }) {
  zone.querySelectorAll('.semaine-grille [data-prevue]').forEach((lien) => {
    const s = prevues.find((p) => p.id === lien.dataset.prevue);
    if (!s || !estDeplacable(s)) return;
    const jour = Number(lien.dataset.jour);
    const duree_s = dureeOccupee_s(s, allures);
    const repos = s.sport === 'REPOS';
    const genes = (date, heure) => (repos ? [] : conflits(heure, duree_s, occupationsDuJour(disponibilites, date)));
    const libelle = (c) => libelleCreneau(dateVisee(lundi, c), c.heure, { repos });
    brancherSeanceGlissee(zone, lien, { ...s, jour }, {
      duree_s, voisines,
      gene: (j, heure) => genes(dateVisee(lundi, { jour: j }), heure).length > 0,
      surCible: (c) => {
        bulle.hidden = !c;
        if (!c) { setTimeout(surFin); return; }
        fermerBandeau();
        const [occupe] = genes(dateVisee(lundi, c), c.heure);
        bulle.textContent = `${libelle(c)}${occupe ? ` · ${occupe.titre}` : ''}`;
        bulle.classList.toggle('alerte', Boolean(occupe));
      },
      deplacer: async (c) => deplaceur.deplacer([{ id: s.id, date: dateVisee(lundi, c), heure: c.heure }], `Déplacée : ${libelle(c)}`, // texte, pas du HTML
        c.semaine ? { ouvrir: (x) => (x ? ouvrirSemaine(c.semaine) : revenir()) } : {}),
    });
  });
}

// --- Vue mois ---

// Une case qui a du prévu se glisse vers un autre jour du mois ; s'il y a plusieurs séances, on choisit au relâchement.
export function brancherDeplacementMois(zone, { parJour, bulle, deplaceur, surFin }) {
  const cases = [...zone.querySelectorAll('.case-agenda[data-jour]')];
  cases.forEach((depart) => {
    const seances = (parJour[depart.dataset.jour]?.prevues ?? []).filter(estDeplacable);
    if (!seances.length) return;
    depart.classList.add('a-glisser');
    let fantome = null;
    let cible = null;
    brancherGlisser(depart, {
      surDebut: () => {
        cible = null;
        fermerBandeau();
        fantome = depart.cloneNode(true);
        const r = depart.getBoundingClientRect();
        fantome.className = 'case-agenda fantome-jour';
        fantome.removeAttribute('data-jour');
        fantome.style.width = `${r.width}px`;
        fantome.style.height = `${r.height}px`;
        document.body.append(fantome);
      },
      surBouge: ({ x, y }) => {
        fantome.style.transform = `translate(${x}px, ${y}px) translate(-50%, -85%)`;
        cible = document.elementFromPoint(x, y)?.closest?.('.case-agenda[data-jour]') ?? null;
        cases.forEach((c) => c.classList.toggle('cible-glissee', c === cible && c !== depart));
        bulle.hidden = false;
        bulle.classList.remove('alerte');
        bulle.textContent = cible ? libelleCreneau(cible.dataset.jour, null, { repos: true }) : 'Choisis un jour';
      },
      surFin: ({ annule }) => {
        fantome.remove();
        bulle.hidden = true;
        cases.forEach((c) => c.classList.remove('cible-glissee'));
        setTimeout(surFin);
        const date = cible?.dataset.jour;
        if (annule || !date || date === depart.dataset.jour) return;
        const quand = libelleCreneau(date, null, { repos: true });
        const deplacer = (liste) => deplaceur.deplacer(liste.map((s) => ({ id: s.id, date, heure: s.heure })), `${liste.length > 1 ? 'Déplacées' : 'Déplacée'} : ${quand}`);
        if (seances.length === 1) { deplacer(seances); return; }
        afficherBandeau(`Déplacer vers ${quand.toLowerCase()} :`, [
          ...seances.map((s) => ({ libelle: `${s.titre}${s.heure ? ` (${s.heure})` : ''}`, action: () => deplacer([s]) })), // texte, pas du HTML
          { libelle: 'Toutes', action: () => deplacer(seances) },
          { libelle: 'Annuler', action: () => {} },
        ], { duree_ms: null });
      },
    });
  });
}
