// Répartition d'un plan dans les semaines réelles (F-135, F-136) : où tombe chaque séance, semaine par semaine, à côté des
// créneaux occupés de Mes disponibilités, et placement automatique sur les créneaux libres. Fonctions pures.

import { ajouterJours, lundiDe, joursEntre } from './dates.js';
import { grillesDuPlan, limiteDuPlan, grilleDuBloc, modifierSemaine } from './blocs.js';
import { lundiSuivant, surchargerSeance, dureeOccupee_s } from './plan.js';
import { occupationsDuJour, conflits, creneauxLibres, fusionnerOccupations, aDesDisponibilites } from './disponibilites.js';

const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const enHeure = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const JOURNEE = { debut: '06:00', fin: '22:00' }; // une séance n'est jamais placée d'office en dehors
const dureeMin = (s) => Math.ceil((s.duree_s || 3600) / 60); // 1 h si la durée est inconnue, comme conflits()

// Créneaux libres d'un jour assez longs pour une séance.
export function creneauxPour(disponibilites, date, duree_s, autres = []) {
  return creneauxLibres([...occupationsDuJour(disponibilites, date), ...autres].sort((a, b) => a.debut.localeCompare(b.debut)),
    { ...JOURNEE, minimum: dureeMin({ duree_s }) });
}

// Semaines du plan à partir de lundi prochain (les précédentes ne sont plus envoyées, F-85) :
// [{ numero, type, bloc, nomBloc, lundi, total_s, seances: [{ emplacement, jour, date, heure, titre, sport, duree_s, retiree,
//    prevu, genes, sansPlace }] }]. prevu : jour et heure demandés au départ (reference : blocs d'origine) si la séance n'y est
// plus, sinon null ; genes : créneaux occupés chevauchés ; sansPlace : séance sans heure, aucun créneau libre assez long ce jour-là.
export function repartition({ seances, blocs, reference = blocs, reglages, dateCourse, allures = {}, disponibilites, aujourdhui }) {
  const limite = limiteDuPlan(reglages, dateCourse);
  const occupe = aDesDisponibilites(disponibilites);
  return grillesDuPlan({ seances, blocs, reglages, dateCourse, allures }).filter((s) => s.lundi >= lundiSuivant(aujourdhui))
    .map(({ grille, pctGrille, numero, type, bloc, nomBloc, lundi }) => {
      const liste = grille.map(({ semaines, ...x }) => {
        const s = { ...surchargerSeance(x, pctGrille), ...(semaines?.[lundi] ?? {}) };
        const date = ajouterJours(lundi, s.jour - 1);
        const origine = reference[bloc]?.emplacements[s.emplacement] ?? s;
        const duree_s = dureeOccupee_s(s, allures);
        const actif = occupe && s.sport !== 'REPOS' && !s.retiree;
        return {
          emplacement: s.emplacement, jour: s.jour, date, heure: s.heure ?? null, titre: s.titre, sport: s.sport, duree_s,
          retiree: Boolean(s.retiree),
          prevu: origine.jour !== s.jour || (origine.heure && origine.heure !== s.heure) ? { jour: origine.jour, heure: origine.heure ?? null } : null,
          genes: actif ? conflits(s.heure, duree_s, occupationsDuJour(disponibilites, date)).map((o) => o.titre) : [],
          sansPlace: actif && !s.heure && !creneauxPour(disponibilites, date, duree_s).length,
        };
      }).filter((s) => s.date < limite)
        .sort((a, b) => a.jour - b.jour || (a.heure ?? '').localeCompare(b.heure ?? '') || a.emplacement - b.emplacement);
      return { numero, type, bloc, nomBloc, lundi, total_s: liste.reduce((t, s) => t + (s.retiree ? 0 : s.duree_s), 0), seances: liste };
    });
}

// Compte des séances déplacées et des séances encore gênées.
export function bilanRepartition(semaines) {
  const actives = semaines.flatMap((s) => s.seances).filter((s) => !s.retiree);
  return {
    total: actives.filter((s) => s.sport !== 'REPOS').length,
    deplacees: actives.filter((s) => s.prevu).length,
    genees: actives.filter((s) => s.genes.length || s.sansPlace).length,
  };
}

// --- Placement automatique (F-135) ---

