// The homepage demo: a replay on made-up data, with no model behind it. The HTML already shows the paused
// state, so the page still reads if this file never loads; this script takes it over and answers the buttons.
import { demo } from '../data/agent-demo.mjs';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const coarse = matchMedia('(pointer: coarse)');
const roomy = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 40em)'); // the same test as in index.html
const { first, rerun, open } = demo;
const story = $('story');
const stage = $('stage');
const act = stage.querySelector('.act');
const beats = [...$('beats').children];
const parts = [...document.querySelectorAll('.part')];

// The whole demo is drawn from these three: the step (0 to 5) and the visitor's two choices.
let step = 4;
let approved = false; // the first answer, at step 4
let delivered = false; // the checked answer, at step 5

// The scroll story, html.story. In the stacked layout unit is 0 and the step stays at 4 or 5.
let unit; // pixels of scroll for each step
let at = null; // where the page is in the story, in steps; it eases towards the scroll position
let frame = 0;
let here = null; // for a reader below the story: what is at mid-screen, and how far down
let restarted = false; // Start over was pressed, and the page is on its way back to the top

function sql({ sql: text, mark }) {
  const [before, after] = text.split(mark);
  const highlight = document.createElement('mark');
  highlight.textContent = mark;
  $('sql').replaceChildren(before, highlight, after);
}

function bars(days, plus = '') {
  for (const row of $('bars').children) {
    const value = days?.[row.dataset.k];
    row.querySelector('i').style.setProperty('--v', value ?? 0);
    row.querySelector('.v').textContent = days ? `${value}${plus} days` : '';
    row.classList.toggle('hot', !!days && row.dataset.k === 'South');
  }
}

function gate(message, choices) {
  $('msg').innerHTML = message;
  $('btns').replaceChildren(...choices.map(([label, choose, alt]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = alt ? 'btn alt' : 'btn';
    button.textContent = label;
    button.onclick = (event) => {
      if (event.detail > 1) return; // the second half of a double click, on a button that has just appeared
      choose();
      $('msg').focus({ preventScroll: true }); // the button is gone, so focus moves to the answer
    };
    return button;
  }));
}

function render() {
  stage.className = `stage now${step}${step ? ' told' : ''}${step === 4 ? ' stopped' : ''}${step === 5 ? ' checked' : ''}`;
  beats.forEach((beat, i) => {
    beat.className = i === step - 1 ? 'on' : i < step - 1 ? 'past' : '';
    beat.ariaCurrent = i === step - 1 ? 'step' : null;
  });
  parts.forEach((part, i) => part.classList.toggle('on', step >= i + 2));
  sql(step === 5 ? rerun : first);
  bars(step === 5 ? rerun.days : step >= 3 ? first.days : null, step === 5 ? '+' : '');
  if (step === 5 && delivered) gate('<b>Delivered, with your correction on record.</b>', [['Start over', startOver, true]]);
  else if (step === 5) gate(`<b>South: at least ${rerun.days.South} days.</b> North is fastest, at ${rerun.days.North} or more.`, [['Approve', () => { delivered = true; render(); }]]);
  else if (approved) gate(`<b>Delivered with its warning attached:</b> South is fastest at ${first.days.South} days, not counting ${open.total} patients still waiting.`, [['Send it back instead', sendBack, true]]);
  else gate(`<b>Check this first.</b> I left out ${open.total} patients who are still waiting, and ${open.South} of them are at South.`, [['Send it back', sendBack], ['Approve', () => { approved = true; render(); }, true]]);
}

const place = (steps) => story.offsetTop + steps * unit;

function goTo(next, behavior = 'smooth') {
  if (unit) return scrollTo({ top: place(next && next + .3), behavior }); // .3: past the point where 5 has all its colour
  step = next || 4;
  render();
}

function sendBack() {
  approved = false;
  goTo(5);
}

function startOver() {
  approved = delivered = false;
  restarted = unit > 0;
  goTo(0);
}

const clamp = (x) => Math.min(1, Math.max(0, x));

function spot() {
  if (story.getBoundingClientRect().bottom >= innerHeight / 2) return null;
  const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  const el = hit?.closest('main > :not(.hero), .end') ? hit.closest(':not(button, span, svg *)') : here?.el ?? story.nextElementSibling; // the race's button and note can go; a chart is one thing; under a dialog or in a gap, keep the last block
  return { el, top: el.getBoundingClientRect().top };
}

