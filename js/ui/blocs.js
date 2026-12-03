// Écran E-09, section "Blocs" (F-81, F-88 ; Mes séances est dans le Profil, D-29) : onglets des blocs,
// nom et durée du bloc, grille de la semaine du bloc (5 h à 23 h, positions calculées par logique/grille.js).
// Une case vide ouvre #/placer, une séance placée ouvre #/emplacement. Écriture en ligne seulement (ENF-07).

import { modifierPreparation } from '../api/preparation.js';
import { volumeSemaine_s, volumeSeance_s } from '../logique/plan.js';
import { semainesDuBloc, geometrieMonteeCharge, ZONES_CHARGE } from '../logique/montee-charge.js';
import {
  grilleDuBloc, ajouterBloc, dupliquerBloc, supprimerBloc, modifierBloc, validerBlocs, verifierPosition,
} from '../logique/blocs.js';
import { GRILLE, dispositionSemaine, heureDepuisPosition } from '../logique/grille.js';
import { echapperHtml, formaterDureeLongue } from '../logique/format.js';
import { message, boutonCrayon, boutonAnnuler, pastilleSport } from './composants.js';
import { icone, iconeSport } from './icones.js';

export const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

// Grille de la semaine d'un bloc : un lien par séance placée, un bouton + par jour (sans heure).
function grilleBloc(grille, indexBloc, allures) {
  const { blocs, sansHeure } = dispositionSemaine(grille, allures);
  const heures = Array.from({ length: GRILLE.heureFin - GRILLE.heureDebut }, (_, i) => GRILLE.heureDebut + i);
  const jours = JOURS.map((nom, i) => ({ nom, jour: i + 1 }));
  const lien = (x, contenu, classe) => `<a class="${classe} sport-${x.sport}" href="#/emplacement?bloc=${indexBloc}&n=${x.emplacement}"
    aria-label="${echapperHtml(`${JOURS[x.jour - 1]} ${x.heure ?? ''} ${x.titre}`)}" title="${echapperHtml(x.titre)}">${contenu}</a>`;
  return `<div class="grille">
      <div class="grille-ligne grille-entete"><span></span>${jours.map((j) => `<span>${echapperHtml(j.nom.slice(0, 3))}</span>`).join('')}</div>
      <div class="grille-ligne grille-sans-heure"><span class="grille-libelle">Sans heure</span>
        ${jours.map((j) => `<div class="grille-cellule">${sansHeure.filter((x) => x.jour === j.jour)
    .map((x) => lien(x, iconeSport(x.sport, 18), 'grille-puce')).join('')}
          <a class="grille-ajout" href="#/placer?bloc=${indexBloc}&jour=${j.jour}" aria-label="Ajouter une séance sans heure le ${echapperHtml(j.nom.toLowerCase())}">${icone('plus', 18)}</a></div>`).join('')}</div>
      <div class="grille-defilement"><div class="grille-corps" data-hauteur="${(GRILLE.heureFin - GRILLE.heureDebut) * GRILLE.pxParHeure}" data-bloc="${indexBloc}">
        <div class="grille-heures" aria-hidden="true">${heures.map((h) => `<span data-haut="${(h - GRILLE.heureDebut) * GRILLE.pxParHeure}">${h} h</span>`).join('')}</div>
        ${jours.map((j) => `<div class="grille-jour" data-jour="${j.jour}">${blocs.filter((b) => b.jour === j.jour).map((b) => lien(b.seance,
    `<span class="grille-bloc-visuel" data-decalage="${b.haut_px - b.toucher_haut_px}" data-hauteur-visuel="${b.hauteur_px}">
      ${iconeSport(b.seance.sport, 16)}<span class="grille-bloc-heure">${echapperHtml(b.seance.heure)}</span>
      <span class="grille-bloc-titre">${echapperHtml(b.seance.titre)}</span></span>`, 'grille-bloc')
    .replace('<a ', `<a data-haut="${b.toucher_haut_px}" data-hauteur="${b.toucher_hauteur_px}" data-colonne="${b.colonne}" data-nb="${b.nbColonnes}" `)).join('')}</div>`).join('')}
      </div></div>
    </div>`;
}

