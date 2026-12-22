// Écran E-09, carte "Mon plan" (F-84, F-88, D-59) : le plan entier d'un coup d'oeil (temps par sport, semaine par
// semaine) et la liste des blocs : les ouvrir, les déplacer (poignée), les supprimer, en ajouter.
// Écriture en ligne seulement (ENF-07).

import { modifierPreparation } from '../api/preparation.js';
import { ajouterBloc, deplacerBloc, supprimerBloc, verifierPosition } from '../logique/blocs.js';
import { ORDRE_SPORTS, formaterTemps } from '../logique/progression.js';
import { geometriePlan } from '../logique/montee-charge.js';
import { sport } from '../logique/sports.js';
import { echapperHtml } from '../logique/format.js';
import { icone } from './icones.js';
import { brancherGlisser } from './glisser.js';

const jjmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const temps = (s) => formaterTemps(s / 60);
const TYPES = { HAUSSE: 'travail', COUPURE: 'coupure', AFFUTAGE: 'affûtage', COURSE: 'course' };

function graphique(vue, indexBloc, aujourdhui) {
  const sports = ORDRE_SPORTS.filter((s) => vue.semaines.some((x) => x.cibles[s] > 0));
  if (!sports.length) return '';
  const largeur = 340;
  const hauteur = 156;
  const bas = 22;
  const g = geometriePlan(vue.semaines, sports, { largeur, hauteur, bas });
  const enCours = vue.semaines.findIndex((s, i) => s.lundi && s.lundi <= aujourdhui && (vue.semaines[i + 1]?.lundi ?? '9999') > aujourdhui);
  return `<svg class="graphique-plan" viewBox="0 0 ${largeur} ${hauteur}" role="img" aria-label="Temps prévu par semaine et par sport, sur tout le plan">
    <line class="repere-plan" x1="24" x2="${largeur}" y1="${g.y_max}" y2="${g.y_max}"></line>
    <line class="repere-plan" x1="24" x2="${largeur}" y1="${hauteur - bas}" y2="${hauteur - bas}"></line>
    <text class="axe-plan" x="0" y="${g.y_max + 4}">${echapperHtml(temps(g.max_s))}</text>
    ${g.colonnes.map((c, i) => {
    const s = vue.semaines[i];
    const detail = `Semaine ${s.numero}${s.lundi ? ` (${jjmm(s.lundi)})` : ''}, ${TYPES[s.type]} : ${temps(s.total_s)} ; ${sports.filter((x) => s.cibles[x] > 0).map((x) => `${sport(x).libelle} ${temps(s.cibles[x])}`).join(', ')}`;
    return `<g class="${s.type === 'HAUSSE' ? '' : 'semaine-legere'}"><title>${echapperHtml(detail)}</title>
      ${c.segments.map((x) => `<rect class="sport-${x.sport}" x="${c.x}" y="${x.y}" width="${c.largeur}" height="${x.hauteur}"></rect>`).join('')}
      <rect class="zone-survol" x="${c.x - 1}" y="0" width="${c.largeur + 2}" height="${hauteur - bas}"></rect></g>
      ${i === enCours ? `<path class="repere-semaine" d="M${c.x + c.largeur / 2 - 4} 2h8l-4 6z"></path>` : ''}`;
  }).join('')}
    ${g.groupes.map((x) => `<line class="trait-bloc${x.bloc === indexBloc ? ' actif' : ''}" x1="${x.x + 1}" x2="${x.x + x.largeur - 1}" y1="${hauteur - bas + 4}" y2="${hauteur - bas + 4}"></line>
      <text class="numero-bloc${x.bloc === indexBloc ? ' actif' : ''}" x="${x.x + x.largeur / 2}" y="${hauteur - 4}">${x.bloc === null ? 'Aff.' : x.bloc + 1}</text>`).join('')}
  </svg>
  <div class="legende-sports">${sports.map((s) => `<span class="sport-${s}">${echapperHtml(sport(s).libelle)}</span>`).join('')}</div>`;
}

function ligneBloc(b, i, indexBloc) {
  const semaines = `${b.travail} sem.${b.coupures ? ` + ${b.coupures} de coupure` : ''}`;
  const montee = b.premiere_s === b.derniere_s ? temps(b.premiere_s) : `${temps(b.premiere_s)} à ${temps(b.derniere_s)}`;
  return `<li class="ligne-bloc${i === indexBloc ? ' actif' : ''}" data-rang="${i}">
    <button type="button" class="poignee ecriture" aria-label="${echapperHtml(`Déplacer le bloc ${b.nom} (glisser, ou flèches haut et bas du clavier)`)}">${icone('poignee', 20)}</button>
    <a href="#/objectif?bloc=${i}&voir=bloc" ${i === indexBloc ? 'aria-current="true"' : ''}><span class="rang-bloc">${i + 1}</span>
      <span class="texte-bloc"><strong>${echapperHtml(b.nom)}</strong>
        <span class="doux">${echapperHtml(semaines)}${b.debut ? ` · ${jjmm(b.debut)} au ${jjmm(b.fin)}` : ''}</span></span>
      <span class="montee-bloc">${echapperHtml(montee)}</span></a>
    <button type="button" class="retirer ecriture" data-supprimer="${i}" aria-label="${echapperHtml(`Supprimer le bloc ${b.nom}`)}">${icone('fermer', 18)}</button></li>`;
}

