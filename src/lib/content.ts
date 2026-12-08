import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import { DEFAULT_LANG, langOfPath, translateWith, type Lang } from './i18n';

export type Page = CollectionEntry<'pages'>;
export type Block = Page['data']['blocks'][number];
export type Site = CollectionEntry<'site'>['data'];

/**
 * Drafts are left out of production builds. The dev server and the preview
 * build (`npm run build:preview`) include them, marked as drafts, so the
 * owner can review work in progress.
 */
export const INCLUDE_DRAFTS = import.meta.env.MODE !== 'production';
export const IS_PREVIEW = import.meta.env.MODE === 'preview';

/* ---------- languages (see lib/i18n.ts) ---------- */

const DICTS = import.meta.glob<Record<string, string>>('../i18n/*.json', { eager: true, import: 'default' });

/** The language of the page being built, from its address. */
export const langOf = (url: URL): Lang => langOfPath(url.pathname, import.meta.env.BASE_URL);

/** A content value with its texts in `lang` (Italian: unchanged). */
export function tr<T>(value: T, lang: Lang): T {
  if (lang === DEFAULT_LANG) return value;
  return translateWith(value, DICTS[`../i18n/${lang}.json`] ?? {});
}

/** A collection entry with its data in `lang`. */
export const trEntry = <E extends { data: unknown } | undefined>(entry: E, lang: Lang): E =>
  lang === DEFAULT_LANG || !entry ? entry : { ...entry, data: tr(entry.data, lang) };

const need = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error(`Missing content: ${what}`);
  return value;
};

export async function getSite(lang: Lang = DEFAULT_LANG): Promise<Site> {
  return tr(need(await getEntry('site', 'site'), 'src/content/settings/site.yaml').data, lang);
}

export async function getUi(lang: Lang = DEFAULT_LANG): Promise<Record<string, string>> {
  const ui = tr(need(await getEntry('ui', 'ui'), 'src/content/it/ui.yaml').data, lang);
  // Missing keys throw at build time instead of printing "undefined".
  return new Proxy(ui, {
    get(target, key: string | symbol) {
      // `then` and symbols are probed by await and by the runtime, not by templates.
      if (typeof key !== 'string' || key === 'then') return undefined;
      if (!(key in target)) throw new Error(`Missing interface text "${key}" in src/content/it/ui.yaml`);
      return target[key];
    },
  });
}

export async function getThemeCss(): Promise<string> {
  const theme = need(await getEntry('theme', 'theme'), 'src/content/settings/theme.yaml').data;
  const vars = Object.values(theme)
    .flatMap((group) => Object.entries(group))
    .map(([name, value]) => `--${name}:${value};`)
    .join('');
  return `:root{${vars}}`;
}

export async function getToken(name: string): Promise<string> {
  const theme = need(await getEntry('theme', 'theme'), 'src/content/settings/theme.yaml').data;
  for (const group of Object.values(theme)) if (name in group) return String(group[name]);
  throw new Error(`Missing theme token "${name}" in src/content/settings/theme.yaml`);
}

export async function getPages(lang: Lang = DEFAULT_LANG): Promise<Page[]> {
  return (await getCollection('pages', (p) => INCLUDE_DRAFTS || !p.data.draft)).map((p) => trEntry(p, lang));
}

export async function getArticles(lang: Lang = DEFAULT_LANG) {
  const all = (await getCollection('articles', (a) => INCLUDE_DRAFTS || !a.data.draft)).map((a) => trEntry(a, lang));
  return all.sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
}

/**
 * Addresses of the pages and articles hidden in the control panel (`draft: true`),
 * e.g. "/valtellina/". Empty when drafts are built (dev server, preview build).
 * Cards pointing to them are left out; any other link to them is turned into
 * plain text after the build (integrations/link-nascosti.mjs).
 */
export async function hiddenPaths(): Promise<Set<string>> {
  if (INCLUDE_DRAFTS) return new Set();
  const [pages, articles] = await Promise.all([getCollection('pages'), getCollection('articles')]);
  return new Set([
    ...pages.filter((p) => p.data.draft).map((p) => pagePath(p.data.slug)),
    ...articles.filter((a) => a.data.draft).map((a) => `/curiosita/${a.id}/`),
  ]);
}

/** True when an internal link ("/valtellina/", "/valtellina/#mappa") leads to a hidden page. */
export function leadsToHidden(link: string | undefined, hidden: Set<string>): boolean {
  if (!link || !link.startsWith('/') || !hidden.size) return false;
  const path = link.replace(/[?#].*$/, '');
  return hidden.has(path.endsWith('/') ? path : `${path}/`);
}

/* ---------- URLs ---------- */

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Internal link with the deploy base path. Leaves external links, anchors and mailto/tel alone. */
export function url(path: string): string {
  if (!path.startsWith('/')) return path;
  return `${BASE}${path}`;
}

export const pagePath = (slug: string) => (slug ? `/${slug}/` : '/');

export function absolute(path: string, site: string): string {
  return new URL(path, site).href;
}

/* ---------- navigation ---------- */

export const navLabel = (p: Page) => p.data.nav.label ?? p.data.title;

const parentSlug = (slug: string) => (slug.includes('/') ? slug.slice(0, slug.lastIndexOf('/')) : '');

export function childrenOf(pages: Page[], slug: string): Page[] {
  return pages
    .filter((p) => p.data.slug !== slug && parentSlug(p.data.slug) === slug && p.data.slug !== '')
    .filter((p) => !p.data.nav.hidden)
    .sort((a, b) => a.data.nav.order - b.data.nav.order);
}

export interface NavItem {
  label: string;
  href: string;
  draft: boolean;
  children: NavItem[];
}

function toNav(pages: Page[], p: Page, depth: number): NavItem {
  return {
    label: navLabel(p),
    href: url(pagePath(p.data.slug)),
    draft: p.data.draft,
    children: depth > 0 ? childrenOf(pages, p.data.slug).map((c) => toNav(pages, c, depth - 1)) : [],
  };
}

/** Items listed by slug in site settings; slugs without a published page are skipped. */
export function navFrom(pages: Page[], slugs: string[], depth = 2): NavItem[] {
  return slugs
    .map((s) => pages.find((p) => p.data.slug === s))
    .filter((p): p is Page => Boolean(p))
    .map((p) => toNav(pages, p, depth));
}

export interface Crumb {
  label: string;
  href: string;
}

export function breadcrumbs(pages: Page[], slug: string, homeLabel: string, last?: string): Crumb[] {
  if (!slug) return [];
  const crumbs: Crumb[] = [{ label: homeLabel, href: '/' }];
  const parts = slug.split('/');
  parts.forEach((_, i) => {
    const s = parts.slice(0, i + 1).join('/');
    const p = pages.find((x) => x.data.slug === s);
    // An ancestor without its own page (or still a draft) is skipped.
    if (p) crumbs.push({ label: navLabel(p), href: pagePath(s) });
  });
  if (last) crumbs.push({ label: last, href: '' });
  return crumbs;
}
