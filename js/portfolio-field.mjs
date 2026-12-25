import { startGlyphField } from './glyph-field.mjs';
import { walkable, segmentWalkable, findWalkablePath } from './portfolio-field-routing.mjs';

const ROUTES = {
  'ai-engineer': [[.28, .62], [.31, .64], [.30, .59], [.25, .63]],
  researcher: [[.50, .49], [.55, .54], [.51, .56], [.49, .51]],
  student: [[.72, .62], [.75, .63], [.73, .69], [.72, .64]],
  writer: [[.28, .62], [.31, .64], [.30, .59], [.25, .63]],
  reader: [[.72, .62], [.75, .63], [.73, .69], [.72, .64]],
  quant: [[.28, .62], [.31, .64], [.30, .59], [.25, .63]],
  architect: [[.50, .49], [.55, .54], [.51, .56], [.49, .51]],
  investor: [[.72, .62], [.75, .63], [.73, .69], [.72, .64]],
};

function nearestWalkable(x, y, occupied = [], width = 960, height = 520) {
  x = Math.max(.06, Math.min(.94, x));
  y = Math.max(.38, Math.min(.78, y));
  const clear = (px, py) => occupied.every(([ox, oy]) => Math.abs(px - ox) * width >= 140 || Math.abs(py - oy) * height >= 200);
  if (walkable(x, y) && clear(x, y)) return [x, y];
  let best = [x, y];
  let distance = Infinity;
  for (let row = 38; row <= 78; row++) {
    for (let column = 7; column <= 93; column++) {
      const px = column / 100, py = row / 100;
      if (!walkable(px, py) || !clear(px, py)) continue;
      const d = (px - x) ** 2 + (py - y) ** 2;
      if (d < distance) { best = [px, py]; distance = d; }
    }
  }
  return best;
}

export function latestEntryFor(destination, root = document) {
  const entries = [...root.querySelectorAll('.logEntry')].filter((entry) => entry.dataset.destination === destination);
  if (!entries.length) return null;
  const newest = entries.reduce((a, b) => (b.dataset.date > a.dataset.date ? b : a));
  return {
    date: newest.querySelector('time')?.textContent.trim() || newest.dataset.date,
    title: newest.querySelector('a')?.textContent.trim() || '',
    kind: newest.dataset.kind,
  };
}