// semainesLibres : semaines entre lundi prochain et le début du plan. messageHtml : résultat de la dernière écriture.
export function sectionPlan({ vue, indexBloc, semainesLibres = 0, aujourdhui, messageHtml = '', sansCourse = false }) {
  const nb = vue.semaines.length;
  const infos = [];
  if (vue.semaines[0]?.lundi && vue.blocs.length) {
    infos.push(`${nb} semaine${nb > 1 ? 's' : ''}, du ${jjmm(vue.semaines[0].lundi)} ${sansCourse ? 'à la fin du programme' : 'à la course, affûtage compris'}.`);
    if (semainesLibres > 0) infos.push(`Il reste ${semainesLibres} semaine${semainesLibres > 1 ? 's' : ''} libre${semainesLibres > 1 ? 's' : ''} avant : tu peux ajouter un bloc ou en allonger un.`);
  }
  return `<div class="carte" id="carte-plan"><h2>Mon plan</h2>
    ${vue.blocs.length ? `${graphique(vue, indexBloc, aujourdhui)}${infos.length ? `<p class="doux">${echapperHtml(infos.join(' '))}</p>` : ''}
    <ul class="liste-blocs">${vue.blocs.map((b, i) => ligneBloc(b, i, indexBloc)).join('')}</ul>`
    : '<p class="doux">Un bloc, c\'est par exemple 3 semaines de travail puis 1 semaine de coupure. Ajoute le premier.</p>'}
    <div id="resultat-plan" aria-live="polite">${messageHtml}</div>
    <button type="button" class="bouton ecriture bouton-ajout" id="ajouter-bloc">${icone('plus', 18)} Ajouter un bloc</button>
    <a class="bouton bouton-ajout" href="#/importer-plan">Importer un plan fait avec Claude</a></div>`;
}

// recharger(texte, indexBloc, zone du message) réaffiche l'écran ; echec(cible, e) affiche l'erreur.
export function brancherPlan(zone, { blocs, indexBloc, recharger, echec }) {
  const carte = zone.querySelector('#carte-plan');
  const ecrire = async (transformer, texte, index, ou = 'plan') => {
    try {
      await modifierPreparation((p) => ({ reglages: p.reglages, blocs: transformer(p.blocs ?? []) }));
      recharger(texte, index, ou);
      return true;
    } catch (e) { echec('#resultat-plan', e); return false; }
  };
  carte.querySelector('#ajouter-bloc').addEventListener('click', () => ecrire(
    (b) => ajouterBloc(b, `Bloc ${b.length + 1}`), 'Bloc ajouté : choisis sa durée et ses temps, puis place tes séances.', blocs.length, 'bloc',
  ));
  // Le bloc ouvert reste ouvert, même si son rang change.
  const suivre = (de, vers) => {
    if (indexBloc === de) return vers;
    if (de < indexBloc && vers >= indexBloc) return indexBloc - 1;
    return de > indexBloc && vers <= indexBloc ? indexBloc + 1 : indexBloc;
  };
  const deplacer = (de, vers) => ecrire((b) => {
    verifierPosition(b, de, blocs[de].nom);
    verifierPosition(b, vers, blocs[vers].nom);
    return deplacerBloc(b, de, vers);
  }, "Bloc déplacé. Renvoie le plan pour mettre ton calendrier à jour.", suivre(de, vers));

  carte.querySelectorAll('[data-supprimer]').forEach((bouton) => bouton.addEventListener('click', () => {
    const i = Number(bouton.dataset.supprimer);
    if (!confirm(`Supprimer le bloc "${blocs[i].nom}" ? Ses séances restent dans Mes séances.`)) return; // texte, pas du HTML
    ecrire((b) => { verifierPosition(b, i, blocs[i].nom); return supprimerBloc(b, i); },
      'Bloc supprimé. Renvoie le plan pour mettre ton calendrier à jour.', Math.max(0, i < indexBloc || indexBloc === blocs.length - 1 ? indexBloc - 1 : indexBloc));
  }));

  const lignes = [...carte.querySelectorAll('.ligne-bloc')];
  lignes.forEach((ligne, de) => {
    // Bloc déjà ouvert : l'adresse ne change pas, on descend seulement jusqu'à lui.
    ligne.querySelector('a').addEventListener('click', (ev) => {
      if (de !== indexBloc) return;
      ev.preventDefault();
      zone.querySelector('#carte-bloc')?.scrollIntoView({ block: 'start' });
    });
    const poignee = ligne.querySelector('.poignee');
    poignee.addEventListener('keydown', (ev) => {
      const vers = de + ({ ArrowUp: -1, ArrowDown: 1 }[ev.key] ?? 0);
      if (vers === de || vers < 0 || vers >= lignes.length) return;
      ev.preventDefault();
      deplacer(de, vers);
    });
    let vers = de;
    let centres = [];
    let prise = 0;
    const placer = (decalages) => lignes.forEach((l, i) => { l.style.transform = decalages[i] ? `translateY(${decalages[i]}px)` : ''; });
    brancherGlisser(poignee, {
      delai: 0,
      actif: () => navigator.onLine && lignes.length > 1,
      surDebut: () => {
        placer([]);
        centres = lignes.map((l) => { const r = l.getBoundingClientRect(); return { y: r.top + window.scrollY + r.height / 2, h: r.height }; });
        prise = null;
        ligne.classList.add('tenue');
      },
      surBouge: ({ y }) => {
        const page = y + window.scrollY;
        prise ??= page - centres[de].y;
        const centre = page - prise;
        vers = centres.reduce((m, c, i) => (Math.abs(c.y - centre) < Math.abs(centres[m].y - centre) ? i : m), de);
        placer(lignes.map((_, i) => {
          if (i === de) return centre - centres[de].y;
          if (i > de && i <= vers) return -centres[de].h;
          return i < de && i >= vers ? centres[de].h : 0;
        }));
      },
      surFin: async ({ annule }) => {
        ligne.classList.remove('tenue');
        if (annule || vers === de || !(await deplacer(de, vers))) placer([]);
      },
    });
  });
}
