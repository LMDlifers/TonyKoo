import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const html = fs.readFileSync(new URL('../field.html', import.meta.url), 'utf8');
assert.match(html, /class="fieldScene" data-season="summer" data-cast="work"/);
assert.match(html, /data-season-choice="summer"/);
assert.match(html, /data-season-choice="snow"/);
assert.match(html, /data-cast-choice="work"/);
assert.match(html, /data-cast-choice="ideas"/);
assert.match(html, /data-cast-choice="methods"/);
const stations = [...html.matchAll(/<a\b([^>]*class="personaStation"[^>]*)>([\s\S]*?)<\/a>/g)];
assert.equal(stations.length, 8, 'Eight native persona links across three casts');
for (const [index, [, attrs, body]] of stations.entries()) {
  const [persona, href, label] = [['ai-engineer','index.html#portfolio','AI Engineer · Projects'],['researcher','research/','Researcher · Research'],['student','index.html#resume','Student · Background'],['writer','index.html#writing','Writer · Writing'],['reader','about.html#reading','Reader · Reading'],['quant','index.html#portfolio','Quant · Projects'],['architect','research/how-to-choose-a-system-boundary.html','Architect · Systems'],['investor','research/how-to-decide-under-uncertainty.html','Investor · Decisions']][index];
  assert.ok(attrs.includes(`data-persona="${persona}"`) && attrs.includes(`href="${href}"`));
  const [role, dest] = label.split(' · ');
  assert.match(body, new RegExp(`personaRole">${role}</span>\\s*<span class="personaDest">${dest}</span>`), `Missing visible label: ${label}`);
  assert.match(body, /class="personaStill"[^>]*alt=""/);
}

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '/Users/kootony/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const base = process.env.SITE_BASE_URL || 'http://localhost:8000';
try {
  for (const width of [1440, 1024, 768, 390, 320]) {
    for (const dark of [false, true]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      await page.goto(`${base}/field.html`);
      await page.evaluate(isDark => document.body.classList.toggle('dark-mode', isDark), dark);
      await page.locator('.fieldScene').scrollIntoViewIfNeeded();
      await page.evaluate(() => document.fonts.ready);
      // Sprites may still be decoding on a busy machine: wait for them rather than sampling early.
      await page.waitForFunction(() => [...document.querySelectorAll('.personaStill')].every(img => img.complete), null, { timeout: 15000 }).catch(() => {});
      const geometry = await page.evaluate(() => {
        const rect = el => el.getBoundingClientRect().toJSON();
        return {
          overflow: document.documentElement.scrollWidth > innerWidth,
          intro: rect(document.querySelector('.fieldIntro')),
          world: rect(document.querySelector('.fieldWorld')),
          targets: [...document.querySelectorAll('.personaStation:not([hidden])')].map(rect),
          images: [...document.querySelectorAll('.personaStill')].map(img => img.complete && img.naturalWidth > 0),
          map: getComputedStyle(document.querySelector('.fieldWorld')).backgroundImage,
        };
      });
      assert.equal(geometry.overflow, false, `Overflow at ${width}`);
      assert.ok(geometry.images.every(Boolean), `Missing sprites at ${width}`);
      assert.equal(geometry.targets.length, 3, `Work cast shows three characters at ${width}`);
      assert.match(geometry.map, dark ? /field-summer-night\.svg/ : /field-summer\.svg/);
      assert.ok(geometry.intro.right <= geometry.world.left || geometry.intro.bottom <= geometry.world.top, `Intro overlaps world at ${width}`);
      for (const [index, target] of geometry.targets.entries()) {
        assert.ok(target.width >= 44 && target.height >= 44, `Touch target at ${width}`);
        for (const other of geometry.targets.slice(index + 1)) {
          assert.ok(target.right <= other.left || other.right <= target.left || target.bottom <= other.top || other.bottom <= target.top, `Persona overlap at ${width}`);
        }
      }
      if (width <= 390) {
        const covered = await page.evaluate(() => {
          const launcher = document.querySelector('.findAskLauncher')?.getBoundingClientRect();
          if (!launcher) return false;
          return [...document.querySelectorAll('.personaStation, .fieldSelectionCard:not([hidden])')].some(el => {
            const r = el.getBoundingClientRect();
            return r.left < launcher.right && r.right > launcher.left && r.top < launcher.bottom && r.bottom > launcher.top;
          });
        });
        assert.equal(covered, false, `Chat launcher covers field controls at ${width}`);
        await page.locator('[data-persona="student"]').click();
        const status = await page.locator('.fieldSelectionStatus').evaluate(el => ({ hidden: el.hidden, text: el.textContent.trim() }));
        assert.ok(status.hidden || status.text.length > 0, `Selection status is never visible and empty at ${width}`);
        assert.equal(await page.locator('.fieldSelectionCard').isVisible(), true);
        assert.equal(await page.locator('.findAskLauncher').isVisible(), false, `Chat launcher yields to the selected character card at ${width}`);
        await page.locator('.fieldSelectionClose').click();
        assert.equal(await page.locator('.findAskLauncher').isVisible(), true, `Chat launcher returns after closing the card at ${width}`);
      }
      const first = page.locator('.personaStation').first();
      await first.focus();
      // Browsers draw the focus ring for keyboard focus, so arrive by keyboard: step away and back.
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      assert.equal(await first.evaluate(el => document.activeElement === el), true, `Keyboard focus returns to the first character at ${width}`);
      assert.ok(await first.evaluate(el => getComputedStyle(el).outlineStyle !== 'none' && parseFloat(getComputedStyle(el).outlineWidth) >= 3), `Focus indicator at ${width}`);
      assert.equal(await page.locator('.personaAnimated').first().isVisible(), false);
      assert.equal(await page.locator('.personaStill').first().isVisible(), true);
      await page.locator('[data-cast-choice="ideas"]').click();
      assert.equal(await page.locator('.fieldScene').getAttribute('data-cast'), 'ideas');
      assert.deepEqual(await page.locator('.personaStation:visible').evaluateAll(els => els.map(el => el.dataset.persona)), ['researcher','writer','reader']);
      if (width >= 1024) {
        await page.locator('[data-persona="researcher"]').click();
        assert.match(await page.locator('.fieldSelectionStatus').textContent(), /^Latest: .+, added \d{1,2} [A-Z][a-z]{2} \d{4}$/, `Researcher card shows its latest dated entry at ${width}`);
        await page.locator('.fieldSelectionClose').click();
      }
      await page.locator('[data-persona="writer"]').click();
      assert.equal(await page.locator('.fieldSelectionLink').getAttribute('href'), 'index.html#writing');
      await page.locator('[data-cast-choice="work"]').click();
      assert.equal(await page.locator('.fieldSelectionCard').isVisible(), false, 'Cast change closes the destination card');
      assert.deepEqual(await page.locator('.personaStation:visible').evaluateAll(els => els.map(el => el.dataset.persona)), ['ai-engineer','researcher','student']);
      await page.locator('[data-cast-choice="methods"]').click();
      assert.deepEqual(await page.locator('.personaStation:visible').evaluateAll(els => els.map(el => el.dataset.persona)), ['quant','architect','investor']);
      const methodsOverlap = await page.locator('.personaStation:visible').evaluateAll(els => {
        const boxes = els.map(el => el.getBoundingClientRect());
        return boxes.some((a, index) => boxes.slice(index + 1).some(b => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top));
      });
      assert.equal(methodsOverlap, false, `Methods cast characters stay separate at ${width}`);
      await page.locator('[data-persona="architect"]').click();
      assert.equal(await page.locator('.fieldSelectionLink').getAttribute('href'), 'research/how-to-choose-a-system-boundary.html');
      await page.locator('[data-cast-choice="work"]').click();
      await page.close();
    }
  }

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${base}/field.html`);
  const scene = page.locator('.fieldScene');
  await scene.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('.fieldScene').dataset.active === 'true');
  await page.locator('[data-persona="ai-engineer"]').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.fieldSelectionCard').isVisible(), true);
  await page.locator('.fieldSelectionLink').click();
  await page.waitForURL('**/index.html#portfolio');
  await page.goto(`${base}/field.html`);
  await page.locator('[data-cast-choice="methods"]').click();
  await page.locator('[data-persona="quant"]').click();
  await page.locator('.fieldSelectionLink').click();
  await page.waitForURL('**/index.html#portfolio');
  await page.goto(`${base}/field.html`);
  await page.waitForFunction(() => document.querySelector('.fieldScene').dataset.active === 'true');
  await page.setViewportSize({ width: 1440, height: 600 }); // short enough for the page to scroll right past the field
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForFunction(() => document.querySelector('.fieldScene').dataset.active === 'false');
  await page.close();

  const native = await browser.newPage({ javaScriptEnabled: false });
  await native.goto(`${base}/field.html`);
  assert.equal(await native.locator('.personaStation:visible').count(), 3);
  assert.equal(await native.locator('.fieldFallbackLinks a').count(), 5);
  assert.equal(await native.locator('.fieldFallbackLinks a').first().getAttribute('href'), 'index.html#writing');
  assert.equal(await native.locator('.fieldFallbackLinks a').last().getAttribute('href'), 'research/how-to-decide-under-uncertainty.html');
  await native.setViewportSize({ width: 320, height: 640 });
  const small = await native.evaluate(() => ({ width: document.documentElement.scrollWidth, heights: [...document.querySelectorAll('.fieldFallbackLinks a')].map((a) => a.getBoundingClientRect().height) }));
  assert.equal(small.width, 320, 'without its script the field fits a small phone');
  assert.ok(small.heights.every((h) => h >= 44), `without its script the field links are 44px targets (${small.heights})`);
  await native.locator('[data-persona="ai-engineer"]').click();
  assert.match(native.url(), /\/index\.html#portfolio$/);
  await native.close();

  // Space opens a card, as it would a button.
  const keys = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await keys.goto(`${base}/field.html`);
  await keys.locator('[data-persona="ai-engineer"]').focus();
  await keys.keyboard.press('Space');
  await keys.waitForTimeout(200);
  assert.equal(await keys.locator('.fieldSelectionCard').isVisible(), true, "Space opens a field character's card");
  // The pixel face is an accent: the field's own titles only.
  const pixel = await keys.evaluate(() => [...document.querySelectorAll('body *')]
    .filter(el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && /^"?Pixelify Sans/.test(getComputedStyle(el).fontFamily) && !el.matches('.fieldToolbarTitle, .fieldSelectionTitle'))
    .map(el => `${el.tagName}.${el.className}`));
  assert.deepEqual(pixel, [], 'Pixelify Sans only inside the field');
  await keys.close();

  // Phone flows: tapping a character shows its card on screen, and never jumps the page away.
  for (const [width, height] of [[390, 844], [320, 640]]) {
    const phone = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    await phone.goto(`${base}/field.html`);
    await phone.waitForFunction(() => document.querySelector('.fieldScene')?.dataset.active !== undefined);
    await phone.locator('[data-cast-choice="ideas"]').tap();
    await phone.locator('[data-persona="reader"]').tap();
    await phone.waitForTimeout(700);
    assert.equal(await phone.locator('.fieldSelectionCard').isVisible(), true, `the Reader card opens at ${width}`);
    const card = await phone.locator('.fieldSelectionCard').evaluate(el => el.getBoundingClientRect().toJSON());
    // Rounded because pages scroll in whole pixels but lay out in 64ths: at 390 the card rests at 844.016 of 844.
    assert.ok(card.top >= 0 && Math.round(card.bottom) <= height, `the field card is fully on screen at ${width}x${height} (${Math.round(card.top)}-${Math.round(card.bottom)})`);
    assert.equal(phone.url(), `${base}/field.html`, `tapping a character does not jump to its destination at ${width}`);
    const small = await phone.locator('.fieldCastChoices button, .fieldSeasonChoices button').evaluateAll(els => els.map(el => el.getBoundingClientRect()).filter(r => r.height < 43.5 || r.width < 43.5).length);
    assert.equal(small, 0, `field buttons are 44px at ${width}`);
    await phone.close();
  }
  console.log('Portfolio field responsive, theme, keyboard, offscreen and no-JS checks passed.');
} finally { await browser.close(); }
