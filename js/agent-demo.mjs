// The homepage demo: a replay on made-up data, with no model behind it. The HTML already shows the paused
// state, so the page still reads if this file never loads; this script takes it over and answers the buttons.
import { demo } from '../data/agent-demo.mjs';

const $ = (id) => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const { first, rerun, open } = demo;
const stage = $('stage');
const beats = [...$('beats').children];
const parts = [...document.querySelectorAll('.part')];

// The whole demo is drawn from these three: the step (0 to 5) and the visitor's two choices.
let step = 4;
let approved = false; // the first answer, at step 4
let delivered = false; // the checked answer, at step 5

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
    beat.removeAttribute('aria-current');
    if (i === step - 1) beat.setAttribute('aria-current', 'step');
  });
  parts.forEach((part, i) => part.classList.toggle('on', step >= i + 2));
  sql(step === 5 ? rerun : first);
  bars(step === 5 ? rerun.days : step >= 3 ? first.days : null, step === 5 ? '+' : '');
  if (step === 5 && delivered) gate('<b>Delivered, with your correction on record.</b>', [['Start over', startOver, true]]);
  else if (step === 5) gate(`<b>South: at least ${rerun.days.South} days.</b> North is fastest, at ${rerun.days.North} or more.`, [['Approve', () => { delivered = true; render(); }]]);
  else if (approved) gate(`<b>Delivered with its warning attached:</b> South is fastest at ${first.days.South} days, not counting ${open.total} patients still waiting.`, [['Send it back instead', sendBack, true]]);
  else gate(`<b>Check this first.</b> I left out ${open.total} patients who are still waiting, and ${open.South} of them are at South.`, [['Send it back', sendBack], ['Approve', () => { approved = true; render(); }, true]]);
}

function goTo(next) {
  step = next;
  render();
}

function sendBack() {
  approved = false;
  goTo(5);
}

function startOver() {
  approved = delivered = false;
  goTo(4);
}

render();

// The two speed bars run in real time the first time they are seen. With reduced motion they stay at full length.
if (!still) {
  const race = $('race');
  const again = $('again');
  const run = (on) => { race.classList.toggle('go', on); again.textContent = on ? 'Stop' : 'Run it again'; };
  again.onclick = () => run(!race.classList.contains('go'));
  race.querySelector('i').onanimationend = () => run(false); // the first bar is the slow one
  $('live').hidden = again.hidden = false;
  new IntersectionObserver((entries, observer) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    run(true);
    observer.disconnect();
  }, { threshold: .6 }).observe(race);
}

window.storyRan = true;
