// The preview as the real page: the published page is loaded in a frame (same
// site, so the panel can reach into it) and each section is changed in place as
// you type. The site marks each block with an HTML comment (<!--pv:3-->, see
// BlockRenderer.astro); a copy of every section is kept untouched, and on each
// change the copy is taken again and the edits are applied to it: texts, photos,
// focus points, "Aspetto" classes, hiding, order. A change that would need the
// site to build the section again (a new section, another layout, items added
// or removed...) shows the panel's drawing of that section instead, until Pubblica.
import { lookClasses } from '../lib/look';
import { photoUrl } from './content';
import { md } from './md';
import { ORIGIN } from './save';

type Data = Record<string, any>;
type Path = (string | number)[];
interface Change {
  path: Path;
  old: unknown;
  neu: unknown;
}

const isObj = (v: unknown): v is Data => !!v && typeof v === 'object' && !Array.isArray(v);

/** Leaf changes from the published block to the edited one; false when the shape changed (items added, removed or moved). */
function diff(a: unknown, b: unknown, path: Path, out: Change[]): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return b.every((v, k) => !(isObj(v) && ORIGIN in v && v[ORIGIN] !== k) && diff(a[k], v, [...path, k], out));
  }
  if (isObj(a) || isObj(b)) {
    if ((a !== undefined && !isObj(a)) || (b !== undefined && !isObj(b))) return false;
    const A = (a ?? {}) as Data;
    const B = (b ?? {}) as Data;
    for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) if (k !== ORIGIN && !diff(A[k], B[k], [...path, k], out)) return false;
    return true;
  }
  if ((a ?? '') !== (b ?? '')) out.push({ path, old: a, neu: b });
  return true;
}

const get = (o: unknown, path: Path): any => path.reduce((v: any, k) => (v == null ? v : v[k]), o);

// no visible effect on the page
const INVISIBLE = new Set(['alt', 'imageAlt', 'coverAlt', 'link', 'anchor']);
// the image a focus point belongs to
const FOCUS: Record<string, string[]> = { focus: ['image', 'file'], coverFocus: ['cover'] };
// options that change how a section is built, not a text in it
const STRUCT = new Set(['type', 'layout', 'style', 'side', 'mode', 'count', 'gallery', 'tag', 'video', 'picks', 'highlight', 'variant', 'columns', 'limit', 'section', 'source']);
const IMG = /\.(jpe?g|png|webp|avif|gif)$/i;
const INLINE = /^(P|H[1-6]|SPAN|A|LI|STRONG|EM|B|I|SMALL|FIGCAPTION|DT|DD|SUMMARY|BUTTON|LABEL|CITE|TD|TH|Q|TIME)$/;
const NOT_TEXT = /^(SCRIPT|STYLE|TEMPLATE|svg|SVG|NOSCRIPT)$/;

