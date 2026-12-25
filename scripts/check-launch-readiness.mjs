import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const html = read("index.html");
const about = read("about.html"); // the full record: résumé and project detail

function decodeHtmlAttribute(value) {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");
}

function metaContent(key) {
  const tag = [...html.matchAll(/<meta\b[^>]*>/gs)]
    .map((match) => match[0])
    .find(
      (candidate) =>
        candidate.includes(`property="${key}"`) ||
        candidate.includes(`name="${key}"`),
    );

  assert.ok(tag, `Missing meta tag: ${key}`);
  const content = tag.match(/\bcontent="([^"]*)"/s);
  assert.ok(content, `Missing content attribute: ${key}`);
  return decodeHtmlAttribute(content[1]);
}

const socialImageUrl =
  "https://lmdlifers.github.io/TonyKoo/images/portfolio/linkedin-preview.png";
const socialTitle = "Tony Koo | AI agents that stop and ask";
const socialDescription =
  "I build AI agents that stop and ask before they answer. Projects, experience and writing by Tony Koo.";

const expectedMetadata = new Map([
  ["og:type", "website"],
  ["og:title", socialTitle],
  ["og:description", socialDescription],
  ["og:url", "https://lmdlifers.github.io/TonyKoo/"],
  ["og:image", socialImageUrl],
  ["og:image:secure_url", socialImageUrl],
  ["og:image:type", "image/png"],
  ["og:image:width", "1200"],
  ["og:image:height", "627"],
  ["og:image:alt", "Tony Koo — AI, Data & Quant Systems portfolio preview"],
  ["twitter:card", "summary_large_image"],
  ["twitter:title", socialTitle],
  ["twitter:description", socialDescription],
  ["twitter:image", socialImageUrl],
]);

for (const [key, expected] of expectedMetadata) {
  assert.equal(metaContent(key), expected, `${key} has the wrong value`);
}

const png = fs.readFileSync(
  new URL("../images/portfolio/linkedin-preview.png", import.meta.url),
);
assert.equal(png.subarray(1, 4).toString("ascii"), "PNG");
assert.deepEqual(
  [png.readUInt32BE(16), png.readUInt32BE(20)],
  [1200, 627],
);
assert.ok(png.byteLength <= 5 * 1024 * 1024, "Preview image exceeds 5 MB");

for (const staleCopy of [
  /NUS Business Analytics student/,
  /expectedGraduation/,
  /Expected Graduation/,
  /\bCV extraction\b/,
  /walk-forward optimization/,
  /order management system \(OMS\)/,
]) {
  assert.doesNotMatch(html, staleCopy);
  assert.doesNotMatch(about, staleCopy);
}

assert.match(about, /<dt>Graduation<\/dt><dd>Jun 2026<\/dd>/);
assert.match(about, /Graduated:<b> Jun 2026<\/b>/);
// The 90% extraction figure never appears without what it was measured on.
assert.match(html, /About 9 in 10 fields[\s\S]{0,200}Measured on a small sanitised sample, not in production\./);
assert.match(about, /90% field-level extraction accuracy<\/\w+> on a sanitized evaluation sample/);

assert.equal(
  (about.match(/IBKR Mean-Reversion Trading Prototype/g) ?? []).length,
  1,
);
assert.match(about, /<strong>Team project\.<\/strong>/);
assert.match(about, /<strong>Tony's contribution:<\/strong>/);
assert.match(about, /does not substantiate live profitability/i);

assert.match(html, /mean-reversion trading prototype<\/a> \(team project\)/);

for (const page of [html, about]) {
  const repositoryLinks = [
    ...page.matchAll(
      /<a\b[^>]*href="https:\/\/github\.com\/df-Nic\/Trading-Algo"[^>]*>/g,
    ),
  ];
  assert.equal(repositoryLinks.length, 1);
  for (const [link] of repositoryLinks) {
    assert.match(link, /target="_blank"/);
    assert.match(link, /rel="noopener"/);
  }
  assert.doesNotMatch(page, /images\/portfolio\/ibkr_trading_bot\.png/);
}

const ibkrVisual = fs.readFileSync(
  new URL("../images/portfolio/ibkr_mean_reversion.svg", import.meta.url),
  "utf8",
);
for (const supportedLabel of [
  "Historical IBKR data",
  "Ornstein–Uhlenbeck model",
  "Signal analysis",
  "Team research prototype",
]) {
  assert.match(ibkrVisual, new RegExp(supportedLabel));
}
for (const unsupportedLabel of [
  "Live Signal Monitor",
  "Order Router",
  "Risk Layer",
  "Risk Controls",
  "Backtesting",
]) {
  assert.doesNotMatch(ibkrVisual, new RegExp(unsupportedLabel));
}

assert.match(read("field.html"), /class="fieldScene"/);
assert.match(read("field.html"), /href="css\/portfolio-field.css"/);

console.log("Launch-readiness checks passed.");
