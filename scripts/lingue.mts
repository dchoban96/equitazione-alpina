// Translations: which Italian texts each language still lacks.
//
//   npm run lingue                 counts per language
//   npm run lingue -- --list en    the missing texts of one language
//   npm run lingue -- --export f   every text to translate, as a JSON list, into f
//   npm run lingue -- --prune      drops translations whose Italian text no longer exists
//
// The texts are collected exactly as the site translates them (src/lib/i18n.ts):
// published pages (not the demo ones), FAQ, curiosities, galleries, interface
// texts, business data, article titles and summaries, review dates.
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { LANGS, DEFAULT_LANG, eachText } from '../src/lib/i18n.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const it = join(root, 'src/content/it');
const load = (f: string) => yaml.load(readFileSync(f, 'utf8')) as any;
const yamls = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.yaml')).map((f) => join(dir, f));

const texts = new Set<string>();
const add = (v: unknown) => eachText(v, (s) => texts.add(s));

for (const f of yamls(join(it, 'pages'))) {
  const d = load(f);
  if (d.draft === true || d.section === 'demo') continue;
  add(d);
}
for (const f of yamls(join(it, 'galleries'))) if (!f.endsWith('demo.yaml')) add(load(f));
add(load(join(it, 'faq.yaml')));
add(load(join(it, 'curiosities.yaml')));
add(load(join(it, 'ui.yaml')));
add(load(join(root, 'src/content/settings/site.yaml')));
// reviews: only their dates are translated (the reviews stay as written)
{
  const r = load(join(it, 'reviews.yaml'));
  const list = Array.isArray(r) ? r : (r?.items ?? []);
  for (const x of list) if (typeof x.date === 'string') texts.add(x.date);
}
for (const f of readdirSync(join(it, 'articles')).filter((f) => /\.mdx?$/.test(f))) {
  const m = readFileSync(join(it, 'articles', f), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const d = m ? (yaml.load(m[1]) as any) : {};
  if (d.draft !== true) add(d);
}

const all = [...texts];
const dictFile = (l: string) => join(root, 'src/i18n', `${l}.json`);
const dict = (l: string): Record<string, string> => (existsSync(dictFile(l)) ? JSON.parse(readFileSync(dictFile(l), 'utf8')) : {});
const args = process.argv.slice(2);

if (args[0] === '--export') {
  writeFileSync(args[1], JSON.stringify(all, null, 1));
  console.log(`${all.length} texts written to ${args[1]}`);
} else if (args[0] === '--list') {
  const d = dict(args[1]);
  for (const s of all.filter((s) => !(s in d))) console.log(JSON.stringify(s));
} else if (args[0] === '--prune') {
  const keep = new Set(all);
  for (const l of LANGS.filter((l) => l !== DEFAULT_LANG)) {
    const d = dict(l);
    const next = Object.fromEntries(Object.entries(d).filter(([k]) => keep.has(k)));
    writeFileSync(dictFile(l), JSON.stringify(next, null, 1) + '\n');
    console.log(`${l}: ${Object.keys(d).length - Object.keys(next).length} removed`);
  }
} else {
  console.log(`${all.length} Italian texts to translate`);
  for (const l of LANGS.filter((l) => l !== DEFAULT_LANG)) {
    const d = dict(l);
    const missing = all.filter((s) => !(s in d)).length;
    console.log(`${l}: ${all.length - missing} translated, ${missing} missing`);
  }
}
