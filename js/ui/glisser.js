// Glisser un élément au doigt ou à la souris (D-59, F-167) : blocs du plan, séances de la semaine type et de l'agenda.
// Souris : dès 6 px de mouvement. Doigt : appui maintenu (delai ms) pour ne pas gêner le défilement de la page ;
// delai 0 pour une poignée réservée à cet usage (CSS touch-action: none).

const BORD = 80; // px du bord de l'écran où la page défile toute seule pendant le glissement

// bas() : hauteur en px occupée en bas de l'écran par des zones où lâcher (F-167), sans défilement au-dessus d'elles.
// surDebut(ev), surBouge({ x, y }) (position dans la fenêtre), surFin({ x, y, annule }).
export function brancherGlisser(element, { delai = 350, actif = () => true, bas = () => 0, surDebut, surBouge, surFin }) {
  let depart = null; // { x, y, id, souris }
  let enCours = false;
  let minuterie = null;
  let image = null;
  let position = { x: 0, y: 0 };

  const demarrer = () => {
    if (!element.isConnected) { depart = null; return; } // écran redessiné pendant l'appui
    enCours = true;
    element.setPointerCapture?.(depart.id);
    document.body.classList.add('glissement');
    surDebut?.();
    surBouge?.(position);
    image = requestAnimationFrame(defiler);
  };
  // Défilement automatique près du haut et du bas de l'écran.
  const defiler = () => {
    if (!enCours) return;
    if (!element.isConnected) { terminer(true); return; }
    const limite = window.innerHeight - bas();
    const versLeBas = position.y > limite ? 0 : Math.max(0, position.y - (limite - BORD));
    const vitesse = position.y < BORD ? position.y - BORD : versLeBas;
    if (vitesse) { window.scrollBy(0, vitesse / 6); surBouge?.(position); }
    image = requestAnimationFrame(defiler);
  };
  const terminer = (annule) => {
    clearTimeout(minuterie);
    cancelAnimationFrame(image);
    const fini = enCours;
    enCours = false;
    depart = null;
    document.body.classList.remove('glissement');
    if (!fini) return;
    // Le clic qui suit le relâchement ne doit pas ouvrir la séance.
    const bloquer = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
    window.addEventListener('click', bloquer, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', bloquer, { capture: true }), 50);
    surFin?.({ ...position, annule });
  };

  element.addEventListener('pointerdown', (ev) => {
    if (depart || ev.button !== 0 || !actif()) return;
    depart = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, souris: ev.pointerType === 'mouse' };
    position = { x: ev.clientX, y: ev.clientY };
    if (depart.souris) return;
    if (delai) minuterie = setTimeout(demarrer, delai);
    else demarrer(); // poignée : tout de suite, un geste vif ne doit pas être pris pour un défilement
  });
  element.addEventListener('pointermove', (ev) => {
    if (!depart || ev.pointerId !== depart.id) return;
    position = { x: ev.clientX, y: ev.clientY };
    if (enCours) { surBouge?.(position); return; }
    const distance = Math.hypot(ev.clientX - depart.x, ev.clientY - depart.y);
    if (depart.souris && distance > 6) demarrer();
    else if (!depart.souris && distance > 10) terminer(true); // le doigt fait défiler la page
  });
  element.addEventListener('pointerup', (ev) => { if (ev.pointerId === depart?.id) terminer(false); });
  element.addEventListener('pointercancel', (ev) => { if (ev.pointerId === depart?.id) terminer(true); });
  element.addEventListener('touchmove', (ev) => { if (enCours) ev.preventDefault(); }, { passive: false });
  element.addEventListener('contextmenu', (ev) => { if (depart && !depart.souris) ev.preventDefault(); });
  element.addEventListener('dragstart', (ev) => ev.preventDefault());
}
