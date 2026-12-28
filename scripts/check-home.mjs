import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import { demo } from "../data/agent-demo.mjs";

// The paused-agent homepage: a demo agent that stops for review, four projects, experience and writing.
// It also covers about.html and field.html, which hold what moved off the homepage and share its stylesheet.
// Every check below has a name; a failure prints that name.
const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    "/Users/kootony/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright",
);
const base = process.env.SITE_BASE_URL || "http://localhost:8000";
const root = new URL("..", import.meta.url);
// Reads any CSS colour as 0-255 RGBA by painting it on a 1px canvas. Runs in the page.
const HELPERS = `
window.__rgba = (c) => { const x = document.createElement("canvas").getContext("2d"); x.clearRect(0,0,1,1); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
window.__lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
window.__ratio = (p, q) => { const [a, b] = [__lum(p), __lum(q)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); };
window.__bg = (el) => { for (let e = el; e; e = e.parentElement) { const c = __rgba(getComputedStyle(e).backgroundColor); if (c[3] > 250) return c; } return [255, 255, 255, 255]; };
window.__opacity = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) o *= getComputedStyle(e).opacity; return o; };
// Contrast of an element's text against the first opaque background behind it, faded by every opacity above it.
window.__contrast = (el) => {
  const cs = getComputedStyle(el), bg = __bg(el), fg = __rgba(el.closest("svg") ? cs.fill : cs.color);
  const a = fg[3] / 255 * __opacity(el);
  return __ratio(fg.map((v, i) => v * a + bg[i] * (1 - a)), bg);
};
// Every element with visible text of its own, outside closed dialogs.
window.__texts = () => [...document.querySelectorAll("body *")].filter((el) => !el.closest("dialog, script, style, noscript") && el.getClientRects().length && __opacity(el) > 0 && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
window.__name = (el) => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + " " + el.textContent.trim().replace(/\\s+/g, " ").slice(0, 30);
// Links and buttons under 44px. Links inside a sentence are exempt; the skip link is off screen until focused.
window.__small = () => [...document.querySelectorAll("a, button")].filter((el) => el.getClientRects().length && !el.closest("dialog") && !el.matches(".skip") && !(el.closest("p") && el.closest("p").textContent.trim() !== el.textContent.trim())).map((el) => [el, el.getBoundingClientRect()]).filter(([, b]) => b.height < 43.5 || b.width < 43.5).map(([el, b]) => \`\${__name(el)} \${Math.round(b.width)}x\${Math.round(b.height)}\`);
// Text under 12px. SVG text is scaled with its drawing, so measure it as drawn.
window.__tiny = () => __texts().map((el) => [parseFloat(getComputedStyle(el).fontSize) * (el.closest("svg") ? el.getScreenCTM().a : 1), __name(el)]).filter(([s]) => s < 12).map(([s, n]) => \`\${n} \${s.toFixed(1)}px\`);
window.__faint = () => __texts().map((el) => [__contrast(el), __name(el)]).filter(([c]) => c < 4.5).map(([c, n]) => \`\${n} \${c.toFixed(2)}\`);
window.__running = (sel) => document.querySelector(sel).getAnimations({ subtree: true }).filter((a) => a.playState === "running").length;
`;

const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({ headless: true, executablePath: CHROME });
// Pages load one at a time and are then measured in parallel: a plain http.server drops connections when many load at once.
let loading = Promise.resolve();
const open = async ({ night = false, width = 1440, height = 900, motion = false, path = "", before, ...opts } = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: motion ? "no-preference" : "reduce", ...opts });
  if (opts.javaScriptEnabled !== false) await ctx.addInitScript(HELPERS);
  if (night) await ctx.addInitScript(() => localStorage.setItem("darkMode", "enabled"));
  const page = await ctx.newPage();
  await before?.(page);
  const load = loading.then(() => page.goto(`${base}/${path}`));
  loading = load.catch(() => {});
  await load;
  await page.evaluate(() => document.fonts.ready.then(() => {}));
  return page;
};
// Each choice as written, and whether it has the quiet style.
const buttons = (p) => p.locator("#btns button").evaluateAll((els) => els.map((b) => [b.textContent, b.classList.contains("alt")]));
// Each bar: its label, length, figure, and whether it is the highlighted one.
const bars = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll("#bars [data-k]")].map((r) => [r.dataset.k, [r.firstElementChild.textContent, Number(getComputedStyle(r.querySelector("i")).getPropertyValue("--v")), r.querySelector(".v").textContent.trim(), r.classList.contains("hot")]])));
const expected = (run) => Object.fromEntries([["new", "New agent", true], ["old", "Old agent", false]].map(([k, label, hot]) => [k, [label, run[`${k}Pct`], `${run[`${k}Pct`]}%`, hot]]));
// The evaluation as written: who fixes how many bugs and how far each is, the chart's caption, and the difference.
const evaluation = (p) => p.evaluate(() => ({ caption: document.getElementById("run").previousElementSibling.textContent, rows: [...document.querySelectorAll("#run > div")].map((r) => [...r.children].map((c) => c.textContent.trim())), tasks: document.getElementById("tasks").textContent, difference: document.getElementById("diff").textContent }));
const signed = (n) => `${n > 0 ? "+" : "\u2212"}${Math.abs(n)}`; // a real minus sign
const evaluated = (run) => ({
  caption: "Evaluation run",
  rows: [["Old agent", `Fixes the same ${run.tasks} bugs`, "Done"], ["New agent", `Fixes the same ${run.tasks} bugs`, "Done"], ["Checker", "Runs hidden tests on every fix", "Done"]],
  tasks: `Tasks passed, ${run.tasks} tasks`,
  difference: `Difference ${signed(run.diff)} points, likely range ${signed(run.low)} to ${signed(run.high)}`,
});
const current = (p) => p.locator('#beats [aria-current="step"] h2').allTextContents();
const message = (p, text) => p.locator("#msg").filter({ hasText: text }).waitFor({ timeout: 5000 });
const inStory = (p) => p.evaluate(() => document.documentElement.classList.contains("story"));
// Waits until the page has caught up with the scroll and nothing on the stage is still moving.
const still = (p) => p.evaluate(async () => {
  const frame = () => new Promise(requestAnimationFrame);
  const end = Date.now() + 15000;
  for (let same = 0, last = ""; same < 12;) {
    if (Date.now() > end) throw new Error(`the page never came to rest: ${last}`);
    await frame();
    const stage = document.getElementById("stage");
    const moving = [stage, document.querySelector(".findAskLauncher")].flatMap((el) => el?.getAnimations({ subtree: true }) ?? []).some((a) => a.playState === "running");
    const now = `${scrollY} ${stage.className} ${stage.style.cssText}`;
    same = !moving && now === last ? same + 1 : 0;
    last = now;
  }
});
// Scrolls the story to a step. Each step is .62 of the screen; the photo has all its colour a little after 5.
const toStep = async (p, n) => {
  await p.evaluate((i) => scrollTo({ top: document.getElementById("story").offsetTop + innerHeight * 0.62 * (i === 5 ? 5.3 : i), behavior: "instant" }), n);
  await p.waitForFunction((i) => document.getElementById("stage").classList.contains(`now${i}`), n);
  await still(p);
};
// The demo's sentences in full, with the numbers written out, so a wrong template or a wrong figure shows.
const FIRST_PAUSE = "Check this first. The range includes zero, so 20 tasks cannot tell. Ship the new one?";
const SHIPPED = "Shipped with its warning attached: 15 points better on 20 tasks, which may be chance.";
const RAN_ALL = "Worse, and the whole range is below zero. Keep the old version?";
const KEPT = "Old version kept, with the 200-task result on record.";
const QUESTION = "Is the new version of the agent better than the old one?";
const BEATS = [
  ["It takes on a real question", "An agent was changed. Is it better now? This is a replay on made-up data, and no model is called."],
  ["It runs both versions", "Same tasks, same checks for both."],
  ["The new one looks better", "It passes 17 of 20 tasks. The old one passed 14."],
  ["Then it stops, and asks you", "The picture stays grey until somebody checks the answer."],
  ["Checked, the answer flips", "On 200 tasks the new version is worse."],
];
const REAL_TIME = "The bars run in real time.";