// Séances à garder collées, dans l'ordre (enchaînement) : heures qui se suivent à 30 min près, ou vélo puis course le même
// jour, tous deux sans heure. Renvoie des listes de rangs d'emplacement ; une séance seule forme sa propre liste.
export function enchainements(grille, allures = {}) {
  const tri = grille.filter((s) => s.sport !== 'REPOS')
    .sort((a, b) => a.jour - b.jour || (a.heure ?? '').localeCompare(b.heure ?? '') || a.emplacement - b.emplacement);
  const paquets = [];
  let avant = null;
  for (const s of tri) {
    const suite = avant && avant.jour === s.jour && (avant.heure && s.heure
      ? Math.abs(minutes(s.heure) - minutes(avant.heure) - dureeMin({ duree_s: dureeOccupee_s(avant, allures) })) <= 30
      : !avant.heure && !s.heure && avant.sport === 'VELO' && s.sport === 'CAP');
    if (suite) paquets.at(-1).push(s.emplacement);
    else paquets.push([s.emplacement]);
    avant = s;
  }
  return paquets;
}

// Début possible dans un créneau libre, le plus proche de l'heure voulue, au quart d'heure quand ça tient.
function debutDans(libre, duree, voulu) {
  const premier = minutes(libre.debut);
  const dernier = minutes(libre.fin) - duree;
  const ideal = Math.min(Math.max(voulu, premier), dernier);
  return [Math.round(ideal / 15) * 15, Math.ceil(ideal / 15) * 15, Math.floor(ideal / 15) * 15].find((d) => d >= premier && d <= dernier) ?? ideal;
}

// Une semaine : { places: Map(emplacement -> { jour, heure }), sansPlace }. Une séance qui a une heure et ne gêne rien ne
// bouge pas. Les autres vont au créneau libre le moins éloigné de ce qui était prévu : même jour d'abord, puis un jour voisin,
// de préférence sans autre séance ni repos. habitudes : place trouvée les semaines d'avant, reprise si possible.
function placerSemaine({ seances, paquets, lundi, limite, disponibilites, habitudes }) {
  const places = new Map();
  const pris = {}; // séances du plan déjà placées, par jour
  const jourDe = (e) => seances.find((s) => s.emplacement === e)?.jour;
  const poser = (p, jour, debut) => {
    p.seances.forEach((s, i) => {
      const heure = enHeure(debut + p.decalages[i]);
      places.set(s.emplacement, { jour, heure });
      (pris[jour] ??= []).push({ debut: heure, fin: enHeure(Math.min(1440, minutes(heure) + dureeMin(s))), titre: s.titre });
    });
  };
  const occupations = (jour) => occupationsDuJour(disponibilites, ajouterJours(lundi, jour - 1));

  const aPlacer = [];
  for (const rangs of paquets) {
    const siennes = rangs.map((e) => seances.find((s) => s.emplacement === e)).filter(Boolean);
    // Séances d'un enchaînement séparées à la main cette semaine-là : chacune pour soi.
    const separees = siennes.some((s) => s.jour !== siennes[0].jour || Boolean(s.heure) !== Boolean(siennes[0].heure) || (s.heure ?? '') < (siennes[0].heure ?? ''));
    for (const groupe of separees ? siennes.map((s) => [s]) : siennes.length ? [siennes] : []) {
      const depart = groupe[0].heure ? minutes(groupe[0].heure) : null;
      const decalages = [];
      let fin = 0;
      for (const s of groupe) { // une séance allongée repousse la suivante
        const d = depart === null ? fin : Math.max(fin, minutes(s.heure) - depart);
        decalages.push(d);
        fin = d + dureeMin(s);
      }
      const p = { seances: groupe, decalages, duree: fin, jour: groupe[0].jour, depart };
      const libre = depart !== null && !groupe.some((s, i) => conflits(enHeure(depart + decalages[i]), dureeMin(s) * 60, occupations(p.jour)).length);
      if (libre) poser(p, p.jour, depart);
      else aPlacer.push(p);
    }
  }

  let sansPlace = 0;
  for (const p of aPlacer.sort((a, b) => b.duree - a.duree)) {
    const cle = p.seances.map((s) => s.emplacement).join();
    const siens = new Set(p.seances.map((s) => s.emplacement));
    let meilleur = null;
    for (let jour = 1; jour <= 7; jour += 1) {
      const date = ajouterJours(lundi, jour - 1);
      if (date >= limite) continue;
      const autres = seances.filter((s) => !siens.has(s.emplacement) && (places.get(s.emplacement)?.jour ?? jourDe(s.emplacement)) === jour);
      const voulu = p.depart ?? (jour >= 6 ? 600 : 1080); // sans heure : 10 h le week-end, 18 h en semaine
      for (const libre of creneauxPour(disponibilites, date, p.duree * 60, pris[jour])) {
        const debut = debutDans(libre, p.duree, voulu);
        // Coût en heures d'écart.
        let cout = Math.abs(debut - voulu) / 60 + 4 * Math.abs(jour - p.jour);
        if (jour !== p.jour) cout += autres.some((s) => s.sport === 'REPOS') ? 8 : autres.length ? 3 : 0;
        if (debut < 420) cout += 1.5; // avant 7 h
        if (habitudes.get(cle) === `${jour} ${debut}`) cout -= 1.5;
        if (!meilleur || cout < meilleur.cout) meilleur = { cout, jour, debut };
      }
    }
    if (!meilleur) { sansPlace += p.seances.length; continue; } // aucun créneau assez long : la séance reste où elle est
    habitudes.set(cle, `${meilleur.jour} ${meilleur.debut}`);
    poser(p, meilleur.jour, meilleur.debut);
  }
  return { places, sansPlace };
}