export function initPortfolioField(root = document) {
  const scene = root.querySelector('.fieldScene');
  if (!scene || scene.dataset.initialized) return;
  scene.dataset.initialized = 'true';
  scene.dataset.enhanced = 'true';
  scene.querySelector('.fieldCastChoices').hidden = false;
  scene.dataset.active = 'false';
  const world = scene.querySelector('.fieldWorld');
  const card = scene.querySelector('.fieldSelectionCard');
  const cardTitle = card.querySelector('.fieldSelectionTitle');
  const cardDescription = card.querySelector('.fieldSelectionDescription');
  const cardStatus = card.querySelector('.fieldSelectionStatus');
  const cardPortrait = card.querySelector('.fieldSelectionPortrait');
  const cardLink = card.querySelector('.fieldSelectionLink');
  const people = [...scene.querySelectorAll('.personaStation')].map((element) => ({
    element,
    x: Number(element.dataset.x),
    y: Number(element.dataset.y),
    route: ROUTES[element.dataset.persona],
    waypoint: 1,
    detour: null,
    restUntil: 0,
  }));
  const activePeople = () => people.filter(person => person.element.dataset.casts.split(' ').includes(scene.dataset.cast));
  let selected = null;
  let inViewport = false;
  let frame = 0;
  let lastFrame = 0;
  let pointer = null;
  let ignoreNextClick = false;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = window.matchMedia('(max-width: 899px)');

  function position(person, x, y) {
    person.x = x; person.y = y;
    person.element.dataset.x = x.toFixed(3);
    person.element.dataset.y = y.toFixed(3);
    person.element.style.setProperty('--x', x.toFixed(4));
    person.element.style.setProperty('--y', y.toFixed(4));
    person.element.style.setProperty('--depth', String(2 + Math.round(y * 10)));
  }

  function select(person) {
    selected = person;
    document.body.classList.add('fieldSelectionOpen');
    for (const candidate of people) {
      candidate.element.setAttribute('aria-expanded', String(candidate === person));
      if (candidate === person) candidate.element.classList.remove('is-walking');
    }
    cardTitle.textContent = person.element.querySelector('.personaRole').textContent;
    if (cardPortrait) cardPortrait.src = person.element.querySelector('.personaStill').getAttribute('src');
    cardDescription.textContent = person.element.querySelector('.personaDescription').textContent;
    const latest = latestEntryFor(person.element.getAttribute('href'), root);
    cardStatus.hidden = !(latest && latest.title);
    cardStatus.textContent = cardStatus.hidden ? '' : `Latest: ${latest.title}, added ${latest.date}`;
    cardLink.href = person.element.getAttribute('href');
    cardLink.firstChild.textContent = 'Open ' + person.element.dataset.destinationLabel + ' ';
    card.hidden = false;
    // On phones the card sits below the character list: bring it into view.
    if (matchMedia('(max-width: 899px)').matches) card.scrollIntoView({ block: 'nearest' });
  }

  function deselect() {
    selected = null;
    document.body.classList.remove('fieldSelectionOpen');
    card.hidden = true;
    for (const person of people) person.element.setAttribute('aria-expanded', 'false');
  }

  function animate(now) {
    frame = 0;
    if (scene.dataset.active !== 'true') return;
    const seconds = Math.min((now - (lastFrame || now)) / 1000, .05);
    lastFrame = now;
    for (const person of activePeople()) {
      if (person === selected || pointer?.person === person) continue;
      const goal = person.route[person.waypoint];
      if (!person.detour && !segmentWalkable([person.x, person.y], goal)) {
        person.detour = findWalkablePath([person.x, person.y], goal);
        if (!person.detour.length) { person.waypoint = (person.waypoint + 1) % person.route.length; person.detour = null; continue; }
      }
      const [tx, ty] = person.detour?.[0] || goal;
      const distance = Math.hypot(tx - person.x, ty - person.y);
      if (distance < .004) {
        if (person.detour?.length) {
          person.detour.shift();
          if (!person.detour.length) person.detour = null;
          continue;
        }
        person.element.classList.remove('is-walking');
        if (!person.restUntil) person.restUntil = now + 700;
        if (now >= person.restUntil) {
          person.waypoint = (person.waypoint + 1) % person.route.length;
          person.restUntil = 0;
        }
      } else {
        const step = Math.min(distance, .030 * seconds);
        const nx = person.x + (tx - person.x) / distance * step;
        const ny = person.y + (ty - person.y) / distance * step;
        const bounds = world.getBoundingClientRect();
        const tooClose = activePeople().some(other => other !== person && Math.abs(nx - other.x) * bounds.width < 124 && Math.abs(ny - other.y) * bounds.height < 142);
        if (!walkable(nx, ny) || tooClose) {
          person.element.classList.remove('is-walking');
          if (!person.restUntil) person.restUntil = now + 700;
          if (now >= person.restUntil) { person.waypoint = (person.waypoint + 1) % person.route.length; person.detour = null; person.restUntil = 0; }
        } else {
          position(person, nx, ny);
          person.element.classList.add('is-walking');
        }
      }
    }
    frame = requestAnimationFrame(animate);
  }

  function updateActivity() {
    const active = inViewport && !document.hidden && !reduced.matches && !narrow.matches;
    scene.dataset.active = String(active);
    if (!active) {
      cancelAnimationFrame(frame);
      frame = 0;
      lastFrame = 0;
      people.forEach(person => person.element.classList.remove('is-walking'));
    } else if (!frame) frame = requestAnimationFrame(animate);
  }

  for (const button of scene.querySelectorAll('[data-season-choice]')) {
    button.addEventListener('click', () => {
      scene.dataset.season = button.dataset.seasonChoice;
      for (const choice of scene.querySelectorAll('[data-season-choice]')) {
        choice.setAttribute('aria-pressed', String(choice === button));
      }
    });
  }

  for (const button of scene.querySelectorAll('[data-cast-choice]')) {
    button.addEventListener('click', () => {
      if (scene.dataset.cast === button.dataset.castChoice) return;
      deselect();
      scene.dataset.cast = button.dataset.castChoice;
      const incoming = activePeople();
      const bounds = world.getBoundingClientRect();
      const occupied = [];
      const shared = incoming.find(person => !person.element.hidden);
      for (const person of shared ? [shared, ...incoming.filter(candidate => candidate !== shared)] : incoming) {
        const [x, y] = nearestWalkable(person.x, person.y, occupied, bounds.width, bounds.height);
        if (x !== person.x || y !== person.y) {
          position(person, x, y);
          person.detour = null;
        }
        occupied.push([person.x, person.y]);
      }
      for (const person of people) {
        person.element.hidden = !incoming.includes(person);
        person.element.classList.remove('is-walking');
      }
      for (const choice of scene.querySelectorAll('[data-cast-choice]')) {
        choice.setAttribute('aria-pressed', String(choice === button));
      }
      lastFrame = 0;
    });
  }

  for (const person of people) {
    const link = person.element;
    link.querySelector('.personaAnimated').hidden = false;
    link.draggable = false;
    link.querySelector('.personaStill').draggable = false;
    link.addEventListener('dragstart', event => event.preventDefault());
    link.addEventListener('pointerdown', event => {
      if (narrow.matches || event.button !== 0) return;
      pointer = { person, x: event.clientX, y: event.clientY, dragging: false };
      link.setPointerCapture(event.pointerId);
      select(person);
    });
    link.addEventListener('pointermove', event => {
      if (!pointer || pointer.person !== person) return;
      if (!pointer.dragging && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 6) return;
      pointer.dragging = true;
      link.classList.add('is-dragging');
      const bounds = world.getBoundingClientRect();
      const [x, y] = nearestWalkable((event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height, activePeople().filter(other => other !== person).map(other => [other.x, other.y]), bounds.width, bounds.height);
      person.detour = null;
      position(person, x, y);
    });
    link.addEventListener('pointerup', event => {
      if (!pointer || pointer.person !== person) return;
      ignoreNextClick = pointer.dragging;
      link.classList.remove('is-dragging');
      if (link.hasPointerCapture(event.pointerId)) link.releasePointerCapture(event.pointerId);
      pointer = null;
    });
    link.addEventListener('pointercancel', () => { link.classList.remove('is-dragging'); pointer = null; });
    link.addEventListener('click', event => {
      event.preventDefault();
      if (ignoreNextClick) { ignoreNextClick = false; return; }
      select(person);
    });
  }

  world.addEventListener('click', event => {
    if (!event.target.closest('.personaStation')) deselect();
  });
  card.querySelector('.fieldSelectionClose').addEventListener('click', () => {
    const previous = selected;
    deselect();
    previous?.element.focus();
  });
  cardLink.addEventListener('click', () => {
    deselect();
  });
  scene.addEventListener('keydown', event => {
    // A character is a link that behaves like a button, so Space opens it as Enter does.
    if (event.key === ' ' && event.target.closest?.('.personaStation')) {
      event.preventDefault();
      event.target.closest('.personaStation').click();
      return;
    }
    if (event.key === 'Escape' && selected) {
      const previous = selected;
      deselect();
      previous.element.focus();
    }
  });

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      inViewport = entry.isIntersecting;
      updateActivity();
    }, { threshold: 0 });
    observer.observe(scene);
  } else inViewport = true;
  document.addEventListener('visibilitychange', updateActivity);
  reduced.addEventListener('change', updateActivity);
  narrow.addEventListener('change', updateActivity);
  updateActivity();
}

initPortfolioField();
const intro = document.querySelector('.fieldIntro');
if (intro) {
  const canvas = document.createElement('canvas');
  canvas.className = 'glyphField glyphField--hero';
  canvas.setAttribute('aria-hidden', 'true');
  intro.prepend(canvas);
  const field = startGlyphField(canvas, intro, intro, { ambientCount: 19, quiet: true });
  document.querySelector('[data-theme-toggle]')?.addEventListener('click', () => requestAnimationFrame(() => field?.redraw()));
}