// D-54 : séances du bloc en liste (titre complet, la grille est étroite sur téléphone), du lundi au dimanche,
// par heure, les séances sans heure en tête du jour. Toucher une ligne ouvre la séance comme dans la grille.
function listeSeancesBloc(grille, indexBloc, allures) {
  if (!grille.length) return '';
  const triees = [...grille].sort((a, b) => a.jour - b.jour || (a.heure ?? '').localeCompare(b.heure ?? ''));
  return `<h3 class="sous-titre">Séances de la semaine</h3><ul class="liste-seances-bloc">${triees.map((x) => `<li>
    <a href="#/emplacement?bloc=${indexBloc}&n=${x.emplacement}">${pastilleSport(x.sport)}
      <span class="jour-seance-bloc">${echapperHtml(JOURS[x.jour - 1].slice(0, 3))}${x.heure ? ` ${echapperHtml(x.heure)}` : ''}</span>
      <span class="seance-type-titre">${echapperHtml(x.titre)}</span>
      <span class="doux">${x.sport === 'REPOS' ? '' : echapperHtml(formaterDureeLongue(volumeSeance_s(x, allures)))}</span></a></li>`).join('')}</ul>`;
}

// Classes CSS des barres (fixes : jamais construites à partir des données).
const CLASSES_ZONES = { Z1: 'barre-Z1', Z2: 'barre-Z2', Z3: 'barre-Z3', Z4: 'barre-Z4', Z5: 'barre-Z5', sans: 'barre-sans-zone' };
const PASTILLES_ZONES = { Z1: 'zone-Z1', Z2: 'zone-Z2', Z3: 'zone-Z3', Z4: 'zone-Z4', Z5: 'zone-Z5', sans: 'zone-vide' };
const LIBELLES_ZONES = { Z1: 'Z1', Z2: 'Z2', Z3: 'Z3', Z4: 'Z4', Z5: 'Z5', sans: 'Sans zone' };
const jjmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
// Durée courte pour le graphique et le tableau : "45'" ou "3h10".
const dureeCourte = (s) => {
  const m = Math.round(s / 60);
  return m < 60 ? `${m}'` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
};

// D-54 : montée en charge du bloc ouvert, semaine par semaine : barres empilées du temps par zone, courbe du volume,
// puis tableau du temps passé dans chaque zone. Sans objectif, seule la semaine de la grille est montrée.
function carteMonteeCharge({ plan, indexBloc, grille, allures, nomBloc }) {
  const semaines = semainesDuBloc({ plan, indexBloc, grille, allures });
  if (!semaines.some((s) => s.volume_s > 0)) return '';
  const largeur = 320;
  const hauteur = 170;
  const g = geometrieMonteeCharge(semaines, { largeur, hauteur, haut: 26, bas: 30 });
  const libelle = (s) => (s.type === 'COUPURE' ? 'Coupure' : `S${s.rang}`);
  const svg = `<svg class="graphique-montee" viewBox="0 0 ${largeur} ${hauteur}" role="img"
    aria-label="${echapperHtml(`Montée en charge : ${semaines.map((s) => `${libelle(s)} ${formaterDureeLongue(s.volume_s)}`).join(', ')}`)}">
    ${g.colonnes.map((c) => c.segments.map((x) => `<rect x="${c.x}" y="${x.y}" width="${c.largeur}" height="${x.hauteur}" class="${echapperHtml(CLASSES_ZONES[x.zone])}"></rect>`).join('')).join('')}
    ${semaines.length > 1 ? `<polyline class="courbe-montee" points="${g.courbe}"></polyline>` : ''}
    ${g.colonnes.map((c, i) => `<circle class="point-montee" cx="${c.point.x}" cy="${c.point.y}" r="3.5"></circle>
      <text class="etiquette-montee" x="${c.point.x}" y="${Math.max(c.point.y - 9, 11)}">${echapperHtml(dureeCourte(semaines[i].volume_s))} · ${echapperHtml(semaines[i].pct)} %</text>
      <text class="semaine-montee" x="${c.point.x}" y="${hauteur - 16}">${echapperHtml(libelle(semaines[i]))}</text>
      ${semaines[i].lundi ? `<text class="date-montee" x="${c.point.x}" y="${hauteur - 4}">${echapperHtml(jjmm(semaines[i].lundi))}</text>` : ''}`).join('')}
  </svg>`;
  const zones = ZONES_CHARGE.filter((z) => semaines.some((s) => s.zones[z] > 0));
  const tableau = `<div class="tableau-zones-defilement"><table class="tableau-zones-bloc">
    <thead><tr><th scope="col">Zone</th>${semaines.map((s) => `<th scope="col">${echapperHtml(libelle(s))}</th>`).join('')}</tr></thead>
    <tbody>${zones.map((z) => `<tr><th scope="row"><span class="pastille-zone ${PASTILLES_ZONES[z]}"></span>${LIBELLES_ZONES[z]}</th>
      ${semaines.map((s) => `<td>${s.zones[z] ? echapperHtml(dureeCourte(s.zones[z])) : '-'}</td>`).join('')}</tr>`).join('')}
      <tr class="ligne-total"><th scope="row">Total</th>${semaines.map((s) => `<td>${echapperHtml(dureeCourte(s.volume_s))}</td>`).join('')}</tr></tbody>
  </table></div>`;
  const aide = semaines.length === 1 && !semaines[0].lundi
    ? message('info', "Définis ton objectif pour voir la montée en charge semaine par semaine.")
    : '';
  return `<div class="carte"><h2>Montée en charge · ${echapperHtml(nomBloc)}</h2>${aide}${svg}${tableau}
    <p class="doux">Temps passé dans chaque zone, semaine par semaine, avec la surcharge du plan.</p></div>`;
}

