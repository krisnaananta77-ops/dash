// Bump the app version after any UI change: sw.js cache name (dp-vN) and every ?v=N in index.html
// (CSS link, module entry and the import map for js/*.js). New URLs skip GitHub Pages' 10-minute CDN cache,
// so a deploy never mixes a new page with old scripts. Usage: node scripts/bump-version.js
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const swPath = join(ROOT, 'sw.js');
const htmlPath = join(ROOT, 'index.html');
const sw = readFileSync(swPath, 'utf8');
const n = Number(sw.match(/const CACHE = 'dp-v(\d+)'/)[1]) + 1;
writeFileSync(swPath, sw.replace(/const CACHE = 'dp-v\d+'/, `const CACHE = 'dp-v${n}'`));

const mods = readdirSync(join(ROOT, 'js')).filter((f) => f.endsWith('.js')).sort();
const map = `<script type="importmap">${JSON.stringify({ imports: Object.fromEntries(mods.map((f) => [`./js/${f}`, `./js/${f}?v=${n}`])) })}</script>`;
let html = readFileSync(htmlPath, 'utf8')
  .replace(/href="css\/style\.css(\?v=\d+)?"/, `href="css/style.css?v=${n}"`)
  .replace(/src="js\/app\.js(\?v=\d+)?"/, `src="js/app.js?v=${n}"`);
html = /<script type="importmap">.*?<\/script>/.test(html)
  ? html.replace(/<script type="importmap">.*?<\/script>/, map)
  : html.replace(/<script type="module" src="js\/app\.js/, `${map}\n<script type="module" src="js/app.js`);
// The CSP allows the inline import map by its hash; the map changes with every bump, so the hash does too.
const inline = html.match(/<script type="importmap">(.*?)<\/script>/)[1];
const hash = createHash('sha256').update(inline, 'utf8').digest('base64');
html = html.replace(/'sha256-[^']*'/, `'sha256-${hash}'`);
writeFileSync(htmlPath, html);
console.log(`version ${n}: sw.js dp-v${n}, index.html ?v=${n}`);
