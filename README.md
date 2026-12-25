# Tony Koo - Portfolio Website

**Business Analytics & Quantitative Developer**
National University of Singapore

**https://lmdlifers.github.io/TonyKoo/**

Static HTML, CSS and JavaScript, served by GitHub Pages with no build step.

## Pages

**Homepage (`index.html`)**
1. **Demo**: an agent replay on made-up data that stops for a decision
2. **Measured results**: two results, each with its caveat
3. **Work**: four projects, and how each one works
4. **Experience**: a short list, with the résumé and a link to `about.html`
5. **Writing**: on agents and evidence
6. **Contact**

**About (`about.html`)**: work experience, education, technical expertise, more projects, reading, certifications and testimonials

**Field (`field.html`)**: the pixel field and the lab log

**Also**: project write-ups in `reports/`, articles in `research/`, the chat in `chat/`, the full lab log in `log.html`, and how the site is built and checked in `colophon.html`

## Where things are

| Path | What it holds |
|---|---|
| `css/base.css` | Colours, type and shared parts for the homepage, about and field pages |
| `css/site-theme.css` | The same for every other page |
| `js/` | Page scripts |
| `data/agent-demo.mjs` | The demo's numbers and SQL, written by `scripts/build-demo-data.py` |
| `scripts/` | The checks, and the scripts that build data and art |
| `tests/` | Unit tests |
| `files/` | The résumé |

## Privacy

- Raw group reports and recommendation letters are not published, because they can contain academic identifiers, signatures, contact details or other private metadata.
- Project summaries and report pages describe architecture, methods and outcomes without collaborator, reviewer or stakeholder details, internal screenshots or raw data.

## Run it locally

```bash
git clone https://github.com/LMDlifers/TonyKoo.git
cd TonyKoo
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening the files directly won't run the page scripts.

### Checks

With the site running, in another terminal:

```bash
export SITE_BASE_URL=http://localhost:8000
node --test tests/*.test.mjs
for check in scripts/check-*.mjs scripts/smoke-*.mjs; do node "$check" || echo "FAILED $check"; done
```

The responsive smoke test covers 1440, 1024, 768, 390, 375, and 320 pixels. It fails on document overflow, a clipped or missing key section, missing local images, or invalid demo-video metadata.

### Social preview

The editable source is `images/portfolio/linkedin-preview.svg`. Regenerate the LinkedIn PNG with:

```bash
rsvg-convert -w 1200 -h 627 \
  -o images/portfolio/linkedin-preview.png \
  images/portfolio/linkedin-preview.svg
```

After deployment, use LinkedIn Post Inspector to refresh the cached preview.

## Deployment

GitHub Pages deploys the site when `main` is pushed. The private Engineering Desk is developed and deployed separately from this public repository.

## Credits

- Forked from [ValaryLim](https://github.com/ValaryLim)'s portfolio template
- Design and development: Tony Koo Ye Long
- Fonts: Google Fonts (Schibsted Grotesk, Spline Sans Mono, Pixelify Sans, Lato, Inconsolata)

## Contact

- Email: tonykooyelong@gmail.com
- GitHub: https://github.com/LMDlifers