// Plan placé sur les créneaux libres, à partir de lundi prochain : { blocs, sansPlace }. L'horaire le plus fréquent d'une séance
// devient celui de sa semaine type ; seules les semaines différentes gardent un horaire à part. Sans disponibilités
// enregistrées, rien ne change.
export function placerSurCreneauxLibres({ seances, blocs, reglages, dateCourse, allures = {}, disponibilites, aujourdhui }) {
  if (!aDesDisponibilites(disponibilites)) return { blocs, sansPlace: 0 };
  const limite = limiteDuPlan(reglages, dateCourse);
  const visibles = new Map(repartition({ seances, blocs, reglages, dateCourse, allures, disponibilites, aujourdhui }).map((s) => [s.lundi, s]));
  const toutes = grillesDuPlan({ seances, blocs, reglages, dateCourse, allures });
  const paquets = blocs.map((b) => enchainements(grilleDuBloc(b, seances), allures));
  const habitudes = blocs.map(() => new Map());
  const places = new Map(); // lundi -> Map(emplacement -> place)
  let sansPlace = 0;
  for (const { lundi, bloc, seances: liste } of visibles.values()) {
    const r = placerSemaine({ seances: liste.filter((s) => !s.retiree), paquets: paquets[bloc], lundi, limite, disponibilites, habitudes: habitudes[bloc] });
    places.set(lundi, r.places);
    sansPlace += r.sansPlace;
  }

  let resultat = structuredClone(blocs);
  blocs.forEach((b, i) => {
    const lundis = toutes.filter((s) => s.bloc === i).map((s) => s.lundi);
    b.emplacements.forEach((e, n) => {
      const type = { jour: e.jour, heure: e.heure ?? null };
      const voulues = lundis.map((l) => [l, places.get(l)?.get(n) ?? e.semaines?.[l] ?? type]);
      const compte = new Map([[JSON.stringify(type), 0]]); // à égalité, la semaine type ne change pas
      for (const [l, p] of voulues) {
        if (p.retiree || !visibles.has(l)) continue;
        const cle = JSON.stringify({ jour: p.jour, heure: p.heure });
        compte.set(cle, (compte.get(cle) ?? 0) + 1);
      }
      const frequente = JSON.parse([...compte].reduce((m, c) => (c[1] > m[1] ? c : m))[0]);
      const { semaines, ...reste } = resultat[i].emplacements[n];
      resultat[i].emplacements[n] = { ...reste, ...frequente };
      for (const [l, p] of voulues) {
        // Jour de la course et après : la séance n'existe pas cette semaine-là, inutile de garder un horaire à part.
        const horsPlan = [p, frequente].every((x) => x.jour && ajouterJours(l, x.jour - 1) >= limite);
        resultat = modifierSemaine(resultat, i, n, l, horsPlan ? null : p);
      }
    });
  });
  return { blocs: resultat, sansPlace };
}

// --- Créneaux occupés pour la consigne donnée à Claude (F-135) ---

const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

// Heures occupées, sans les noms des cours ni du travail, les semaines identiques réunies : une ligne par emploi du temps
// différent. '' si rien n'est occupé.
export function resumeOccupations(disponibilites, du, nbSemaines) {
  const groupes = new Map();
  for (let i = 0; i < nbSemaines; i += 1) {
    const lundi = ajouterJours(lundiDe(du), 7 * i);
    const texte = JOURS.map((nom, j) => {
      const heures = fusionnerOccupations(occupationsDuJour(disponibilites, ajouterJours(lundi, j))).map((o) => `${o.debut}-${o.fin}`);
      return heures.length ? `${nom} ${heures.join(' et ')}` : null;
    }).filter(Boolean).join(', ') || 'rien';
    groupes.set(texte, [...(groupes.get(texte) ?? []), lundi]);
  }
  if (![...groupes.keys()].some((t) => t !== 'rien')) return '';
  return [...groupes].map(([texte, lundis]) => `- ${groupes.size === 1 ? 'toutes les semaines' : `semaine${lundis.length > 1 ? 's' : ''} du ${lundis.join(', ')}`} : ${texte}`).join('\n');
}

export const semainesJusqua = (du, date) => Math.max(1, Math.floor(joursEntre(lundiDe(du), date) / 7) + 1);