// F-88 : onglets des blocs, bloc affiché (nom, semaines, dupliquer, supprimer) et sa grille.
export function sectionBlocs(preparation, allures, indexBloc, plan = []) {
  const { blocs, seances } = preparation;
  const onglets = `<nav class="onglets-vue onglets-blocs" aria-label="Blocs de la préparation">
    ${blocs.map((b, i) => `<a href="#/objectif?bloc=${i}" class="${i === indexBloc ? 'actif' : ''}" ${i === indexBloc ? 'aria-current="page"' : ''}>${echapperHtml(b.nom)}</a>`).join('')}
    <button type="button" class="ecriture" id="ajouter-bloc" aria-label="Ajouter un bloc">${icone('plus', 18)}</button></nav>`;
  if (!blocs.length) {
    return `<div class="carte"><h2>Blocs</h2>${onglets}<p class="doux">Ajoute un premier bloc, puis place tes séances dans sa semaine.</p></div>`;
  }
  const bloc = blocs[indexBloc];
  const grille = grilleDuBloc(bloc, seances);
  return `<div class="carte"><h2>Blocs</h2>${onglets}
    <form id="form-bloc" novalidate>
      <div class="ligne-crayon"><span class="etiquette-champ">Ce bloc</span>${boutonCrayon('Modifier le bloc')}</div>
      <fieldset class="champs-formulaire"><div class="deux-colonnes">
        <div class="champ"><label for="nom-bloc">Nom du bloc</label><input id="nom-bloc" maxlength="40" value="${echapperHtml(bloc.nom)}"></div>
        <div class="champ"><label for="semaines-bloc">Semaines</label><input id="semaines-bloc" inputmode="numeric" value="${echapperHtml(bloc.semaines)}"></div>
      </div></fieldset>
      <div class="erreurs" id="erreurs-bloc" aria-live="polite"></div>
      <div class="actions-bloc action-edition">
        <button type="submit" class="bouton principal" data-enregistrer>Enregistrer</button>
        <button type="button" class="bouton ecriture" id="dupliquer-bloc">Dupliquer</button>
        <button type="button" class="bouton danger ecriture" id="supprimer-bloc">Supprimer</button>
        ${boutonAnnuler()}
      </div>
    </form>
    <p class="doux">Volume de la semaine : <strong>${echapperHtml(formaterDureeLongue(volumeSemaine_s(grille, allures)))}</strong>.
      Touche une case vide pour placer une séance à cette heure. Le plan ajuste le volume du bloc pour qu'il continue de monter.</p>
    ${grilleBloc(grille, indexBloc, allures)}${listeSeancesBloc(grille, indexBloc, allures)}</div>
    ${carteMonteeCharge({ plan, indexBloc, grille, allures, nomBloc: bloc.nom })}`;
}

