// Links in the other languages. The pages under /en/, /de/... are built from
// the Italian ones, so their links (menu, footer, cards, buttons, links in
// the texts, structured data) point to the Italian addresses. After the build,
// in every page of a language, a link to a page that exists in that language
// is pointed there: "/equitazione/" becomes "/en/equitazione/". Links marked
// with hreflang (the language menu) are left alone, and so is everything that
// is not a page (photos, files, other sites).
import { access, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LANGS = ['en', 'de', 'fr', 'es', 'ru']; // as in src/lib/i18n.ts, without Italian

async function htmlFiles(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await htmlFiles(p)));
    else if (entry.name.endsWith('.html')) out.push(p);
  }
  return out;
}

const exists = (p) => access(p).then(() => true, () => false);

export default function lingue() {
  let base = '/';
  let site = '';
  return {
    name: 'lingue',
    hooks: {
      'astro:config:done': ({ config }) => {
        base = config.base.endsWith('/') ? config.base : `${config.base}/`;
        site = (config.site ?? '').replace(/\/$/, '');
      },
      'astro:build:done': async ({ dir, logger }) => {
        const out = fileURLToPath(dir);
        const known = new Map();
        /** "/equitazione/#x" -> "/en/equitazione/#x" when /en/equitazione/ was built, else null */
        const localize = async (path, lang) => {
          const [, p, rest = ''] = path.match(/^([^?#]*)(.*)$/);
          if (!p.startsWith(base) || !p.endsWith('/')) return null;
          const inner = p.slice(base.length);
          if (inner.split('/')[0] === lang) return null; // already in the language
          const target = `${base}${lang}/${inner}`;
          if (!known.has(target)) known.set(target, await exists(join(out, target.slice(base.length), 'index.html')));
          return known.get(target) ? target + rest : null;
        };
        const replaceAsync = async (s, re, fn) => {
          const parts = [];
          let last = 0;
          for (const m of s.matchAll(re)) {
            parts.push(s.slice(last, m.index), await fn(...m));
            last = m.index + m[0].length;
          }
          parts.push(s.slice(last));
          return parts.join('');
        };
        let pages = 0;
        for (const lang of LANGS) {
          for (const file of await htmlFiles(join(out, lang))) {
            const html = await readFile(file, 'utf8');
            // <a href="/..."> without hreflang
            let next = await replaceAsync(html, /<a\b[^>]*>/g, async (tag) => {
              if (/\shreflang=/.test(tag)) return tag;
              return replaceAsync(tag, /(\shref=")(\/[^"]*)"/g, async (m, pre, href) => {
                const to = await localize(href, lang);
                return to ? `${pre}${to}"` : m;
              });
            });
            // absolute addresses in the structured data
            if (site) {
              const abs = new RegExp(`${site.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(/[^"\\s]*)`, 'g');
              next = await replaceAsync(next, /<script type="application\/ld\+json">[\s\S]*?<\/script>/g, (block) =>
                replaceAsync(block, abs, async (m, path) => {
                  const to = await localize(path, lang);
                  return to ? site + to : m;
                }),
              );
            }
            if (next !== html) {
              await writeFile(file, next);
              pages++;
            }
          }
        }
        logger.info(`links pointed to their language in ${pages} pages`);
      },
    },
  };
}
