// The homepage demo: a replay on made-up data, with no model behind it. The HTML already shows the paused
// state, so the page still reads if this file never loads; this script takes it over and answers the buttons.
import { demo } from '../data/agent-demo.mjs';

const $ = (id) => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const { first, rerun, open } = demo;
const ASKED = [...$('steps').children].map((li) => li.textContent);
const SENT_BACK = ['Read the question', 'You sent it back', 'Reran it with everyone counted', 'Stopped for review'];
const WARNING = $('msg').innerHTML;

let timers = [];
const later = (fn, ms) => timers.push(setTimeout(fn, still ? 0 : ms));
const cancel = () => { timers.forEach(clearTimeout); timers = []; };

function steps(now, labels = ASKED) {
  $('steps').replaceChildren(...labels.map((label, i) => {
    const li = document.createElement('li');
    li.className = i < now ? '' : i === now ? 'now' : 'todo';
    if (i === now) li.setAttribute('aria-current', 'step');
    li.textContent = label;
    return li;
  }));
}

function sql({ sql: text, mark }) {
  const [before, after] = text.split(mark);
  const highlight = document.createElement('mark');
  highlight.textContent = mark;
  $('sql').replaceChildren(before, highlight, after);
  $('sql').classList.remove('hid');
}

function bars(days, plus = '') {
  for (const row of $('bars').children) {
    const value = days?.[row.dataset.k];
    row.querySelector('i').style.setProperty('--v', value ?? 0);
    row.querySelector('.v').textContent = days ? `${value}${plus} days` : '';
    row.classList.toggle('hot', !!days && row.dataset.k === 'South');
  }
}

// The message and its buttons. A choice cancels whatever is still running, so two quick clicks give one result.
function gate(kind, message, choices = []) {
  $('gate').style.minHeight = kind === 'wait' ? `${$('gate').offsetHeight}px` : ''; // no jump while it works
  $('gate').className = `gate ${kind}`;
  $('msg').innerHTML = message;
  $('btns').replaceChildren(...choices.map(([label, go, alt]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = alt ? 'btn alt' : 'btn';
    button.textContent = label;
    button.onclick = () => { cancel(); go(); $('msg').focus(); }; // the button is gone, so focus moves to the answer
    return button;
  }));
}

function pause() {
  steps(3);
  sql(first);
  bars(first.days);
  gate('', WARNING, [['Send it back', sendBack], ['Approve', approve, true]]);
}

function approve() {
  steps(4, [...ASKED.slice(0, 3), 'You approved it']);
  gate('ok', `<b>Delivered with its warning attached:</b> South is fastest at ${first.days.South} days, not counting ${open.total} patients still waiting.`, [['Send it back instead', sendBack, true]]);
}

function sendBack() {
  steps(2, SENT_BACK);
  gate('wait', 'Counting everyone still waiting, up to today…');
  $('sql').classList.add('hid');
  later(() => sql(rerun), 500);
  later(() => {
    bars(rerun.days, '+');
    steps(3, SENT_BACK);
    gate('', `<b>You were right to send it back.</b> South goes from fastest to slowest: at least ${rerun.days.South} days. North is fastest at ${rerun.days.North} or more.`, [['Approve', deliver]]);
  }, 1300);
}

function deliver() {
  steps(4, [...SENT_BACK.slice(0, 3), 'You approved it']);
  gate('ok', `<b>Delivered, with your correction on record.</b> North is fastest at ${rerun.days.North} days or more. South is slowest.`, [['Start over', play, true]]);
}

function play() {
  if (still) return pause();
  steps(0);
  $('sql').classList.add('hid');
  bars(null);
  gate('wait', 'Working…');
  later(() => { steps(1); sql(first); }, 700);
  later(() => { steps(2); bars(first.days); }, 1600);
  later(pause, 2500);
}
play();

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
