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

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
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
const buttons = (p) => p.locator("#btns button").allTextContents();
const bars = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll("#bars [data-k]")].map((r) => [r.dataset.k, [Number(getComputedStyle(r.querySelector("i")).getPropertyValue("--v")), r.querySelector(".v").textContent.trim()]])));
const expected = (days, plus = "") => Object.fromEntries(Object.entries(days).map(([k, v]) => [k, [v, `${v}${plus} days`]]));
// The query, its highlight and its opacity once any fade has finished.
const sql = (p) => p.locator("#sql").evaluate(async (el) => { await Promise.all(el.getAnimations().map((a) => a.finished)); return [el.textContent, el.querySelector("mark")?.textContent, getComputedStyle(el).opacity]; });
const shown = (run) => [run.sql, run.mark, "1"];
const current = (p) => p.locator('#beats [aria-current="step"] h2').allTextContents();
const message = (p, text) => p.locator("#msg").filter({ hasText: text }).waitFor({ timeout: 5000 });
// The demo's sentences in full, with the numbers written out, so a wrong template or a wrong figure shows.
const FIRST_PAUSE = "Check this first. I left out 57 patients who are still waiting, and 37 of them are at South.";
const APPROVED = "Delivered with its warning attached: South is fastest at 30 days, not counting 57 patients still waiting.";
const SENT_BACK = "South: at least 54 days. North is fastest, at 36 or more.";
const DELIVERED = "Delivered, with your correction on record.";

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
    assert.doesNotMatch(r.body, /job[- ]hunt|open to work|seeking|looking for (a )?(role|job)/i, "nothing says Tony is job-hunting");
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
    assert.deepEqual(await buttons(p), ["Send it back", "Approve"], "two choices");
    assert.deepEqual(await sql(p), shown(demo.first), "the SQL");
    await choose("Approve", APPROVED);
    assert.deepEqual(await buttons(p), ["Send it back instead"], "one way back after approving");
    await choose("Send it back instead", SENT_BACK);
    assert.equal((await bars(p)).South[1], "54+ days", "South after everyone is counted");
    assert.deepEqual(await sql(p), shown(demo.rerun), "the new SQL");
    await choose("Approve", DELIVERED);
    assert.deepEqual(await buttons(p), ["Start over"], "delivered");
    await choose("Start over", FIRST_PAUSE);
    assert.deepEqual(await buttons(p), ["Send it back", "Approve"], "back at the first pause");
    await choose("Send it back", SENT_BACK);
  },

  async "current step"() {
    const p = await open();
    await message(p, FIRST_PAUSE);
    await p.locator("#btns button").first().waitFor();
    assert.deepEqual(await current(p), ["Then it stops, and asks you"], "the paused beat is marked");
    assert.equal(await p.locator("#beats li:visible").count(), 1, "only the current beat shows");
    await p.locator("#btns button", { hasText: "Send it back" }).click();
    assert.deepEqual(await current(p), ["Checked, the answer flips"], "the rerun beat is marked");
    assert.equal(await p.locator("#beats li:visible").count(), 1, "only the current beat shows after the rerun");
  },

  async "demo numbers"() {
    const p = await open();
    const firstPause = async (when) => {
      await message(p, FIRST_PAUSE);
      assert.deepEqual(await bars(p), expected(demo.first.days), `first bars, ${when}`);
      assert.deepEqual(await sql(p), shown(demo.first), `first SQL and its highlight, ${when}`);
    };
    const click = (label) => p.locator("#btns button", { hasText: label }).click();
    await firstPause("on load");
    const third = await p.locator("#beats li").nth(2).textContent();
    assert.ok(third.includes(String(demo.total)) && third.includes(`${demo.first.days.South} days`), `the third beat carries the data's numbers: ${third}`);
    await click("Send it back");
    await message(p, SENT_BACK);
    assert.deepEqual(await bars(p), expected(demo.rerun.days, "+"), "rerun bars");
    assert.deepEqual(await sql(p), shown(demo.rerun), "rerun SQL and its highlight");
    await click("Approve");
    await message(p, DELIVERED);
    await click("Start over");
    await firstPause("after Start over");
  },

  async "one rerun"() {
    const p = await open();
    await p.locator("#btns button").first().waitFor();
    await p.evaluate(() => {
      window.__runs = [];
      new MutationObserver(() => window.__runs.push(document.getElementById("msg").textContent)).observe(document.getElementById("msg"), { childList: true, characterData: true, subtree: true });
      const send = document.querySelector("#btns button");
      send.click();
      send.click();
    });
    await message(p, SENT_BACK);
    assert.equal(await p.evaluate(() => window.__runs.filter((t) => t.startsWith("South: at least")).length), 1, "two clicks, one result");
    // The next button appears under the pointer: a real double click must not press it as well.
    await p.locator("#btns button", { hasText: "Approve" }).dblclick();
    await message(p, DELIVERED);
    assert.deepEqual(await buttons(p), ["Start over"], "a double click on Approve delivers once and does not start over");
    await p.waitForTimeout(700); // past the double-click time
    await p.locator("#btns button").click();
    await message(p, FIRST_PAUSE);
    await p.locator("#btns button", { hasText: "Approve" }).dblclick();
    assert.equal(await p.locator("#msg").textContent(), APPROVED, "a double click on the first Approve does not send it back");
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
  },

  async "no script"() {
    const cases = { "JavaScript off": { javaScriptEnabled: false }, "agent-demo.mjs blocked": { before: (page) => page.route("**/agent-demo.mjs", (r) => r.abort()) } };
    await Promise.all(Object.entries(cases).map(async ([name, opts]) => {
      const p = await open({ motion: true, ...opts });
      for (const text of ["Which clinic treats patients fastest after a referral?", FIRST_PAUSE]) assert.ok(await p.locator("#demo").getByText(text).isVisible(), `${name}: "${text}" is visible`);
      assert.ok(await p.locator("#sql").isVisible(), `${name}: the SQL is visible`);
      assert.deepEqual(await sql(p), shown(demo.first), `${name}: the SQL`);
      assert.deepEqual(await current(p), ["Then it stops, and asks you"], `${name}: the current step is marked`);
      assert.equal(await p.evaluate(() => document.documentElement.classList.contains("story")), false, `${name}: stacked, not the story`);
      assert.deepEqual(await bars(p), expected(demo.first.days), `${name}: the bars`);
      assert.ok((await p.locator("#bars i").evaluateAll((els) => els.map((i) => i.getBoundingClientRect().width))).every((w) => w > 20), `${name}: the bars have length`);
      assert.deepEqual(await buttons(p), [], `${name}: no buttons that do nothing`);
      assert.equal(await p.locator("#again").isVisible(), false, `${name}: no dead race button`);
      assert.equal(await p.getByText(REAL_TIME).isVisible(), false, `${name}: the bars are still, so nothing says they run`);
    }));
  },

  async "reduced motion"() {
    const p = await open();
    assert.deepEqual(await buttons(p), ["Send it back", "Approve"], "the paused state shows at once");
    const r = await p.evaluate(() => ({ moving: document.getAnimations().filter((a) => a.playState === "running" && a.timeline === document.timeline).length, bars: [...document.querySelectorAll("#bars i")].map((i) => Math.round(58 * i.getBoundingClientRect().width / i.parentElement.getBoundingClientRect().width)), race: [...document.querySelectorAll("#race i")].map((i) => Math.round(100 * i.getBoundingClientRect().width / i.parentElement.getBoundingClientRect().width)) }));
    assert.deepEqual(r, { moving: 0, bars: Object.values(demo.first.days), race: [100, 14] }, "nothing moves and every bar is at its final length");
    assert.equal(await p.getByText(REAL_TIME).isVisible(), false, "the race bars are still, so nothing says they run");
  },

  async layout() {
    await Promise.all([[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900]].map(async ([width, height]) => {
      const p = await open({ width, height });
      const r = await p.evaluate(() => {
        const box = document.getElementById("sql");
        return { sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth, tall: document.documentElement.scrollHeight, cut: (({ left, right }) => [...document.querySelectorAll("#btns button")].filter((b) => { const r = b.getBoundingClientRect(); return r.left < left || r.right > right; }).map(__name))(document.getElementById("demo").getBoundingClientRect()), arrows: [...document.querySelectorAll(".flow li")].map((li) => getComputedStyle(li, "::after").content.replaceAll('"', "")).join(" "), sql: { scrolls: box.scrollWidth > box.clientWidth, overflow: getComputedStyle(box).overflowX, tab: box.tabIndex, page: box.getBoundingClientRect().right <= innerWidth } };
      });
      assert.equal(r.sideways, false, `no sideways page scroll at ${width}`);
      assert.ok(r.sql.page, `the SQL box stays on screen at ${width}`);
      assert.deepEqual(r.cut, [], `both choices are inside the demo at ${width}`); // it hides what sticks out
      assert.equal(r.arrows, width > 680 ? "→ → none → → none" : "↓ ↓ ↓ ↓ ↓ none", `the flow's arrows lead to the next box at ${width}`);
      if (width === 320) assert.deepEqual([r.sql.scrolls, r.sql.overflow, r.sql.tab], [true, "auto", 0], "at 320 the SQL scrolls in its own box, which the keyboard reaches");
      const max = { 390: 9500, 1440: 7000 }[width];
      if (max) assert.ok(r.tall <= max, `the page is ${r.tall}px tall at ${width}; budget ${max}`);
    }));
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
      await click("Approve");
      await worst("approved");
      await click("Send it back");
      await message(p, SENT_BACK);
      await worst("rerun paused");
      await click("Approve");
      await message(p, DELIVERED);
      await worst("delivered");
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
      await p.locator("#btns button", { hasText: "Send it back" }).click();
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
      assert.ok(stops.length >= (path ? 20 : 25) && stops.some((s) => s.cls === "findAskLauncher") && stops.some((s) => s.theme) && (path || stops.some((s) => s.id === "sql")), `Tab reaches the whole page (${stops.length} stops, ${label})`);
      assert.deepEqual(stops.filter((s) => s.ring < 3).map((s) => `${s.name} ${s.ring.toFixed(2)}`), [], `focus rings are at least 3:1 (${label})`);
    })));
  },

  async "links without script"() {
    const p = await open({ javaScriptEnabled: false });
    assert.equal(await p.locator("button:visible").count(), 0, "buttons that need JavaScript are hidden");
    for (const id of ["portfolio", "resume", "writing", "contact"]) {
      await p.locator(`nav a[href="#${id}"]`).click();
      const { top, atBottom } = await p.evaluate((i) => ({ top: document.getElementById(i).getBoundingClientRect().top, atBottom: Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 1 }), id);
      assert.ok((top >= 0 && top <= 90) || (atBottom && top > 0 && top < 900), `#${id} lands under the sticky header after its nav link (top ${Math.round(top)})`);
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

// The checks that watch the clock run first, so load cannot make them late.
const CLOCK = ["race"];
const failed = [];
const run = (names) => Promise.all(names.map((name) => checks[name]().catch((error) => { failed.push(name); console.error(`FAIL ${name}: ${error.message}\n`); })));
try {
  await run(CLOCK);
  for (const name of Object.keys(checks)) if (!CLOCK.includes(name)) await run([name]);
} finally {
  await browser.close();
}
assert.deepEqual(failed, [], "failed home checks");
console.log(`Home checks passed: ${Object.keys(checks).join(", ")}.`);