// Positions de la grille (CSP : pas de style dans le HTML, element.style est permis) et toucher d'une case vide.
export function brancherGrille(zone) {
  const corps = zone.querySelector('.grille-corps');
  if (!corps) return;
  corps.style.height = `${corps.dataset.hauteur}px`;
  corps.querySelectorAll('[data-haut]').forEach((el) => {
    el.style.top = `${el.dataset.haut}px`;
    if (el.dataset.hauteur) {
      el.style.height = `${el.dataset.hauteur}px`;
      el.style.left = `${(Number(el.dataset.colonne) / Number(el.dataset.nb)) * 100}%`;
      el.style.width = `${100 / Number(el.dataset.nb)}%`;
    }
  });
  // Le lien couvre la zone de toucher (44 px au moins) ; le bloc coloré garde la hauteur de la séance.
  corps.querySelectorAll('.grille-bloc-visuel').forEach((v) => {
    v.style.marginTop = `${v.dataset.decalage}px`;
    v.style.height = `${v.dataset.hauteurVisuel}px`;
  });
  corps.querySelectorAll('.grille-jour').forEach((colonne) => {
    colonne.addEventListener('click', (ev) => {
      if (ev.target !== colonne) return; // une séance a été touchée
      const y = ev.clientY - colonne.getBoundingClientRect().top;
      location.hash = `#/placer?bloc=${corps.dataset.bloc}&jour=${colonne.dataset.jour}&heure=${heureDepuisPosition(y)}`;
    });
  });
}

// Boutons de la section Blocs. recharger(texte, indexBloc) réaffiche l'écran ; echec(cible, e) affiche l'erreur.
export function brancherBlocs(zone, { blocs, indexBloc, recharger, echec }) {
  const $ = (sel) => zone.querySelector(sel);
  // Le bloc visé doit être toujours le même dans la préparation relue (revue finale I-2).
  const nom = blocs[indexBloc]?.nom;
  const surBloc = (transformer) => (b) => { verifierPosition(b, indexBloc, nom); return transformer(b); };
  const ecrire = async (transformer, texte, index, cible) => {
    try {
      await modifierPreparation((p) => ({ reglages: p.reglages, blocs: transformer(p.blocs ?? []) }));
      recharger(texte, index);
    } catch (e) { echec(cible, e); }
  };
  $('#ajouter-bloc')?.addEventListener('click', () => ecrire((b) => ajouterBloc(b, `Bloc ${b.length + 1}`), 'Bloc ajouté.', blocs.length, '#erreurs-bloc'));
  if (!blocs.length) return;
  $('#form-bloc').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const semaines = /^\d+$/.test($('#semaines-bloc').value.trim()) ? Number($('#semaines-bloc').value.trim()) : NaN;
    const modifie = modifierBloc(blocs, indexBloc, { nom: $('#nom-bloc').value.trim(), semaines });
    const erreurs = validerBlocs(modifie);
    if (Object.keys(erreurs).length) { $('#erreurs-bloc').innerHTML = message('erreur', Object.values(erreurs).join(' ')); return; }
    ecrire(surBloc((b) => modifierBloc(b, indexBloc, { nom: modifie[indexBloc].nom, semaines })), 'Bloc enregistré.', indexBloc, '#erreurs-bloc');
  });
  $('#dupliquer-bloc').addEventListener('click', () => ecrire(surBloc((b) => dupliquerBloc(b, indexBloc)), 'Bloc dupliqué : modifie sa semaine pour le rendre plus spécifique.', indexBloc + 1, '#erreurs-bloc'));
  $('#supprimer-bloc').addEventListener('click', () => {
    if (!confirm(`Supprimer le bloc "${blocs[indexBloc].nom}" ? Ses séances restent dans Mes séances.`)) return; // texte, pas du HTML
    ecrire(surBloc((b) => supprimerBloc(b, indexBloc)), 'Bloc supprimé.', Math.max(0, indexBloc - 1), '#erreurs-bloc');
  });
}
