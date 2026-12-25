import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const html = read("../index.html");
const about = read("../about.html");
const field = read("../field.html");
const js = read("../js/script.js");
const cssDir = new URL("../css/", import.meta.url);
const css = fs
  .readdirSync(cssDir)
  .filter((f) => f.endsWith(".css") && !["all.min.css", "superslides.css"].includes(f))
  .map((f) => fs.readFileSync(new URL(f, cssDir), "utf8"))
  .join("\n");

assert.doesNotMatch(html, /heroGuideLine/, "hero offers projects or contact, not chat");
assert.doesNotMatch(html, /<a class="nav-link" href="chat\/"/, "no Chat link in the nav; the Ask launcher covers it");

assert.doesNotMatch(html, /heroGuideLine|heroEyebrow|projectDeckEyebrow|sectionKicker|bookCarouselEyebrow/, "no eyebrow markup left");
assert.doesNotMatch(css, /\.heroGuideLine|\.heroEyebrow|\.sectionKicker|\.projectDeckEyebrow|\.bookCarouselEyebrow/, "no eyebrow css left");
for (const page of [html, about, field]) for (const [, inner] of page.matchAll(/<h4\b[^>]*>([\s\S]*?)<\/h4>/g)) assert.doesNotMatch(inner, /<(em|i)\b/, "no italics or icon-font <i> inside h4");
assert.doesNotMatch(html, /class="dot |console-dots/, "no decorative window dots");
assert.match(about, /<h2 class="h3">Data Scientist Intern, SKEZI<\/h2>/, "role reads as a phrase");
assert.doesNotMatch(html, /Explore the AI Engineering Research[^<]*→/, "no glued arrow");
for (const page of [html, about, field]) assert.doesNotMatch(page, /&bull;|[·•]/, "no middle-dot meta strings");

assert.match(field, /class="fieldScene"/, "field scene on its own page");
assert.doesNotMatch(html, /class="fieldScene"|<section id="field"/, "no field on the homepage");
assert.match(field, /<h2 id="fieldHeading"/, "field keeps its h2 heading");

assert.doesNotMatch(css, /#portfolioField[^{]*\{[^}]*\d+vh/, "hero min-height uses svh");


assert.doesNotMatch(css, /transition:\s*all/, "no transition: all");
assert.doesNotMatch(css, /(^|\})\s*(html|body)[^{]*\{[^}]*overflow-x:\s*hidden/m, "html/body use overflow-x: clip");
assert.doesNotMatch(css, /min-height:\s*calc\(100vh/, "hero uses svh");
for (const sel of ["bookStage", "fieldWorld"]) {
  const rules = [...css.matchAll(new RegExp(`\\.${sel}\\s*\\{[^}]*grid-template-columns:([^;]*);`, "g"))];
  for (const [, cols] of rules) assert.doesNotMatch(cols.replace(/minmax\([^)]*\)/g, ""), /\b1fr/, `${sel} image track uses minmax(0, 1fr)`);
}
assert.doesNotMatch(css, /(^|\})\s*\.resumeSubsection\s*\{[^}]*opacity:\s*0/m, "resume visible without JS");
assert.match(html, /documentElement\.classList\.add\('js'\)/, "js class set in head");



assert.match(html, /<a href="colophon\.html"/, "homepage links the colophon");
assert.ok(fs.existsSync(new URL("../colophon.html", import.meta.url)), "colophon page exists");

const homeCss = ["style.css", "site-theme.css", "base.css", "home.css", "about.css", "portfolio-field.css", "log.css"].map((f) => read(`../css/${f}`)).join("\n");
assert.doesNotMatch(homeCss, /text-transform:\s*uppercase/, "homepage labels, nav and titles use sentence case");
assert.doesNotMatch(html, /class="projectDeckHeader"/, "no empty projects header box");
assert.doesNotMatch(css, /\.sectionTitle::after/, "no bar under section titles");

const colophon = read("../colophon.html");
assert.doesNotMatch(colophon, /every date on the site/i, "colophon does not overclaim date checks");
assert.doesNotMatch(colophon, /loads every page/i, "colophon does not overclaim page coverage");
assert.doesNotMatch(colophon, /The reports carry the same note/i, "colophon does not claim every report has the note");
assert.doesNotMatch(colophon.slice(colophon.indexOf("<main")), /Karla/, "colophon prose names the current typefaces");
assert.match(colophon, /Pixelify Sans/, "colophon names the display face");
assert.match(colophon, /Schibsted Grotesk/, "colophon names the newer pages' typeface");
assert.doesNotMatch(colophon, /field (on the homepage|in the hero)/i, "colophon says where the field is now");

// Karla is retired on every page; pages styled with var(--font-body) load the token's definition.
const tracked = execFileSync("git", ["ls-files", "*.html"], { cwd: new URL("..", import.meta.url), encoding: "utf8" }).trim().split("\n");
const tokenCss = new Set(fs.readdirSync(cssDir).filter((f) => f.endsWith(".css") && /var\(--font-body\)/.test(fs.readFileSync(new URL(f, cssDir), "utf8"))));
for (const f of tracked) {
  const page = read(`../${f}`);
  assert.doesNotMatch(page, /Karla/, `${f}: no Karla`);
  const links = [...page.matchAll(/href="([^"]*css\/([^"/]+\.css))"/g)].map((m) => m[2]);
  if (links.some((l) => tokenCss.has(l))) {
    const theme = links.filter((l) => ["site-theme.css", "base.css"].includes(l));
    assert.equal(theme.length, 1, `${f}: uses --font-body, so it loads site-theme.css or base.css`);
    const face = theme[0] === "base.css" ? "Schibsted\\+Grotesk" : "Lato";
    // Shared conversations make no third-party requests (no-referrer page), so they fall back to system-ui.
    if (f !== "chat/shared.html") assert.match(page, new RegExp(`fonts\\.googleapis\\.com/css2\\?(?:[^"]*&)?family=${face}`), `${f}: uses --font-body, so it loads ${face}`);
  }
}
assert.doesNotMatch(css, /Karla/, "no Karla in our CSS");

// Hover colours only on devices that hover, so a tap never leaves a stuck colour.
// Brace scan: every rule naming one of these hovers sits inside @media (hover: hover),
// unless it only resets transform.
let hoverRules = 0;
const HOVERS = /(\.btn(?:\.alt)?|\.contactLink|\.fieldCastChoices button|\.fieldSeasonChoices button):hover(?!::)/;
for (const f of fs.readdirSync(cssDir).filter((f) => f.endsWith(".css") && !["all.min.css", "superslides.css"].includes(f))) {
  const src = fs.readFileSync(new URL(f, cssDir), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const stack = [];
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    if (src[i] === "{") { stack.push(src.slice(start, i).trim()); start = i + 1; }
    else if (src[i] === ";" ) { start = i + 1; }
    else if (src[i] === "}") {
      const head = stack.pop() ?? "";
      if (!head.startsWith("@") && HOVERS.test(head)) {
        hoverRules++;
        const body = src.slice(src.lastIndexOf("{", i) + 1, i);
        const onlyTransformReset = /^\s*transform:\s*none\s*(!important)?\s*;?\s*$/.test(body);
        const guarded = stack.some((h) => /@media[^{]*\(hover:\s*hover\)/.test(h));
        assert.ok(guarded || onlyTransformReset, `${f}: "${head.slice(0, 80)}" sits inside @media (hover: hover)`);
      }
      start = i + 1;
    }
  }
}

assert.ok(hoverRules >= 5, `hover scan found the rules it guards (${hoverRules})`);

console.log("Polish checks passed.");
