/*
 * Languages. Italian is the site: every page, section and photo is written
 * once, in src/content/it/. The other languages are dictionaries
 * (src/i18n/<lang>.json) that pair each Italian text with its translation:
 * the pages are built again under /en/, /de/... with the same structure and
 * the texts swapped. A text with no translation (new, or changed in Italian
 * after it was translated) shows in Italian until it is translated:
 * `npm run lingue` lists them (scripts/lingue.mts).
 *
 * Pure module (no astro: imports), shared with the script.
 */

export const LANGS = ['it', 'en', 'de', 'fr', 'es', 'ru'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'it';

/** Name of each language in itself, for the language menu. */
export const LANG_NAME: Record<Lang, string> = {
  it: 'Italiano',
  en: 'English',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
  ru: 'Русский',
};
/** For og:locale. */
export const OG_LOCALE: Record<Lang, string> = { it: 'it_IT', en: 'en_GB', de: 'de_DE', fr: 'fr_FR', es: 'es_ES', ru: 'ru_RU' };
/** For dates (Intl). */
export const DATE_LOCALE: Record<Lang, string> = { it: 'it-IT', en: 'en-GB', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', ru: 'ru-RU' };

export const isLang = (s: string | undefined): s is Lang => !!s && (LANGS as readonly string[]).includes(s);

/** The language of a page from its path ("/en/equitazione/" -> "en"); `base` is the deploy base path. */
export function langOfPath(pathname: string, base = '/'): Lang {
  const rest = pathname.startsWith(base) ? pathname.slice(base.length) : pathname.replace(/^\//, '');
  const first = rest.split('/')[0];
  return isLang(first) ? first : DEFAULT_LANG;
}

/** The address of an Italian path in a language: "/equitazione/" -> "/en/equitazione/". */
export function localPath(path: string, lang: Lang): string {
  if (lang === DEFAULT_LANG || !path.startsWith('/')) return path;
  return `/${lang}${path}`;
}

/* ---------- which texts are translated ---------- */

// Fields that are never text to translate: addresses, files, choices, ids, numbers.
const NOT_TEXT = new Set([
  'slug', 'image', 'images', 'file', 'cover', 'video', 'poster', 'link', 'href', 'url', 'anchor', 'type',
  'layout', 'style', 'side', 'mode', 'focus', 'coverFocus', 'gallery', 'tag', 'tags', 'section', 'ratio',
  'id', 'ids', 'phone', 'whatsapp', 'email', 'look', 'picks', 'src', 'format', 'fsPath', 'width', 'height',
  'orientation', 'menu', 'footer', 'languages', 'geo', 'verification', 'analytics', 'social', 'redirects',
  'action', 'provider', 'vatNumber', 'legalName', 'coordinatesText', 'coordinates', 'address',
  'icon', 'embed', 'lat', 'lng', 'zoom', 'order', 'altitude', 'author', 'source', 'rating',
  'draft', 'mockup', 'noindex', 'hidden', 'headerOverlay', 'ridges', 'map', 'mapUrl', 'stars', 'fit', 'from', 'to',
  'sections', 'scroll', 'sourceUrl',
]);

/** True for a string worth translating: has letters, and is not an address, a file or a slug. */
export function isText(s: string): boolean {
  const t = s.trim();
  if (!/\p{L}/u.test(t)) return false;
  if (/^(\/|#|https?:|mailto:|tel:|@assets|\.\.?\/|www\.)/i.test(t)) return false;
  if (/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(t)) return false; // e-mail
  if (/^[\w./-]+\.(jpe?g|png|webp|avif|gif|svg|mp4|webm|pdf)$/i.test(t)) return false; // file
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(t)) return false; // slug
  return true;
}

const plain = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;

/** Calls `fn` on every translatable string of a content value (pages, settings, lists...). */
export function eachText(value: unknown, fn: (s: string) => void, key = ''): void {
  if (NOT_TEXT.has(key)) return;
  if (typeof value === 'string') {
    if (isText(value)) fn(value);
  } else if (Array.isArray(value)) value.forEach((v) => eachText(v, fn, key));
  else if (plain(value)) for (const [k, v] of Object.entries(value)) eachText(v, fn, k);
}

/** A copy of a content value with every translatable string looked up in `dict` (missing: kept in Italian). */
export function translateWith<T>(value: T, dict: Record<string, string>, key = ''): T {
  if (NOT_TEXT.has(key)) return value;
  if (typeof value === 'string') return (isText(value) ? (dict[value] ?? dict[value.trim()] ?? value) : value) as T;
  if (Array.isArray(value)) return value.map((v) => translateWith(v, dict, key)) as T;
  if (plain(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, translateWith(v, dict, k)])) as T;
  return value;
}
