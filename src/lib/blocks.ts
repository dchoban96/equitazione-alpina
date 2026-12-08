import { getCollection, getEntry } from 'astro:content';
import { getImage } from 'astro:assets';
import type { Block, Page, Site } from './content';
import { absolute, pagePath, trEntry } from './content';
import { DEFAULT_LANG, type Lang } from './i18n';
import { faqJsonLd, galleryJsonLd, localBusinessJsonLd, websiteJsonLd } from './jsonld';

type FaqBlock = Extract<Block, { type: 'faq' }>;

/** The sections a visitor sees: hidden ones are left out, the hero always stays. */
export const shownBlocks = (page: Page) =>
  page.data.blocks.filter((b) => !b.hidden || b.type === 'hero');

export async function faqFor(b: FaqBlock, lang: Lang = DEFAULT_LANG) {
  const all = (await getCollection('faq')).map((q) => trEntry(q, lang));
  if (b.ids) {
    return b.ids.map((id) => {
      const q = all.find((x) => x.id === id);
      if (!q) throw new Error(`faq block: no question "${id}" in src/content/it/faq.yaml`);
      return q.data;
    });
  }
  return all.filter((q) => !b.tag || q.data.tags.includes(b.tag)).map((q) => q.data);
}

/** Structured data generated from a page's content and blocks. */
export async function pageJsonLd(page: Page, site: Site, lang: Lang = DEFAULT_LANG): Promise<object[]> {
  const out: object[] = [];
  const pageUrl = absolute(pagePath(page.data.slug), site.url);

  if (page.data.slug === '') out.push(websiteJsonLd(site, lang));

  if (page.data.localBusiness) {
    const img = await getImage({ src: page.data.seo.image, width: 1200, format: 'jpg' });
    out.push(localBusinessJsonLd(site, absolute(img.src, site.url), page.data.seo.areaServed));
  }

  const faqs = (await Promise.all(shownBlocks(page).filter((b) => b.type === 'faq').map((b) => faqFor(b, lang)))).flat();
  if (faqs.length) out.push(faqJsonLd(faqs));

  for (const b of shownBlocks(page)) {
    if (b.type !== 'gallery') continue;
    const g = trEntry(await getEntry('galleries', b.gallery), lang);
    if (!g || g.data.photos.length === 0) continue;
    const photos = await Promise.all(
      g.data.photos.map(async (p) => ({
        url: absolute((await getImage({ src: p.file, width: 1600, format: 'jpg' })).src, site.url),
        caption: p.caption ?? p.alt,
      })),
    );
    out.push(galleryJsonLd(g.data.title, pageUrl, photos));
  }
  return out;
}

/** Altimeter settings for a page, or null when it must stay hidden. */
export function altimeterFor(page: Page) {
  const a = page.data.altimeter;
  const altitudes = shownBlocks(page).map((b) => b.altitude).filter((x): x is number => x !== undefined);
  if (!a?.enabled || altitudes.length < 2) return null;
  return { min: a.min, max: a.max, start: altitudes[0] };
}