/** Text as compared: typographic quotes and dashes, spaces and case don't count. */
export const norm = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[‘’‚′`]/g, "'")
    .replace(/[“”„«»″]/g, '"')
    .replace(/[‐-―]/g, '-')
    .replace(/…/g, '...')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const stem = (ref: unknown) => String(ref ?? '').split('/').pop()!.replace(/\.[^.]+$/, '');

function elements(roots: Node[]): Element[] {
  const out: Element[] = [];
  for (const r of roots) if (r.nodeType === 1) out.push(r as Element, ...(r as Element).querySelectorAll('*'));
  return out;
}

/** The pictures showing a photo of the site (built names keep the file's name: /_astro/name.hash.webp). */
function findImgs(roots: Node[], refs: unknown[]): HTMLImageElement[] {
  const stems = refs.map(stem).filter(Boolean);
  if (!stems.length) return [];
  return elements(roots).filter(
    (e): e is HTMLImageElement =>
      e.tagName === 'IMG' &&
      stems.some(
        (s) =>
          (e as HTMLElement).dataset.pvStem === s ||
          [e.getAttribute('src'), e.getAttribute('srcset')].some((v) => !!v && (v.includes(`/${s}.`) || v.includes(`/${s}_`))),
      ),
  );
}

function swapImg(img: HTMLImageElement, ref: unknown): boolean {
  const url = photoUrl(ref);
  if (!url) return false;
  if (img.parentElement?.tagName === 'PICTURE') img.parentElement.querySelectorAll('source').forEach((s) => s.remove());
  img.removeAttribute('srcset');
  img.removeAttribute('sizes');
  img.src = url;
  img.dataset.pvStem = stem(ref);
  return true;
}

/** The innermost element showing exactly this text (as written, or as its Markdown reads). */
function findText(roots: Node[], doc: Document, old: string): Element | null {
  const t1 = norm(old);
  if (!t1) return null;
  const tmp = doc.createElement('div');
  tmp.innerHTML = md(old);
  const t2 = norm(tmp.textContent || '');
  const hits = elements(roots).filter((e) => {
    if (NOT_TEXT.test(e.tagName) || e.closest('svg')) return false;
    const t = norm(e.textContent || '');
    return t === t1 || (!!t2 && t === t2);
  });
  return hits.find((e) => !hits.some((h) => h !== e && e.contains(h))) ?? null;
}

/** A text inside a longer one (e.g. "1200" in "1200 m"): only when it appears once in the section. */
function replaceInText(roots: Node[], old: string, neu: string): boolean {
  if (old.trim().length < 2) return false;
  let hit: Text | null = null;
  let count = 0;
  for (const r of roots) {
    const walk = r.ownerDocument!.createTreeWalker(r, 4 /* NodeFilter.SHOW_TEXT */);
    for (let n = walk.currentNode as Node | null; n; n = walk.nextNode()) {
      if (n.nodeType !== 3 || n.parentElement?.closest('script,style,svg')) continue;
      const c = (n as Text).data.split(old).length - 1;
      if (c) {
        count += c;
        hit = n as Text;
      }
    }
  }
  if (count !== 1 || !hit) return false;
  hit.data = hit.data.replace(old, neu);
  return true;
}

function putText(el: Element, neu: string) {
  const html = md(neu);
  const one = html.match(/^<p>([\s\S]*)<\/p>$/);
  const single = one && !one[1].includes('<p>');
  if (!INLINE.test(el.tagName)) el.innerHTML = html;
  else if (single) el.innerHTML = one![1];
  else if (el.tagName === 'P') {
    const t = el.ownerDocument.createElement('template');
    t.innerHTML = html;
    el.replaceWith(t.content);
  } else el.textContent = neu;
}

function apply(c: Change, roots: Node[], doc: Document, pub: Data, b: Data): boolean {
  const key = [...c.path].reverse().find((k) => typeof k === 'string') as string;
  const own = c.path.slice(0, -1);
  if (INVISIBLE.has(key)) {
    if (/alt$/i.test(key)) {
      const ref = FOCUS[key === 'coverAlt' ? 'coverFocus' : 'focus'].map((k) => get(b, own)?.[k]).find(Boolean);
      findImgs(roots, [ref]).forEach((img) => (img.alt = String(c.neu ?? '')));
    }
    return true;
  }
  if (FOCUS[key]) {
    const refs = FOCUS[key].flatMap((k) => [get(pub, own)?.[k], get(b, own)?.[k]]);
    for (const img of findImgs(roots, refs)) {
      img.style.setProperty('--focus', String(c.neu || '50% 50%'));
      img.style.objectPosition = String(c.neu || '50% 50%');
    }
    return true;
  }
  if (STRUCT.has(key) || typeof c.old === 'boolean' || typeof c.neu === 'boolean') return false;
  const o = c.old == null ? '' : String(c.old);
  const n = c.neu == null ? '' : String(c.neu);
  // a text emptied or written where there was none: the section's shape changes
  if (!o.trim() || !n.trim()) return false;
  if (IMG.test(o) || IMG.test(n)) {
    const imgs = IMG.test(o) && IMG.test(n) ? findImgs(roots, [o]) : [];
    return imgs.length > 0 && imgs.every((img) => swapImg(img, n));
  }
  if (/\.(mp4|webm|mov)$/i.test(o + n)) return false;
  const el = findText(roots, doc, o);
  if (el) {
    putText(el, n);
    return true;
  }
  return replaceInText(roots, o, n);
}

// photo swaps first (a focus point then finds the new photo), then texts, then focus points
const rank = (c: Change) => {
  const key = [...c.path].reverse().find((k) => typeof k === 'string') as string;
  return FOCUS[key] ? 2 : IMG.test(String(c.old ?? '')) ? 0 : 1;
};

/** A fresh copy of the published section with the edits applied, or null when the site would have to build it again. */
export function patch(pristine: Node[], pub: Data, b: Data, doc: Document): Node[] | null {
  const P: Data = { ...pub };
  const D: Data = { ...b };
  const lookP: Data = P.look ?? {};
  const lookD: Data = D.look ?? {};
  for (const k of ['hidden', 'look', ORIGIN]) {
    delete P[k];
    delete D[k];
  }
  if ((lookP.divider ?? '') !== (lookD.divider ?? '')) return null;
  const changes: Change[] = [];
  if (!diff(P, D, [], changes)) return null;
  const roots = pristine.map((n) => n.cloneNode(true));
  for (const c of changes.sort((x, y) => rank(x) - rank(y))) if (!apply(c, roots, doc, P, D)) return null;
  if (JSON.stringify(lookP) !== JSON.stringify(lookD)) {
    const secs = roots.filter((r): r is Element => r.nodeType === 1 && (r as Element).classList.contains('blk'));
    if (!secs.length) return null;
    for (const s of secs) {
      [...s.classList].filter((c) => c.startsWith('look-')).forEach((c) => s.classList.remove(c));
      s.classList.add(...lookClasses(lookD as any));
    }
  }
  return roots;
}

// ---------- the frame ----------

const FRAME_CSS = `
html { scroll-behavior: auto !important; }
[data-consent], .consent { display: none !important; }
[data-pvi] { cursor: pointer; }
[data-pvi]:hover { outline: 2px dashed rgba(74, 107, 82, .55); outline-offset: -2px; }
[data-pvi].pv-sel { outline: 3px solid #4a6b52; outline-offset: -3px; }
[data-pvi].pv-off { opacity: .35; filter: grayscale(.6); }
[data-pvi].pv-off.pv-sel { opacity: .6; }
.pv-host { display: block; }
`;

export interface Live {
  doc: Document;
  win: Window;
  end: Comment;
  pristine: Map<number, Node[]>;
  shown: Node[];
  cache: Map<string, Node[]>;
}

/** Finds the marked sections of the loaded page and prepares the frame; null when the page has none (not published, or published before the markers). */
export function setup(frame: HTMLIFrameElement, select: (i: number) => void): Live | null {
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win || !doc.body) return null;
  const walk = doc.createTreeWalker(doc.body, 128 /* NodeFilter.SHOW_COMMENT */);
  const marks: Comment[] = [];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (/^pv:/.test((n as Comment).data)) marks.push(n as Comment);
  const end = marks.find((m) => m.data === 'pv:end');
  if (!end) return null;
  const pristine = new Map<number, Node[]>();
  const shown: Node[] = [];
  for (const m of marks) {
    if (m === end) continue;
    const nodes: Node[] = [];
    for (let n = m.nextSibling; n && !(n.nodeType === 8 && /^pv:/.test((n as Comment).data)); n = n.nextSibling) nodes.push(n);
    shown.push(m, ...nodes);
    if (nodes.some((n) => n.nodeType === 1)) pristine.set(Number(m.data.slice(3)), nodes.map((n) => n.cloneNode(true)));
  }
  doc.documentElement.classList.add('reveal-off');
  const style = doc.createElement('style');
  style.textContent = FRAME_CSS;
  doc.head.append(style);
  // the page is for looking: links don't leave it, a click picks the section
  doc.addEventListener(
    'click',
    (e) => {
      e.preventDefault();
      const t = (e.target as Element | null)?.closest?.('[data-pvi]') as HTMLElement | null;
      if (t) select(Number(t.dataset.pvi));
    },
    true,
  );
  doc.addEventListener('submit', (e) => e.preventDefault(), true);
  return { doc, win, end, pristine, shown, cache: new Map() };
}

/**
 * Shows the edited list of sections. `draw(b, i)` makes the panel's drawing of
 * a section the page cannot show. Sections unchanged since the last call keep
 * their nodes, so pictures and scroll position stay put while typing.
 */
export function show(live: Live, blocks: Data[], pub: Data[], sel: number, draw: (b: Data, i: number) => Node) {
  const { doc, end } = live;
  const cache = new Map<string, Node[]>();
  const want: Node[] = [];
  blocks.forEach((b, i) => {
    const o = b[ORIGIN];
    const key = `${i}|${JSON.stringify(b)}`;
    let nodes = live.cache.get(key);
    if (!nodes) {
      const base = typeof o === 'number' ? live.pristine.get(o) : undefined;
      nodes = (base && pub[o] && patch(base, pub[o], b, doc)) || [draw(b, i)];
      for (const n of nodes) if (n.nodeType === 1) (n as HTMLElement).classList.toggle('pv-off', !!b.hidden);
    }
    cache.set(key, nodes);
    for (const n of nodes)
      if (n.nodeType === 1) {
        (n as HTMLElement).dataset.pvi = String(i);
        (n as HTMLElement).classList.toggle('pv-sel', i === sel);
        // a clip in a copied section starts like on the site
        (n as Element).querySelectorAll?.('video[data-src]').forEach((v) => {
          const video = v as HTMLVideoElement;
          if (!video.src) {
            video.muted = true;
            video.src = video.dataset.src!;
            video.play().catch(() => {});
          }
        });
      }
    want.push(...nodes);
  });
  const keep = new Set(want);
  for (const n of live.shown) if (!keep.has(n)) (n as ChildNode).remove();
  const parent = end.parentNode!;
  // put the nodes in order before the end mark, moving only what is out of place
  let at: Node | null = end;
  for (let k = want.length - 1; k >= 0; k--) {
    const n = want[k];
    if (n.nextSibling !== at || n.parentNode !== parent) parent.insertBefore(n, at);
    at = n;
  }
  live.shown = want;
  live.cache = cache;
}

/** Scrolls the page to a section, under the site's sticky header. */
export function reveal(live: Live, i: number, smooth: boolean) {
  const el = live.doc.querySelector(`[data-pvi="${i}"]`);
  if (!el) return;
  const head = live.doc.querySelector('header');
  const off = head && live.win.getComputedStyle(head).position.match(/sticky|fixed/) ? head.getBoundingClientRect().height : 0;
  live.win.scrollTo({ top: el.getBoundingClientRect().top + live.win.scrollY - off - 8, behavior: smooth ? 'smooth' : 'auto' });
}