const checks = {
  async structure() {
    const p = await open();
    const r = await p.evaluate(() => ({
      h1: [...document.querySelectorAll("h1")].map((el) => el.textContent.trim()),
      sections: ["portfolio", "resume", "writing", "contact"].filter((id) => document.getElementById(id)),
      urls: [...document.querySelectorAll("script[src], link[rel=stylesheet]")].map((el) => el.src || el.href),
      body: document.body.textContent,
      words: document.body.innerText.split(/\s+/).filter(Boolean).length,
    }));
    assert.deepEqual(r.h1, ["I build AI agents that stop and ask before they answer."], "one h1");
    assert.deepEqual(r.sections, ["portfolio", "resume", "writing", "contact"], "sections");
    assert.deepEqual(r.urls.filter((u) => /jquery|bootstrap|fancybox|fontawesome|all\.min|typed/i.test(u)), [], "no old libraries");
    assert.ok(!r.body.includes("Start month"), "no open question on the page");
    assert.ok(r.words <= 1200, `${r.words} visible words; budget 1200`);
    for (const page of ["index.html", "about.html", "field.html"]) assert.doesNotMatch(fs.readFileSync(new URL(page, root), "utf8"), /job[- ]hunt|open to work|seeking|looking for (a )?(role|job)/i, `${page}: nothing says Tony is job-hunting`);
  },

  // Keyboard only: Tab to each choice and press Enter.
  async "demo outcomes"() {
    const p = await open();
    const choose = async (label, result) => {
      for (let i = 0; i < 40 && (await p.evaluate(() => document.activeElement.textContent)) !== label; i++) await p.keyboard.press("Tab");
      assert.equal(await p.evaluate(() => document.activeElement.textContent), label, `Tab reaches "${label}"`);
      await p.keyboard.press("Enter");
      const focus = () => p.evaluate(() => document.getElementById("gate").contains(document.activeElement));
      assert.ok(await focus(), `focus stays in the gate straight after "${label}"`);
      await message(p, result);
      assert.ok(await focus(), `focus is in the gate once "${result}" shows`);
    };
    await message(p, FIRST_PAUSE);
    await p.locator("#btns button").first().waitFor();
    assert.equal(await p.locator("#msg").getAttribute("aria-live"), "polite", "the message is announced");
    assert.equal(await p.evaluate(() => document.activeElement === document.body), true, "the page does not take focus on load");
    assert.deepEqual(await buttons(p), [["Run all 200", false], ["Ship it now", true]], "two choices");
    assert.deepEqual(await evaluation(p), evaluated(demo.small), "the run on 20 tasks");
    await choose("Ship it now", SHIPPED);
    assert.deepEqual(await buttons(p), [["Run all 200 instead", true]], "one way back after shipping");
    await choose("Run all 200 instead", RAN_ALL);
    assert.equal((await bars(p)).new[2], "71%", "the new agent on 200 tasks");
    assert.deepEqual(await evaluation(p), evaluated(demo.full), "the run on 200 tasks");
    assert.deepEqual(await buttons(p), [["Keep the old one", false]], "one choice on 200 tasks");
    await choose("Keep the old one", KEPT);
    assert.deepEqual(await buttons(p), [["Start over", true]], "kept");
    await choose("Start over", FIRST_PAUSE);
    assert.deepEqual(await buttons(p), [["Run all 200", false], ["Ship it now", true]], "back at the first pause");
    await choose("Run all 200", RAN_ALL);
  },

  async "current step"() {
    const p = await open();
    await message(p, FIRST_PAUSE);
    await p.locator("#btns button").first().waitFor();
    assert.deepEqual(await current(p), ["Then it stops, and asks you"], "the paused beat is marked");
    assert.equal(await p.locator("#beats li:visible").count(), 1, "only the current beat shows");
    await p.locator("#btns button", { hasText: "Run all 200" }).click();
    assert.deepEqual(await current(p), ["Checked, the answer flips"], "the last beat is marked");
    assert.equal(await p.locator("#beats li:visible").count(), 1, "only the current beat shows after all 200");
  },

  async "demo numbers"() {
    const p = await open();
    const firstPause = async (when) => {
      await message(p, FIRST_PAUSE);
      assert.deepEqual(await bars(p), expected(demo.small), `20-task bars, ${when}`);
      assert.deepEqual(await evaluation(p), evaluated(demo.small), `20-task run, ${when}`);
    };
    const click = (label) => p.locator("#btns button", { hasText: label }).click();
    await firstPause("on load");
    const beats = await p.locator("#beats li").evaluateAll((els) => els.map((li) => [li.querySelector("h2").textContent, li.querySelector("p").textContent]));
    assert.deepEqual(beats, BEATS, "the five steps, word for word");
    assert.equal(await p.locator("#demo .ask b").textContent(), QUESTION, "the question");
    assert.equal(await p.locator("#demo .ask span").textContent(), "Replay on made-up data. No model is called.", "what kind of demo it is");
    assert.equal(await p.locator(".foot").textContent(), "Made-up numbers that show how I test a change to an agent.", "the footnote");
    assert.equal(await p.locator(".foot a").count(), 0, "the footnote has no link");
    await click("Run all 200");
    await message(p, RAN_ALL);
    assert.deepEqual(await bars(p), expected(demo.full), "200-task bars");
    assert.equal(await p.locator("#bars .hot i").evaluate((i) => getComputedStyle(i).backgroundColor), "rgb(29, 97, 153)", "the new agent's bar is blue once checked");
    assert.deepEqual(await evaluation(p), evaluated(demo.full), "200-task run");
    await click("Keep the old one");
    await message(p, KEPT);
    await click("Start over");
    await firstPause("after Start over");
  },

  async "one run"() {
    const p = await open();
    await p.locator("#btns button").first().waitFor();
    await p.evaluate(() => {
      window.__runs = [];
      new MutationObserver(() => window.__runs.push(document.getElementById("msg").textContent)).observe(document.getElementById("msg"), { childList: true, characterData: true, subtree: true });
    });
    await p.locator("#btns button", { hasText: "Run all 200" }).dblclick();
    await message(p, RAN_ALL);
    assert.equal(await p.evaluate(() => window.__runs.filter((t) => t.startsWith("Worse, and the whole range")).length), 1, "two clicks, one result");
    // The next button appears under the pointer: a real double click must not press it as well.
    await p.locator("#btns button", { hasText: "Keep the old one" }).dblclick();
    await message(p, KEPT);
    assert.deepEqual(await buttons(p), [["Start over", true]], "a double click on Keep the old one delivers once and does not start over");
    await p.waitForTimeout(700); // past the double-click time
    await p.locator("#btns button").click();
    await message(p, FIRST_PAUSE);
    await p.locator("#btns button", { hasText: "Ship it now" }).dblclick();
    assert.equal(await p.locator("#msg").textContent(), SHIPPED, "a double click on Ship it now does not run all 200");
  },

  async "search and ask"() {
    const p = await open();
    for (const mode of ["find", "ask"]) {
      await p.locator(`[data-find-ask-mode="${mode}"]`).click();
      assert.equal(await p.locator(`.findAskDialog [data-mode="${mode}"]`).getAttribute("aria-pressed"), "true", `the ${mode} button opens the dialog in ${mode} mode`);
      await p.keyboard.press("Escape");
    }
  },

  async race() {
    const p = await open({ motion: true });
    const again = p.locator("#again");
    const label = (text) => again.filter({ hasText: new RegExp(`^${text}$`) }).waitFor({ timeout: 8000 });
    const widths = () => p.evaluate(() => [...document.querySelectorAll("#race i")].map((i) => Math.round(100 * i.getBoundingClientRect().width / i.parentElement.getBoundingClientRect().width)));
    await again.scrollIntoViewIfNeeded();
    await label("Stop");
    assert.equal(await p.evaluate(() => __running("#race")), 2, "both bars run");
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll("#race i")].map((i) => i.getAnimations()[0].effect.getTiming().duration)), [6090, 860], "each bar takes the time written beside it");
    assert.ok(await p.getByText(REAL_TIME).isVisible(), "the page says the bars run in real time");
    await again.click();
    await label("Run it again");
    assert.equal(await p.evaluate(() => __running("#race")), 0, "Stop stops the bars");
    assert.deepEqual(await widths(), [100, 14], "stopped bars rest at full length");
    const started = Date.now();
    await again.click();
    await label("Stop");
    await label("Run it again");
    assert.ok(Date.now() - started >= 6090, `left alone, the run ends with the slow bar (ended after ${Date.now() - started}ms)`);
    assert.equal(await p.evaluate(() => __running("#race")), 0, "the bars end by themselves");
    await again.click();
    await p.emulateMedia({ reducedMotion: "reduce" });
    await again.waitFor({ state: "hidden", timeout: 3000 });
    assert.equal(await p.getByText(REAL_TIME).isVisible(), false, "with reduced motion switched on, nothing says the bars run");
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await again.waitFor({ timeout: 3000 });
    assert.equal(await again.textContent(), "Run it again", "the button is ready again, not stuck on Stop");
  },

  async "no script"() {
    const cases = { "JavaScript off": { javaScriptEnabled: false }, "agent-demo.mjs blocked": { before: (page) => page.route("**/agent-demo.mjs", (r) => r.abort()) }, "agent-demo.mjs throws": { before: (page) => page.route("**/js/agent-demo.mjs", (r) => r.fulfill({ contentType: "text/javascript", body: "throw new Error('broken')" })) } };
    await Promise.all(Object.entries(cases).map(async ([name, opts]) => {
      const p = await open({ motion: true, ...opts });
      for (const text of [QUESTION, FIRST_PAUSE]) assert.ok(await p.locator("#demo").getByText(text).isVisible(), `${name}: "${text}" is visible`);
      assert.ok(await p.locator("#run").isVisible(), `${name}: the run is visible`);
      assert.deepEqual(await evaluation(p), evaluated(demo.small), `${name}: the run`);
      assert.deepEqual(await current(p), ["Then it stops, and asks you"], `${name}: the current step is marked`);
      assert.equal(await inStory(p), false, `${name}: stacked, not the story`);
      assert.ok(await p.locator("h1").isVisible(), `${name}: the heading is visible`);
      assert.equal(await p.locator(".tint.wait").count(), 0, `${name}: nothing below waits in grey`);
      assert.deepEqual(await bars(p), expected(demo.small), `${name}: the bars`);
      assert.ok((await p.locator("#bars i").evaluateAll((els) => els.map((i) => i.getBoundingClientRect().width))).every((w) => w > 20), `${name}: the bars have length`);
      assert.deepEqual(await buttons(p), [], `${name}: no buttons that do nothing`);
      assert.equal(await p.locator("#again").isVisible(), false, `${name}: no dead race button`);
      assert.equal(await p.getByText(REAL_TIME).isVisible(), false, `${name}: the bars are still, so nothing says they run`);
    }));
  },

  async "reduced motion"() {
    const p = await open();
    assert.deepEqual(await buttons(p), [["Run all 200", false], ["Ship it now", true]], "the paused state shows at once");
    const r = await p.evaluate(() => ({ moving: document.getAnimations().filter((a) => a.playState === "running" && a.timeline === document.timeline).length, bars: [...document.querySelectorAll("#bars i")].map((i) => Math.round(100 * i.getBoundingClientRect().width / i.parentElement.getBoundingClientRect().width)), race: [...document.querySelectorAll("#race i")].map((i) => Math.round(100 * i.getBoundingClientRect().width / i.parentElement.getBoundingClientRect().width)) }));
    assert.deepEqual(r, { moving: 0, bars: [demo.small.newPct, demo.small.oldPct], race: [100, 14] }, "nothing moves and every bar is at its final length");
    assert.equal(await p.getByText(REAL_TIME).isVisible(), false, "the race bars are still, so nothing says they run");
  },

  async layout() {
    await Promise.all([[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900]].map(async ([width, height]) => {
      const p = await open({ width, height });
      const r = await p.evaluate(() => {
        const demo = document.getElementById("demo"), { left, right } = demo.getBoundingClientRect();
        const outside = (el) => { const r = el.getBoundingClientRect(); return !r.width || r.left < left || r.right > right || el.scrollWidth > el.clientWidth + 1; };
        const parts = [...document.querySelectorAll("#run > div > *, #tasks, #bars > div > *, #diff, #msg, #btns button")];
        return { sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth, tall: document.documentElement.scrollHeight, parts: parts.length, cut: parts.filter((el) => outside(el)).map(__name), arrows: [...document.querySelectorAll(".flow li")].map((li) => getComputedStyle(li, "::after").content.replaceAll('"', "")).join(" ") };
      });
      assert.equal(r.sideways, false, `no sideways page scroll at ${width}`);
      assert.equal(r.parts, 20, `the run, the bars, the difference and both choices are there at ${width}`);
      assert.deepEqual(r.cut, [], `nothing in the demo is cut off at ${width}`); // it hides what sticks out
      assert.equal(r.arrows, width > 680 ? "→ → none → → none" : "↓ ↓ ↓ ↓ ↓ none", `the flow's arrows lead to the next box at ${width}`);
      const max = { 390: 9500, 1440: 7000 }[width];
      if (max) assert.ok(r.tall <= max, `the page is ${r.tall}px tall at ${width}; budget ${max}`);
      const strip = () => p.evaluate(() => { const ul = document.querySelector(".places"); return { tops: [...ul.children].map((li) => Math.round(li.getBoundingClientRect().top)), last: ul.lastElementChild.offsetWidth, inner: ul.clientWidth, spills: ul.scrollWidth > ul.clientWidth }; });
      const names = await strip();
      if (width === 1440) assert.deepEqual([names.tops.length, new Set(names.tops).size], [5, 1], "the five names are one row at 1440");
      if (width === 390) assert.equal(names.last, names.inner, "the last name spans the strip at 390");
      const cdp = await p.context().newCDPSession(p);
      await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } }); // the browser's own text size at 200%
      await p.waitForTimeout(200);
      assert.equal((await strip()).spills, false, `the names stay inside their strip at ${width} with 200% text`);
    }));
  },

  // The pinned story: at the two steps that ask, the choices are whole, uncovered and on screen.
  async "story steps"() {
    await Promise.all([[320, 640], [390, 844], [768, 1024], [1024, 768], [1024, 680], [1366, 650], [1440, 900]].map(async ([width, height]) => {
      const p = await open({ width, height, motion: true });
      await p.locator(".findAskLauncher").waitFor();
      assert.ok(await inStory(p), `the story runs at ${width}x${height}`);
      const page = await p.evaluate(() => [document.documentElement.scrollWidth > document.documentElement.clientWidth, document.documentElement.scrollHeight]);
      assert.equal(page[0], false, `no sideways page scroll at ${width}`);
      const max = { 390: 13500, 1440: 11000 }[width];
      if (max) assert.ok(page[1] <= max, `the page is ${page[1]}px tall at ${width}; budget ${max}`);
      const look = async (labels, when) => {
        const r = await p.evaluate(() => {
          // A button is whole if the page finds it, and nothing else, just inside each of its corners.
          const covered = (el) => { const b = el.getBoundingClientRect(); return [[b.left + 3, b.top + 3], [b.right - 3, b.top + 3], [b.left + 3, b.bottom - 3], [b.right - 3, b.bottom - 3]].map(([x, y]) => document.elementFromPoint(x, y)).filter((hit) => hit !== el).map((hit) => hit ? __name(hit) : "off screen"); };
          const heading = document.querySelector("#beats .on h2").getBoundingClientRect();
          return { labels: [...document.querySelectorAll("#btns button")].map((b) => b.textContent), covered: [...document.querySelectorAll("#btns button")].flatMap(covered), short: [...document.querySelectorAll("#btns button")].filter((b) => b.offsetHeight < 44).length, heading: heading.top >= document.querySelector(".top").getBoundingClientRect().bottom && heading.bottom <= innerHeight, nav: [...document.querySelectorAll(".nav a, .nav button")].filter((el) => el.offsetParent).flatMap(covered) };
        });
        assert.deepEqual(r, { labels, covered: [], short: 0, heading: true, nav: [] }, `${when} at ${width}x${height}`);
      };
      for (const n of [2, 3]) { // the tallest sheets must leave the launcher room under the header
        await toStep(p, n);
        assert.ok(await p.evaluate(() => document.querySelector(".findAskLauncher").getBoundingClientRect().top >= document.querySelector(".top").getBoundingClientRect().bottom), `the Ask launcher stays off the header at step ${n} at ${width}x${height}`);
      }
      await toStep(p, 4);
      await look(["Run all 200", "Ship it now"], "step 4");
      await p.locator("#btns button", { hasText: "Ship it now" }).click();
      await still(p);
      await look(["Run all 200 instead"], "step 4, shipped");
      await toStep(p, 5);
      await look(["Keep the old one"], "step 5");
    }));
  },

  // The page ships with the demo paused at step 4, for the stacked layout. The story must not flash it over the opening.
  async "story first paint"() {
    for (const [width, height, motion] of [[1440, 900, true], [390, 844, true], [1440, 900, false]]) {
      const p = await open({ width, height, motion });
      let release;
      const held = new Promise((done) => { release = done; });
      await p.route("**/js/agent-demo.mjs", async (r) => { await held; await r.continue(); });
      await p.goto(base, { waitUntil: "commit" });
      await p.locator("#beats .on").waitFor({ state: "attached" });
      await p.waitForTimeout(300);
      const seen = () => p.evaluate(() => ["h1", "#demo", "#msg", "#beats .on"].map((s) => { const el = document.querySelector(s); return Boolean(el?.checkVisibility({ visibilityProperty: true })); }));
      assert.equal(await inStory(p), motion, `${motion ? "the story" : "the stacked page, with reduced motion,"} from the first paint at ${width}`);
      const wanted = [true, !motion, !motion, !motion]; // the stacked page shows everything
      assert.deepEqual(await seen(), wanted, `what shows before the script runs at ${width}`);
      release();
      await p.waitForFunction(() => window.storyRan);
      assert.deepEqual(await seen(), wanted, `and nothing flashes when it does at ${width}`);
    }
  },

  // The end of the story, where the stage scrolls away: the launcher must not cross the demo's buttons.
  async "story end"() {
    await Promise.all([[320, 640], [390, 844], [768, 1024]].map(async ([width, height]) => {
      const p = await open({ width, height, motion: true });
      await p.locator(".findAskLauncher").waitFor();
      await toStep(p, 5);
      const bad = await p.evaluate(async () => {
        const out = [];
        const launcher = document.querySelector(".findAskLauncher");
        // Down past the end and back up again, a little at a time, as a visitor scrolls.
        const steps = [];
        for (let s = 5.6; s <= 7.2; s += 0.02) steps.push(s);
        for (const s of [...steps, ...steps.toReversed()]) {
          scrollTo({ top: document.getElementById("story").offsetTop + innerHeight * 0.62 * s, behavior: "instant" });
          for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
          const l = launcher.getBoundingClientRect();
          if (l.top < document.querySelector(".top").getBoundingClientRect().bottom || l.bottom > innerHeight) out.push(`off screen or over the header at ${s.toFixed(2)}`);
          for (const button of document.querySelectorAll("#btns button")) {
            const b = button.getBoundingClientRect();
            if (l.left < b.right && l.right > b.left && l.top < b.bottom && l.bottom > b.top) out.push(`over "${button.textContent}" at ${s.toFixed(2)}`);
          }
        }
        return out;
      });
      assert.deepEqual(bad, [], `the Ask launcher as the story ends at ${width}x${height}`);
    }));
  },

  // On a touch screen the browser's address bar comes and goes, which changes the height alone.
  async "story address bar"() {
    const p = await open({ width: 390, height: 700, motion: true, isMobile: true, hasTouch: true });
    const resize = async (width, height, story, when) => {
      await p.setViewportSize({ width, height });
      await p.waitForFunction((w) => innerWidth === w, width);
      await p.waitForTimeout(300);
      assert.equal(await inStory(p), story, when);
    };
    assert.equal(await inStory(p), true, "the story on a phone");
    await resize(390, 600, true, "the address bar does not end the story");
    await resize(700, 520, false, "turning the phone does");
    await resize(700, 660, false, "a slightly taller window alone does not start it again");
    await resize(390, 660, true, "turning the phone back does");
    await p.emulateMedia({ reducedMotion: "reduce" });
    await p.waitForFunction(() => !document.documentElement.classList.contains("story"), null, { timeout: 3000 });
    // Half a split screen is a real change: the story would not fit in it.
    const split = await open({ width: 412, height: 840, motion: true, isMobile: true, hasTouch: true });
    await toStep(split, 4);
    await split.setViewportSize({ width: 412, height: 400 });
    await split.waitForFunction(() => !document.documentElement.classList.contains("story"), null, { timeout: 3000 });
    await split.locator("#btns button", { hasText: "Run all 200" }).click();
    await message(split, RAN_ALL);
    await split.waitForTimeout(500);
    const answer = await split.evaluate(() => { const b = document.getElementById("msg").getBoundingClientRect(); return b.top >= document.querySelector(".top").getBoundingClientRect().bottom && b.bottom <= innerHeight; });
    assert.ok(answer, "in half a split screen the answer is on screen");
  },

  // The choices are remembered while the visitor scrolls, and scrolling up undoes the colour.
  async "story state"() {
    const p = await open({ motion: true });
    const colour = () => p.evaluate(() => [document.getElementById("stage").classList.contains("checked"), Number(getComputedStyle(document.querySelector(".photo")).getPropertyValue("--colour"))]);
    const click = (label) => p.locator("#btns button", { hasText: label }).click();
    await still(p);
    assert.deepEqual(await current(p), [], "no step is current at the top");
    for (const [n, title] of BEATS.map(([title]) => title).entries()) {
      await toStep(p, n + 1);
      assert.deepEqual(await current(p), [title], `step ${n + 1}`);
      const parts = await p.evaluate(() => ["run", "bars", "gate"].filter((id) => document.getElementById(id).checkVisibility({ visibilityProperty: true, opacityProperty: true })));
      assert.deepEqual(parts, ["run", "bars", "gate"].slice(0, n), `the parts shown at step ${n + 1}`);
      if (n + 1 === 2) assert.equal(await p.locator("#checker").textContent(), "Running", "the checker is running at step 2");
      if (n + 1 === 3) {
        assert.deepEqual(await bars(p), expected(demo.small), "the bars at step 3");
        assert.deepEqual(await evaluation(p), evaluated(demo.small), "the run at step 3");
      }
    }
    assert.deepEqual(await colour(), [true, 1], "in colour at step 5");
    await p.evaluate(() => scrollTo({ top: document.getElementById("story").offsetTop + innerHeight * 0.62 * 6, behavior: "instant" }));
    await still(p);
    assert.deepEqual(await current(p), ["Checked, the answer flips"], "still the last step at the very end");
    assert.equal(await p.locator("#msg").textContent(), RAN_ALL, "with its answer");
    await toStep(p, 4);
    assert.deepEqual(await colour(), [false, 0], "grey again after scrolling up");
    assert.deepEqual(await evaluation(p), evaluated(demo.small), "the 20-task run again after scrolling up");
    assert.deepEqual(await bars(p), expected(demo.small), "the 20-task bars again after scrolling up");
    await message(p, FIRST_PAUSE);
    await click("Ship it now");
    await toStep(p, 0);
    await toStep(p, 4);
    assert.equal(await p.locator("#msg").textContent(), SHIPPED, "shipping at step 4 is remembered");
    await click("Run all 200 instead");
    await p.waitForFunction(() => document.getElementById("stage").classList.contains("now5"));
    await still(p);
    assert.deepEqual(await colour(), [true, 1], "running all 200 scrolls to step 5, in colour");
    assert.equal(await p.locator("#msg").textContent(), RAN_ALL, "the checked answer");
    assert.deepEqual(await bars(p), expected(demo.full), "the checked bars");
    assert.deepEqual(await evaluation(p), evaluated(demo.full), "the checked run");
    await toStep(p, 4);
    assert.equal(await p.locator("#msg").textContent(), FIRST_PAUSE, "having shipped is forgotten after running all 200, and gone at step 4");
    await toStep(p, 5);
    await click("Keep the old one");
    await toStep(p, 0);
    await toStep(p, 5);
    assert.equal(await p.locator("#msg").textContent(), KEPT, "keeping the old one at step 5 is remembered");
    await click("Start over");
    await p.waitForFunction(() => scrollY === 0 && document.getElementById("stage").classList.contains("now0"));
    await toStep(p, 4);
    assert.equal(await p.locator("#msg").textContent(), FIRST_PAUSE, "Start over clears the first choice");
    await toStep(p, 5);
    assert.equal(await p.locator("#msg").textContent(), RAN_ALL, "Start over clears the second choice");
  },

  async "story keyboard"() {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const p = await open({ width, height, motion: true });
      const focused = () => p.evaluate(() => document.activeElement.textContent.trim());
      for (let i = 0; i < 20 && (await focused()) !== "Skip to the review"; i++) await p.keyboard.press("Tab");
      assert.equal(await focused(), "Skip to the review", "Tab reaches the link to the review");
      const link = await p.evaluate(() => { const el = document.activeElement, b = el.getBoundingClientRect(), cs = getComputedStyle(el); return { whole: document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === el, seen: __opacity(el) === 1, tall: b.height >= 44, ring: cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2 }; });
      assert.deepEqual(link, { whole: true, seen: true, tall: true, ring: true }, `the link shows while it has focus at ${width}`);
      await p.keyboard.press("Enter");
      await still(p);
      assert.deepEqual(await current(p), ["Then it stops, and asks you"], "Enter goes to step 4");
      assert.equal(await p.evaluate(() => document.activeElement.id), "msg", "focus is on the question");
      // The ring is 3px wide and 3px out: every box that clips its contents must leave 6px around the control.
      const cut = () => p.evaluate(() => [...document.querySelectorAll("#btns button")].filter((el) => el.checkVisibility({ visibilityProperty: true })).filter((el) => {
        const b = el.getBoundingClientRect();
        for (let box = el.parentElement; box !== document.body; box = box.parentElement) {
          const c = box.getBoundingClientRect();
          if (getComputedStyle(box).overflow !== "visible" && (b.left - 6 < c.left || b.right + 6 > c.right || b.top - 6 < c.top || b.bottom + 6 > c.bottom)) return true;
        }
      }).map(__name));
      assert.deepEqual(await cut(), [], `no focus ring is cut off at step 4 at ${width}`);
      for (const label of ["Run all 200", "Ship it now"]) { await p.keyboard.press("Tab"); assert.equal(await focused(), label, `Tab reaches "${label}"`); }
      for (let i = 0; i < 10 && (await focused()) !== "Run all 200"; i++) await p.keyboard.press("Shift+Tab");
      assert.equal(await focused(), "Run all 200", "Shift+Tab goes back to the first choice");
      await p.keyboard.press("Enter");
      await message(p, RAN_ALL);
      await still(p);
      assert.equal(await p.evaluate(() => document.activeElement.id), "msg", "focus stays with the answer");
      await p.keyboard.press("Tab");
      assert.equal(await focused(), "Keep the old one", "Tab reaches the next choice");
      assert.deepEqual(await cut(), [], `no focus ring is cut off at step 5 at ${width}`);
      await p.keyboard.press("Enter");
      await p.keyboard.press("Tab");
      assert.equal(await focused(), "Start over", "Tab reaches Start over");
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => scrollY === 0 && document.getElementById("stage").classList.contains("now0"));
      await still(p);
      assert.equal(await p.evaluate(() => document.activeElement.tagName), "H1", "Start over moves focus to the heading");
      await p.keyboard.press("Tab");
      assert.equal(await focused(), "See the work", "and Tab goes on from there");
    }
    const stacked = await open();
    assert.equal(await stacked.getByText("Skip to the review").isVisible(), false, "no link to a step that is already there");
  },

  async "story fallback"() {
    for (const [name, opts] of Object.entries({ "a short screen": { width: 844, height: 390, motion: true }, "a screen 1px too short": { width: 1440, height: 639, motion: true }, "a zoomed screen": { width: 720, height: 450, motion: true }, "reduced motion": {} })) {
      const p = await open(opts);
      assert.equal(await inStory(p), false, `${name} gets the stacked page`);
      assert.deepEqual(await current(p), ["Then it stops, and asks you"], `${name}: the demo is paused`);
      await p.locator("#btns button", { hasText: "Ship it now" }).scrollIntoViewIfNeeded();
      await p.locator("#btns button", { hasText: "Ship it now" }).click();
      await message(p, SHIPPED);
    }
    // index.html picks the layout before the script loads, so both must ask the same question.
    const query = (file) => fs.readFileSync(new URL(file, root), "utf8").match(/matchMedia\('(\(prefers-reduced-motion: no-preference\)[^']+)'\)/)[1];
    assert.equal(query("index.html"), query("js/agent-demo.mjs"), "one media query for the story, in both files");
    // With larger text set in the browser, the story needs a taller screen: 40em is 800px at a text size of 20px.
    const large = await chromium.launch({ headless: true, executablePath: CHROME, args: ["--blink-settings=defaultFontSize=20"] });
    try {
      for (const [height, story] of [[799, false], [800, true]]) {
        const p = await large.newPage({ viewport: { width: 1440, height } });
        await p.goto(base);
        await p.waitForFunction(() => window.storyRan);
        assert.equal(await inStory(p), story, `large text on a screen ${height}px tall`);
        if (story) for (const n of [4, 5]) {
          await toStep(p, n);
          const cut = await p.evaluate(() => [...document.querySelectorAll("#btns button")].filter((el) => el.getBoundingClientRect().bottom > innerHeight).map((el) => el.textContent));
          assert.deepEqual(cut, [], `large text on a screen ${height}px tall: the buttons are on screen at step ${n}`);
        }
      }
    } finally {
      await large.close();
    }
    const blocked = (page) => page.route("**/js/agent-demo.mjs", (r) => r.abort());
    for (const [name, opts] of Object.entries({ "the story": { motion: true }, "a phone": { motion: true, width: 390, height: 844 }, "the stacked page": {}, "a blocked script": { motion: true, before: blocked } })) {
      const p = await open({ path: "#writing", ...opts });
      await p.waitForTimeout(400);
      const top = await p.evaluate(() => document.getElementById("writing").getBoundingClientRect().top);
      assert.ok(top >= 0 && top <= 90, `/#writing lands on Writing in ${name} (top ${Math.round(top)})`);
    }
  },

  // The layout follows the window and the motion setting, and keeps the visitor's place and choice.
  async "story to stacked and back"() {
    const p = await open({ motion: true });
    const demoSeen = () => p.evaluate(() => { const b = document.getElementById("btns").getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0; });
    await toStep(p, 4);
    await p.locator("#btns button", { hasText: "Ship it now" }).click();
    const same = async (story, when) => {
      await p.waitForFunction((s) => document.documentElement.classList.contains("story") === s, story);
      await still(p);
      assert.deepEqual(await current(p), ["Then it stops, and asks you"], `the same step ${when}`);
      assert.equal(await p.locator("#msg").textContent(), SHIPPED, `the choice is kept ${when}`);
      assert.ok(await demoSeen(), `the demo is still on screen ${when}`);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false, `no sideways scroll ${when}`);
    };
    await p.setViewportSize({ width: 1440, height: 700 });
    await same(true, "in a shorter window");
    await p.setViewportSize({ width: 390, height: 844 });
    await same(true, "in a phone-sized window");
    await p.emulateMedia({ reducedMotion: "reduce" });
    await same(false, "with reduced motion switched on");
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await same(true, "with reduced motion switched off");
    await p.setViewportSize({ width: 844, height: 600 });
    await same(false, "on a screen too short for the story");
    // Below the story the reader keeps their place, also in a browser without scroll anchoring (Safari).
    for (const anchoring of [true, false]) {
      const reader = await open({ motion: true, path: "#resume" });
      if (!anchoring) await reader.addStyleTag({ content: "* { overflow-anchor: none !important; }" });
      const top = () => reader.evaluate(() => document.getElementById("resume").getBoundingClientRect().top);
      await still(reader);
      const before = await top();
      for (const [when, story, change] of [
        ["with reduced motion switched on", false, () => reader.emulateMedia({ reducedMotion: "reduce" })],
        ["with reduced motion switched off", true, () => reader.emulateMedia({ reducedMotion: "no-preference" })],
        ["in a window too short for the story", false, () => reader.setViewportSize({ width: 1440, height: 600 })],
        ["in a tall window again", true, () => reader.setViewportSize({ width: 1440, height: 900 })],
      ]) {
        await change();
        await reader.waitForFunction((s) => document.documentElement.classList.contains("story") === s, story);
        await reader.waitForTimeout(300);
        const moved = Math.round((await top()) - before);
        assert.ok(Math.abs(moved) <= 2, `someone reading Experience stays there ${when} (moved ${moved}px, scroll anchoring ${anchoring ? "on" : "off"})`);
      }
    }
    // Also when only the width changes and the layout stays: the line at mid-screen is still about there.
    for (const [name, opts, width, height] of [
      ["in the story", { motion: true, width: 1440, height: 900 }, 900, 900],
      ["on a stacked phone", { width: 390, height: 844, isMobile: true, hasTouch: true }, 844, 390],
    ]) {
      const reader = await open(opts);
      const job = reader.locator("#resume dd p").first();
      await job.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await still(reader);
      for (const [w, h] of [[width, height], [opts.width, opts.height]]) {
        await reader.setViewportSize({ width: w, height: h });
        await reader.waitForTimeout(400);
        const seen = await job.evaluate((el) => { const b = el.getBoundingClientRect(); return b.top >= document.querySelector(".top").getBoundingClientRect().bottom && b.bottom <= innerHeight; });
        assert.ok(seen, `someone reading Experience ${name} still sees it at ${w}x${h}`);
      }
    }
    // A chart has no offsetHeight, and a whole section can be what is at mid-screen, between its blocks.
    const turned = await open({ width: 390, height: 844, isMobile: true, hasTouch: true });
    const chart = turned.locator("#portfolio svg").first();
    await chart.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await still(turned);
    await turned.setViewportSize({ width: 844, height: 390 });
    await turned.waitForTimeout(400);
    const [middle, bottom] = await chart.evaluate((el) => { const b = el.getBoundingClientRect(); return [Math.round(b.top + b.height / 2), b.bottom]; });
    assert.ok(middle > 0 && middle < 390, `someone reading the chart on a phone still sees it when they turn it (its middle is at ${middle} of 390)`);
    assert.ok(bottom <= 391, `the turned phone shows the chart to its end (${bottom} of 390)`);
    const between = await open({ motion: true });
    const work = () => between.evaluate(() => document.getElementById("portfolio").getBoundingClientRect().top);
    await between.evaluate(() => scrollBy({ top: document.getElementById("portfolio").getBoundingClientRect().top + 40 - innerHeight / 2, behavior: "instant" }));
    await still(between);
    const was = await work();
    await between.setViewportSize({ width: 1430, height: 900 });
    await between.waitForTimeout(400);
    const jumped = Math.round((await work()) - was);
    assert.ok(Math.abs(jumped) <= 2, `the page stays put between two sections when the window gets 10px narrower (moved ${jumped}px)`);
    // With a dialog over the page, or the gap above the footer at mid-screen, there is no block to find: the last one is kept.
    const asker = await open({ motion: true, path: "#writing" });
    const list = () => asker.evaluate(() => document.getElementById("writing").getBoundingClientRect().top);
    await still(asker);
    const listWas = await list();
    await asker.locator(`#writing [data-find-ask-mode="find"]`).click();
    await asker.locator("dialog[open]").waitFor();
    for (const width of [1000, 1440]) {
      await asker.setViewportSize({ width, height: 900 });
      await asker.waitForTimeout(400);
    }
    await asker.keyboard.press("Escape");
    await asker.waitForTimeout(400);
    const listMoved = Math.round((await list()) - listWas);
    assert.ok(Math.abs(listMoved) <= 2, `closing Search after two resizes leaves the reader where they were (moved ${listMoved}px)`);
    const gap = await open({ width: 390, height: 844, isMobile: true, hasTouch: true });
    for (const above of [300, 30]) { // from the last section into the gap
      await gap.evaluate((px) => scrollBy({ top: document.querySelector(".end").getBoundingClientRect().top - px - innerHeight / 2, behavior: "instant" }), above);
      await still(gap);
    }
    const inGap = () => gap.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2) === document.body);
    const lastArticle = () => gap.locator("#writing .wr a").last().evaluate((el) => { const b = el.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; });
    assert.deepEqual([await inGap(), await lastArticle()], [true, true], "the gap above the footer is at mid-screen, the last article above it");
    await gap.setViewportSize({ width: 844, height: 390 });
    await gap.waitForTimeout(400);
    assert.ok(await lastArticle(), "turning the phone at the gap above the footer keeps the last article on screen");
    await gap.setViewportSize({ width: 390, height: 844 });
    await gap.waitForTimeout(400);
    assert.ok(await inGap(), "turning the phone back returns to the gap above the footer");
    // From the opening, the stacked page starts paused, like any other stacked page.
    const opening = await open({ motion: true });
    await still(opening);
    await opening.emulateMedia({ reducedMotion: "reduce" });
    await opening.waitForFunction(() => !document.documentElement.classList.contains("story"));
    assert.deepEqual(await current(opening), ["Then it stops, and asks you"], "stacked from the opening: the demo is paused");
    assert.deepEqual(await bars(opening), expected(demo.small), "stacked from the opening: the 20-task bars");
    assert.equal(await opening.locator("#stage").getAttribute("style"), null, "stacked from the opening: nothing of the story is left on the stage");
  },

  // Words over the photo, measured from pixels: the text's colour against the worst pixel behind each line.
  async "photo contrast"() {
    const tool = await open();
    for (const night of [false, true]) for (const [width, height] of [[390, 844], [1024, 768], [1440, 900]]) for (const motion of [true, false]) {
      const p = await open({ night, width, height, motion });
      for (const step of motion ? [0, 1, 3, 4, 5, "leaving"] : [0, "leaving"]) {
        // Leaving: the photo scrolls up until the dark coat, 64% of the way down it, is behind the header.
        if (step === "leaving") {
          await p.evaluate(() => {
            const photo = document.querySelector(".photo img").getBoundingClientRect();
            const story = document.getElementById("story");
            const pinned = document.documentElement.classList.contains("story") ? story.offsetTop + innerHeight * 0.62 * 6 : 0;
            scrollTo({ top: pinned + photo.top + photo.height * 0.64 - 34, behavior: "instant" });
          });
          await still(p);
        } else if (motion) await toStep(p, step);
        const lines = await p.evaluate(() => __texts().filter((el) => el.closest(".hero, .top") && el.checkVisibility({ visibilityProperty: true, opacityProperty: true })).flatMap((el) => {
          const words = document.createRange();
          return [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).flatMap((n) => { words.selectNodeContents(n); return [...words.getClientRects()]; })
            .map((b) => ({ name: __name(el), colour: __rgba(getComputedStyle(el).color), box: [Math.max(0, b.left), Math.max(el.closest(".top") ? 0 : 68, b.top), Math.min(innerWidth, b.right), Math.min(innerHeight, b.bottom)].map(Math.round) }));
        }).filter(({ box: [l, t, r, b] }) => r > l && b > t));
        assert.ok(lines.length >= 3 && lines.some(({ name }) => name.startsWith("a Tony Koo")), `text found at step ${step}, and in the header`);
        const hide = await p.addStyleTag({ content: ".hero, .hero *, .top, .top * { color: transparent !important; transition: none !important; animation: none !important; } .findAskLauncher { visibility: hidden; }" });
        const shot = (await p.screenshot()).toString("base64");
        await hide.evaluate((el) => el.remove());
        const faint = await tool.evaluate(async ([png, all]) => {
          const img = new Image();
          img.src = `data:image/png;base64,${png}`;
          await img.decode();
          const x = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }).getContext("2d", { willReadFrequently: true });
          x.drawImage(img, 0, 0);
          return all.map(({ name, colour, box: [l, t, r, b] }) => {
            const px = x.getImageData(l, t, r - l, b - t).data, a = colour[3] / 255;
            let worst = 21;
            for (let i = 0; i < px.length; i += 4) { const bg = [px[i], px[i + 1], px[i + 2]]; worst = Math.min(worst, __ratio(bg.map((v, k) => colour[k] * a + v * (1 - a)), bg)); }
            return [worst, name];
          }).filter(([w]) => w < 4.5).map(([w, n]) => `${n} ${w.toFixed(2)}`);
        }, [shot, lines]);
        assert.deepEqual(faint, [], `text over the photo, ${night ? "night" : "day"}, ${width}x${height}, ${motion ? "story" : "stacked"}, step ${step}`);
      }
    }
  },

  // Blocks below the story wait in grey and take their colour as they are reached.
  async "colour below"() {
    const p = await open({ motion: true });
    await p.waitForFunction(() => document.querySelectorAll(".tint.wait").length === document.querySelectorAll(".tint").length && document.querySelector(".tint"));
    await p.waitForFunction(() => getComputedStyle(document.querySelector(".wait .tb tbody tr")).opacity === "0"); // the fade to grey is over
    await p.emulateMedia({ media: "print" });
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".tint, .tint *")].filter((el) => { const cs = getComputedStyle(el); return cs.opacity !== "1" || cs.clipPath !== "none" || __rgba(cs.color)[3] === 0; }).map(__name)), [], "a printed page hides nothing that is still waiting");
    await p.emulateMedia({ media: "screen" });
    await p.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) { scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 60)); } });
    await p.waitForFunction(() => !document.querySelector(".tint.wait"), null, { timeout: 5000 });
    await p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect.target.closest?.(".tint")).map((a) => a.finished.catch(() => {}))));
    assert.deepEqual(await p.evaluate(() => __faint()), [], "every block is readable once lit");
    const reduced = await open();
    assert.equal(await reduced.locator(".tint.wait").count(), 0, "nothing waits in grey with reduced motion");
  },

  // Every state of the demo. The stacked page changes at once, so nothing is mid-change.
  async contrast() {
    await Promise.all([false, true].map(async (night) => {
      const p = await open({ night });
      const worst = async (stage) => assert.deepEqual(await p.evaluate(() => __faint()), [], `text contrast, ${night ? "night" : "day"}, ${stage}`);
      const click = (label) => p.locator("#btns button", { hasText: label }).first().click();
      await message(p, FIRST_PAUSE);
      await p.locator("#btns button").first().waitFor();
      await worst("paused");
      await click("Ship it now");
      await worst("shipped");
      await click("Run all 200");
      await message(p, RAN_ALL);
      await worst("200 tasks");
      await click("Keep the old one");
      await message(p, KEPT);
      await worst("kept");
      assert.equal(await p.evaluate(() => getComputedStyle(document.body).backgroundColor), night ? "rgb(11, 11, 11)" : "rgb(255, 255, 255)", "page background");
    }));
  },

  // One photo file per viewport, shown grey and, on a second copy, in colour.
  async photo() {
    await Promise.all([[390, 844, "portrait-1600.webp"], [1440, 900, "portrait-2600.webp"]].map(async ([width, height, file]) => {
      const p = await open({ width, height });
      const r = await p.locator(".photo img").evaluateAll((imgs) => Promise.all(imgs.map(async (i) => { await i.decode(); return [i.currentSrc.split("/").pop(), i.alt !== ""]; })));
      assert.deepEqual(r, [[file, true], [file, false]], `one file, one alt text, at ${width}`);
      const look = () => p.evaluate(() => [...[...document.querySelectorAll(".photo img")].map((i) => getComputedStyle(i).filter.includes("grayscale(1)")), Number(getComputedStyle(document.querySelector(".photo")).getPropertyValue("--colour"))]);
      assert.deepEqual(await look(), [true, false, 0], `grey while it waits, at ${width}`);
      // The chin is 60% of the way down the photo file. It must sit above the demo that follows.
      const face = await p.evaluate(() => { const b = document.querySelector(".photo img").getBoundingClientRect(); return document.querySelector(".act").getBoundingClientRect().top - (b.top + b.height * .6); });
      assert.ok(face > 0, `the demo cuts ${Math.round(-face)}px off the face at ${width}`);
      await p.locator("#btns button", { hasText: "Run all 200" }).click();
      assert.deepEqual(await look(), [true, false, 1], `in colour once it is checked, at ${width}`);
    }));
  },

  async "tap targets and text size"() {
    await Promise.all([[390, 844], [320, 640], [768, 1024], [1440, 900]].map(async ([width, height]) => {
      const p = await open({ width, height, isMobile: width < 768, hasTouch: width < 768 });
      await p.locator(".findAskLauncher").waitFor();
      const r = await p.evaluate(() => ({ small: __small(), tiny: __tiny() }));
      if (width < 768) assert.deepEqual(r.small, [], `tap targets are at least 44px at ${width}`);
      assert.deepEqual(r.tiny, [], `no text under 12px at ${width}`);
    }));
  },

  async "keyboard focus"() {
    await Promise.all(["", "about.html", "field.html"].flatMap((path) => [false, true].map(async (night) => {
      const p = await open({ night, path });
      await p.locator(".findAskLauncher").waitFor();
      const stops = [];
      for (let i = 0; i < 80; i++) {
        await p.keyboard.press("Tab");
        const stop = await p.evaluate(() => {
          const el = document.activeElement;
          if (el === document.body || el.dataset.seen) return null;
          el.dataset.seen = "1";
          const cs = getComputedStyle(el);
          return { name: __name(el), cls: el.className, id: el.id, theme: el.matches("[data-theme-toggle]"), ring: cs.outlineStyle === "none" || parseFloat(cs.outlineWidth) < 2 ? 0 : __ratio(__rgba(cs.outlineColor), __bg(el.parentElement)) };
        });
        if (!stop) break;
        stops.push(stop);
      }
      const label = `${path || "home"}, ${night ? "night" : "day"}`;
      assert.match(stops[0].name, /Skip to content$/, `the first Tab stop is the skip link (${label})`);
      assert.ok(stops.length >= (path ? 20 : 25) && stops.some((s) => s.cls === "findAskLauncher") && stops.some((s) => s.theme) && (path || ["button Run all 200", "button Ship it now"].every((name) => stops.some((s) => s.name === name))), `Tab reaches the whole page (${stops.length} stops, ${label})`);
      assert.deepEqual(stops.filter((s) => s.ring < 3).map((s) => `${s.name} ${s.ring.toFixed(2)}`), [], `focus rings are at least 3:1 (${label})`);
    })));
  },

  async "links without script"() {
    const p = await open({ javaScriptEnabled: false });
    assert.equal(await p.locator("button:visible").count(), 0, "buttons that need JavaScript are hidden");
    for (const id of ["portfolio", "resume", "writing", "contact"]) {
      await p.locator(`nav a[href="#${id}"]`).click();
      const { top, heading, atBottom } = await p.evaluate((i) => ({ top: document.getElementById(i).getBoundingClientRect().top, heading: document.querySelector(`#${i} h2`).getBoundingClientRect().top - document.querySelector(".top").getBoundingClientRect().bottom, atBottom: Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 1 }), id);
      assert.ok((top >= 0 && top <= 90) || (atBottom && top > 0 && top < 900), `#${id} lands under the sticky header after its nav link (top ${Math.round(top)})`);
      assert.ok(heading >= 0, `the header covers ${Math.round(-heading)}px of the heading of #${id}`);
    }
    const phone = await open({ javaScriptEnabled: false, width: 390, height: 844 });
    assert.ok(await phone.locator('nav a[href="#contact"]').isVisible(), "Contact is reachable on a phone");
    assert.equal(await phone.locator("button:visible").count(), 0, "no dead buttons on a phone");
  },

  // about.html and field.html hold what moved, in the homepage's look and to its standards.
  async "moved pages"() {
    const sections = { "about.html": ["about", "work-experience", "education", "skills", "projects", "reading", "certifications", "testimonials", "contact"], "field.html": ["log", "contact"] };
    await Promise.all(Object.entries(sections).flatMap(([path, ids]) => [[320, 640], [390, 844], [768, 1024], [1440, 900]].flatMap(([width, height]) => [false, true].map(async (night) => {
      const p = await open({ path, night, width, height, isMobile: width < 768, hasTouch: width < 768 });
      await p.locator(".findAskLauncher").waitFor();
      const r = await p.evaluate((all) => ({
        h1: document.querySelectorAll("h1").length,
        missing: all.filter((id) => !document.getElementById(id)),
        folded: document.querySelectorAll("details").length,
        skipped: [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter((h) => !h.closest("dialog")).filter((h, i, all) => i && h.tagName[1] - all[i - 1].tagName[1] > 1).map(__name),
        self: [...document.querySelectorAll("a[href]")].filter((a) => a.getAttribute("href") === location.pathname.split("/").pop()).map(__name),
        canonical: document.querySelector("link[rel=canonical]")?.href,
        old: [...document.querySelectorAll("script[src], link[rel=stylesheet]")].map((el) => el.src || el.href).filter((u) => /jquery|bootstrap|fancybox|fontawesome|all\.min|typed|site-theme/i.test(u)),
        sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        ground: getComputedStyle(document.body).backgroundColor,
        faint: __faint(),
        small: __small(),
        tiny: __tiny(),
      }), ids);
      const phone = width < 768;
      assert.deepEqual({ ...r, small: phone ? r.small : [] }, { h1: 1, missing: [], folded: 0, skipped: [], self: [], canonical: `https://lmdlifers.github.io/TonyKoo/${path}`, old: [], sideways: false, ground: night ? "rgb(11, 11, 11)" : "rgb(255, 255, 255)", faint: [], small: [], tiny: [] }, `${path} at ${width}, ${night ? "night" : "day"}`);
    }))));
  },

  // Nothing was lost in the move.
  async "about page contents"() {
    const p = await open({ path: "about.html" });
    const visible = (sel) => p.locator(`${sel}:visible`).allTextContents();
    assert.deepEqual(await visible("#projects dt"), [
      "IBKR Mean-Reversion Trading Prototype", "RentLock: Smart Contract Escrow dApp", "Smoodee: Sustainable Food Tech Startup", "Loan Default Analytics Pipeline",
      "FairTracker: Event Management & Analytics Platform", "WelfareHome: Social Impact Web Platform", "Black-Scholes Options Analytics Dashboard",
      "Designing Human-in-the-Loop AI Systems for Sensitive Data",
    ], "seven projects and the technical note");
    assert.equal(new Set(await visible("#reading .books h4")).size, 14, "14 books");
    assert.equal((await visible("#certifications dt")).length, 3, "3 certifications");
    assert.equal((await visible("#testimonials blockquote")).length, 3, "3 testimonials");
  },

  // Links to sections that moved off the homepage still reach them.
  async "old bookmarks"() {
    const moved = { reading: "about.html#reading", testimonials: "about.html#testimonials", certifications: "about.html#certifications", about: "about.html#about", log: "log.html" };
    await Promise.all(Object.entries(moved).map(async ([id, target]) => {
      const p = await open({ path: `#${id}` });
      await p.waitForURL(`${base}/${target}`, { timeout: 5000 });
      assert.equal((await p.request.get(p.url())).status(), 200, `${target} exists`);
      const q = await open();
      const before = await q.evaluate((h) => { location.hash = h; return history.length; }, id);
      await q.waitForURL(`${base}/${target}`, { timeout: 5000 });
      assert.equal(await q.evaluate(() => history.length), before, `#${id} moves on without adding a step to Back`);
    }));
  },

  async links() {
    const read = (f) => fs.readFileSync(new URL(f, root), "utf8");
    const resolve = (from, href) => { const u = new URL(href, `http://site/${from}`); const f = decodeURIComponent(u.pathname.slice(1)); return [f === "" || f.endsWith("/") ? f + "index.html" : f, u.hash.slice(1)]; };
    const hrefs = (f) => [...read(f).matchAll(/\s(?:href|src)="([^"]+)"/g)].map((m) => m[1]).filter((h) => !/^(https?:|mailto:|data:|\/\/)/.test(h));
    for (const page of ["index.html", "about.html", "field.html"]) for (const href of hrefs(page)) {
      const [file, id] = resolve(page, href);
      assert.ok(fs.existsSync(new URL(file, root)), `${page} links to ${href}, which is missing`);
      if (id && file.endsWith(".html")) assert.ok(read(file).includes(`id="${id}"`), `${page} links to ${href}, but there is no such section`);
    }
    for (const page of ["index.html", "about.html", "field.html"]) assert.deepEqual([...new Set([...read(page).matchAll(/mailto:([^"]*)/g)].map((m) => m[1]))], ["tonykooyelong@gmail.com"], `${page} has one email address, the right one`);
    const home = read("index.html");
    for (const f of execFileSync("git", ["ls-files", "*.html"], { cwd: root, encoding: "utf8" }).trim().split("\n")) for (const href of hrefs(f)) {
      const [file, id] = resolve(f, href);
      if (file === "index.html" && id) assert.ok(home.includes(`id="${id}"`), `${f} links to homepage #${id}, which is missing`);
    }
  },

  async "storage blocked"() {
    const p = await open({ before: (page) => page.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } })) });
    const dark = () => p.evaluate(() => document.body.classList.contains("dark-mode"));
    await p.locator("[data-theme-toggle]").click();
    assert.equal(await dark(), true, "night");
    await p.locator("[data-theme-toggle]").click();
    assert.equal(await dark(), false, "day again");
  },
};

const failed = [];
try {
  for (const name of Object.keys(checks)) {
    await checks[name]().catch((error) => { failed.push(name); console.error(`FAIL ${name}: ${error.message}\n`); });
    await Promise.all(browser.contexts().map((ctx) => ctx.close())); // or dozens of pages are still open by the end
  }
} finally {
  await browser.close();
}
assert.deepEqual(failed, [], "failed home checks");
console.log(`Home checks passed: ${Object.keys(checks).join(", ")}.`);
