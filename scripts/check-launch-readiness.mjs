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

// The site tells the same story as the résumé it links to.
for (const [name, page] of [["index.html", html], ["about.html", about]]) {
  const jobs = [...page.matchAll(/<div class="job">([\s\S]*?)<\/dd>/g)].map(([, job]) => job);
  const at = jobs.findIndex((job) => job.includes("Symphony Digital Assets"));
  assert.match(jobs[at], /<dt>Oct 2026 to now/, `${name}: Symphony start date`);
  for (const text of ["<dt>Jan 2026 to Apr 2026", "National Cancer Centre Singapore", "AI Engineer Intern"]) {
    assert.ok(jobs[at + 1].includes(text), `${name}: the job after Symphony has "${text}"`);
  }
  assert.doesNotMatch(page, /capstone/i, `${name}: the healthcare project is an internship project`);
}
for (const [name, page, texts] of [
  ["index.html", html, [
    "Modelled on my internship project at the National Cancer Centre Singapore, where a clinician reviews results before they go out.",
    "An internship project, not in clinical use.",
    "A multi-agent system that lets clinicians query oncology data in plain English, with a person checking every result.",
  ]],
  ["about.html", about, [
    "Architected a LangGraph multi-agent system letting clinicians query oncology data in natural language.",
    "Engineered a feature engineering agent that made Kaplan-Meier survival analysis reliable by ending column-name guessing.",
    "Designed human-in-the-loop clinician checkpoints with LangGraph interrupts, auditing every result before delivery.",
    "Bloomberg/Reuters (LSEG) integrations",
  ]],
]) for (const text of texts) assert.ok(page.includes(text), `${name} says "${text}"`);
assert.match(html, /<li>Symphony Digital Assets<\/li><li>National Cancer Centre Singapore<\/li>/);
assert.match(about, /<li>Grade:<b> Honours \(Distinction\)<\/b><\/li>/);
for (const path of ["reports/agentic-healthcare-analytics.html", "reports/human-in-the-loop-ai-sensitive-data.html", "data/guide-sources.mjs", "images/reports/healthcare_agentic_pipeline_light.svg"]) {
  assert.ok(!/capstone/i.test(read(path)), `${path} calls the healthcare work a project, as the homepage does`);
  if (path.startsWith("reports/")) assert.ok(!/National Cancer Cent|NCCS/i.test(read(path)), `${path} does not name the partner`);
}
for (const path of ["reports/agentic-healthcare-analytics.html", "data/guide-sources.mjs"]) {
  const text = read(path).replace(/\s+/g, " ");
  assert.ok(text.includes("portfolio version of an internship project. It does not reproduce the original project report,"), `${path}: where the work comes from`);
  assert.ok(text.includes("This report does not name the partner"), `${path}: what the report leaves out`);
  assert.ok(text.includes("institution-specific report metadata"), `${path}: report metadata`);
}
// The colophon quotes the footer note and says how many reports carry it, word for word.
const note = "Sanitized report prepared for portfolio publication. Raw academic materials and private data are not published.";
const reports = fs.readdirSync(new URL("../reports/", import.meta.url)).filter((name) => name.endsWith(".html"));
const flat = (path) => read(path).replace(/\s+/g, " ");
assert.ok(flat("reports/agentic-healthcare-analytics.html").includes(note.replace("academic", "project")), "the healthcare report footer says project materials");
assert.deepEqual([reports.filter((name) => flat(`reports/${name}`).includes(note)).length, reports.length], [4, 8], "reports with the exact note");
assert.ok(flat("colophon.html").includes(`Four of the eight reports end with this note: "${note}"`), "the colophon counts them right");
// The site guide knows both roles, by title only; the builder must say the same, or the next build drops them.
for (const path of ["data/guide-sources.mjs", "scripts/build-guide-index.py"]) for (const role of ["Analyst Programmer at Symphony Digital Assets", "AI Engineer Intern at the National Cancer Centre Singapore"]) {
  assert.ok(read(path).includes(role), `${path} lists ${role}`);
}
assert.match(html, /on Bloomberg and Reuters \(LSEG\) data\./);
assert.match(about, /using Bloomberg and Reuters \(LSEG\) API integrations/);
assert.match(about, /Financial Analytics, Bloomberg, Reuters \(LSEG\), ICE<\/p>/);
const resume = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url));
assert.ok(resume("files/Resume_TonyKooYeLong.pdf").equals(resume("Resume_TonyKooYeLong.pdf")), "both résumé PDFs are the same file");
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