function draw() {
  frame = 0;
  here = spot();
  if (!unit) return;
  const goal = Math.min(6, Math.max(0, (scrollY - story.offsetTop) / unit));
  at = at === null || Math.abs(goal - at) < .002 ? goal : at + (goal - at) * .16;
  const now = Math.min(5, Math.floor(at + .6));
  if (now !== step) {
    step = now;
    render();
    // The demo has gone, and the focus that was in it. The heading takes it, so Tab goes on from the top.
    if (!step && restarted) document.querySelector('h1').focus({ preventScroll: true });
    restarted &&= step > 0;
  }
  const pan = clamp((at - .05) / .85);
  stage.style.setProperty('--pan', (pan * pan * (3 - 2 * pan)).toFixed(4));
  stage.style.setProperty('--colour', clamp((at - 4.35) / .9).toFixed(4));
  // The launcher rides above the sheet until the buttons are 60px up, clear of its usual corner, then drops there at once.
  const past = scrollY - place(6); // over 0 once the stage scrolls away
  const below = innerHeight - stage.getBoundingClientRect().bottom; // also over 0 while a phone's address bar is hidden
  root.style.setProperty('--lift', `${step && past < 60 ? below + act.offsetHeight : 0}px`);
  root.style.setProperty('--glide', past > 1 ? '0s' : '.7s');
  if (at !== goal) wake();
}

function wake() {
  frame ||= requestAnimationFrame(draw);
}

// Picks the layout, at the start and when the window or the motion setting changes. Everyone keeps their place.
let width;
let height;
let calm;
function fit() {
  const old = unit;
  const box = $('demo').getBoundingClientRect();
  const reading = !here && (old ? step : old === 0 && box.top < innerHeight && box.bottom > 0);
  // On a touch screen, a small change of height alone is the address bar coming or going.
  const bar = coarse.matches && innerWidth === width && Math.abs(innerHeight - height) < 150 && still.matches === calm;
  if (!bar) {
    width = innerWidth;
    height = innerHeight;
    calm = still.matches;
    root.classList.toggle('story', roomy.matches);
  }
  unit = root.classList.contains('story') ? stage.offsetHeight * .62 : 0;
  if (unit !== old || (here && !bar)) {
    root.style.overflowAnchor = 'none'; // the page is moved here; the browser must not move it as well
    if (!unit && old !== 0) {
      stage.removeAttribute('style');
      root.style.removeProperty('--lift');
      step = Math.max(4, step);
      render();
    }
    if (here) {
      scrollBy({ top: here.el.getBoundingClientRect().top - here.top, behavior: 'instant' });
      // On a phone turned sideways the same place can be off the screen.
      const { height: tall } = here.el.getBoundingClientRect();
      if (here.top + Math.min(tall, innerHeight) / 2 > innerHeight) here.el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else if (reading && unit) scrollTo({ top: place(old ? at : step + .3), behavior: 'instant' });
    else if (reading) $('demo').scrollIntoView({ block: 'center', behavior: 'instant' });
    at = null;
    draw();
    root.style.overflowAnchor = '';
  }
}

render();
fit();
addEventListener('scroll', wake, { passive: true });
addEventListener('resize', fit);
new ResizeObserver(wake).observe(act); // the sheet grows and shrinks between steps

$('review').onclick = (event) => {
  event.preventDefault();
  goTo(4, 'instant');
  at = null;
  draw();
  $('msg').focus({ preventScroll: true });
};

// The two speed bars run in real time the first time they are seen. With reduced motion they stay at full length.
const race = $('race');
const again = $('again');
const run = (on) => { race.classList.toggle('go', on); again.textContent = on ? 'Stop' : 'Run it again'; };
again.onclick = () => run(!race.classList.contains('go'));
race.querySelector('i').onanimationend = () => run(false); // the first bar is the slow one

function pace() {
  $('live').hidden = again.hidden = still.matches;
  if (still.matches) run(false);
}
pace();
still.addEventListener('change', () => { pace(); fit(); });

if (!still.matches) {
  // Blocks below wait in grey until they are reached. Without this script, or with reduced motion, they never do.
  const seen = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
    target.classList.toggle('wait', !isIntersecting);
    if (isIntersecting) seen.unobserve(target);
  }), { rootMargin: '0px 0px -32% 0px' });
  document.querySelectorAll('.tint').forEach((block) => seen.observe(block));
  new IntersectionObserver((entries, observer) => {
    if (still.matches || !entries.some((entry) => entry.isIntersecting)) return;
    run(true);
    observer.disconnect();
  }, { threshold: .6 }).observe(race);
}

window.storyRan = true;
