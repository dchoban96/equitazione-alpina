// The page editor: a page is a list of sections. Each section is a card with
// the same zones (texts, photo/video/gallery, its elements, buttons, look),
// written onto the fields the site already reads, beside a live preview.
// Every change is a draft in this browser (drafts.ts) until Pubblica.
import { Fragment, type ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { listItems, pageUrl, photoUrl, SITE_URL, type Item, type Model } from './content';
import { allDrafts, saveDraft, working } from './drafts';
import {
  BLOCKS,
  Count,
  DraftBar,
  FieldEdit,
  Grow,
  Labelled,
  Markdown,
  Mockup,
  PhotoPicker,
  SECTIONS,
  Visibility,
  move,
  setIn,
  videoUrl,
  type Data,
  type Path,
  type Spec,
} from './Editor';
import { FocusPicker } from './FocusPicker';
import { Icon } from './icons';
import { addVideo, PHOTO_PREFIX } from './photos';
import { Preview } from './Preview';
import { ORIGIN, strip } from './save';
import { problems } from './validate';

/* ---------- what each kind of section has ---------- */

export type Mode = 'nessuna' | 'foto' | 'video' | 'galleria';
interface MediaSpec {
  modes: Mode[];
  // photo and video on the block's own fields (hero: image/imageAlt/focus/video);
  // without it they go in the block's `media` object. Galleries always go in `media`.
  native?: { image: string; alt: string; focus?: string; video?: string };
  own?: boolean; // gallery blocks: `gallery` and `count` are the block's own fields
  min?: number;
  max?: number;
}
export interface TypeSpec {
  name: string;
  icon: string;
  desc: string;
  title?: string; // key of the title
  kicker?: boolean;
  note?: boolean;
  lead?: boolean;
  body?: string; // key of the Markdown text
  bodyLabel?: string;
  bodyReq?: boolean;
  fields?: Spec[]; // more fields in the Testi zone
  layout?: { key: string; def: string; options: [string, string][] };
  media?: MediaSpec;
  lists?: { title: string; specs: Spec[] }; // the section's own entries (cards, places, tiles...)
  picks?: 'reviews' | 'faq';
  add?: (page: Data, model: Model) => Data; // a new section of this kind (absent: cannot be added)
}

const ALL: Mode[] = ['nessuna', 'foto', 'video', 'galleria'];
const OBJ: MediaSpec = { modes: ALL };
const field = (type: string, key: string) => BLOCKS[type].fields.find((f) => f.key === key)!;
const firstGallery = (model: Model) => galleriesOf(model)[0]?.[0] ?? 'equitazione';

export const TYPES: Record<string, TypeSpec> = {
  hero: {
    name: 'Apertura',
    icon: 'photo',
    desc: 'La prima sezione: il titolo principale della pagina.',
    title: 'title',
    kicker: true,
    body: 'intro',
    bodyLabel: 'Introduzione',
    fields: [
      { key: 'closing', kind: 'line', label: 'Frase finale', hint: 'Sotto la foto, in corsivo.' },
      { key: 'footnote', kind: 'line', label: 'Nota in fondo' },
    ],
    layout: { key: 'layout', def: 'standard', options: [['standard', 'Testo e foto affiancati'], ['mosaic', 'Foto grande con riquadri sotto'], ['center', 'Titolo al centro della foto']] },
    media: { modes: ['nessuna', 'foto', 'video'], native: { image: 'image', alt: 'imageAlt', focus: 'focus', video: 'video' } },
    lists: { title: 'Riquadri e numeri', specs: [field('hero', 'tiles'), field('hero', 'panel')] },
  },
  text: {
    name: 'Testo',
    icon: 'text',
    desc: 'Un titolo e un testo, con una foto, un video o una galleria accanto.',
    title: 'heading',
    kicker: true,
    note: true,
    body: 'body',
    bodyReq: true,
    media: { modes: ALL, native: { image: 'image', alt: 'alt', focus: 'focus', video: 'video' } },
    add: () => ({ type: 'text', heading: '', body: '' }),
  },
  'text-image': {
    name: 'Testo e foto',
    icon: 'photo',
    desc: 'Un testo con una foto grande, in sei impaginazioni diverse.',
    title: 'heading',
    kicker: true,
    note: true,
    lead: true,
    body: 'body',
    fields: [{ key: 'caption', kind: 'line', label: 'Didascalia della foto' }],
    layout: {
      key: 'side',
      def: 'right',
      options: [['right', 'Foto a destra'], ['left', 'Foto a sinistra'], ['below', 'Foto sotto il testo'], ['overlay', 'Foto grande, testo sopra'], ['wide', 'Foto a tutto schermo, testo sotto'], ['center', 'Testo al centro, foto sotto']],
    },
    media: { modes: ['foto', 'video'], native: { image: 'image', alt: 'alt', focus: 'focus', video: 'video' } },
    lists: { title: 'Dettagli', specs: [{ ...field('text-image', 'details'), hint: 'Righe brevi accanto al testo, es. Quota · 1950 m.' }] },
    add: () => ({ type: 'text-image', heading: '', body: '', alt: '', side: 'right' }),
  },
  facts: {
    name: 'Numeri in evidenza',
    icon: 'numbers',
    desc: 'Due-quattro dati brevi: anno, luogo, quota.',
    title: 'heading',
    kicker: true,
    note: true,
    media: OBJ,
    lists: { title: 'Dati', specs: [field('facts', 'items')] },
    add: () => ({ type: 'facts', items: [{ label: '', value: '' }] }),
  },
  cards: {
    name: 'Schede',
    icon: 'cards',
    desc: 'Riquadri che portano ad altre pagine, con o senza foto.',
    title: 'heading',
    kicker: true,
    note: true,
    layout: { key: 'style', def: 'tiles', options: [['tiles', 'Riquadri'], ['cards', 'Schede con foto'], ['rail', 'Scorrevoli di lato']] },
    media: OBJ,
    lists: { title: 'Schede', specs: [field('cards', 'items')] },
    add: () => ({ type: 'cards', heading: '', style: 'tiles', items: [{ title: '' }] }),
  },
  places: {
    name: 'Luoghi',
    icon: 'pin',
    desc: 'Posti con stagione e descrizione.',
    title: 'heading',
    kicker: true,
    note: true,
    media: OBJ,
    lists: { title: 'Luoghi', specs: [field('places', 'items')] },
    add: () => ({ type: 'places', heading: '', items: [{ name: '' }] }),
  },
  quote: {
    name: 'Citazione',
    icon: 'quote',
    desc: "Una frase in grande, con l'autore.",
    fields: [
      { key: 'text', kind: 'para', label: 'Citazione', req: true },
      { key: 'author', kind: 'line', label: 'Firma' },
    ],
    media: OBJ,
    add: () => ({ type: 'quote', text: '' }),
  },
  'gallery-preview': {
    name: 'Anteprima della galleria',
    icon: 'gallery',
    desc: 'Alcune foto di una galleria, con il collegamento a tutte.',
    title: 'heading',
    kicker: true,
    note: true,
    fields: [{ key: 'link', kind: 'url', label: 'Collegamento «vedi tutte»', hint: 'La pagina della galleria, es. /equitazione/galleria/' }],
    media: { modes: ['galleria'], own: true, min: 4, max: 6 },
    add: (_, model) => ({ type: 'gallery-preview', heading: '', gallery: firstGallery(model), count: 6 }),
  },
  gallery: {
    name: 'Galleria completa',
    icon: 'gallery',
    desc: 'Tutte le foto di una galleria, che si aprono in grande.',
    title: 'heading',
    kicker: true,
    note: true,
    media: { modes: ['galleria'], own: true },
    add: (_, model) => ({ type: 'gallery', heading: '', gallery: firstGallery(model) }),
  },
  reviews: {
    name: 'Recensioni',
    icon: 'star',
    desc: 'Le recensioni dei clienti, con il voto.',
    title: 'heading',
    kicker: true,
    note: true,
    fields: [
      { key: 'rating', kind: 'line', label: 'Voto', hint: 'es. 4,8 / 5' },
      { key: 'count', kind: 'line', label: 'Numero di recensioni', hint: 'es. su 13 recensioni' },
      { key: 'sourceLabel', kind: 'line', label: 'Nome della fonte' },
      { key: 'sourceUrl', kind: 'url', label: 'Indirizzo della fonte', hint: 'La pagina con tutte le recensioni (https://…).' },
    ],
    media: OBJ,
    picks: 'reviews',
    add: () => ({ type: 'reviews', heading: 'Chi è già venuto' }),
  },
  faq: {
    name: 'Domande frequenti',
    icon: 'question',
    desc: 'Domande e risposte che si aprono con un tocco.',
    title: 'heading',
    kicker: true,
    note: true,
    media: OBJ,
    picks: 'faq',
    add: () => ({ type: 'faq', heading: 'Domande frequenti' }),
  },
  curiosity: {
    name: 'Lo sapevi?',
    icon: 'bulb',
    desc: 'Una curiosità breve, scelta tra quelle della sezione.',
    fields: [{ key: 'section', kind: 'section', label: 'Scelta tra le curiosità di' }],
    media: OBJ,
    add: () => ({ type: 'curiosity' }),
  },
  'article-list': {
    name: 'Elenco degli articoli',
    icon: 'article',
    desc: 'Gli ultimi articoli di una sezione.',
    title: 'heading',
    kicker: true,
    note: true,
    fields: [
      { key: 'section', kind: 'section', label: 'Articoli della sezione' },
      { key: 'count', kind: 'number', label: 'Quanti articoli', min: 1, max: 12 },
    ],
    media: OBJ,
    add: () => ({ type: 'article-list', heading: '', section: 'curiosita', count: 3 }),
  },
  map: {
    name: 'Mappa',
    icon: 'map',
    desc: "Un'immagine della zona, con un'etichetta.",
    title: 'heading',
    kicker: true,
    note: true,
    fields: [{ key: 'label', kind: 'line', label: 'Etichetta sulla mappa', req: true }],
    media: { modes: ['foto'], native: { image: 'image', alt: 'alt' } },
    add: () => ({ type: 'map', heading: '', label: '', alt: '' }),
  },
  'cta-contact': {
    name: 'Contatti',
    icon: 'mail',
    desc: 'Telefono, email, indirizzo e il modulo per scriverci.',
    title: 'heading',
    kicker: true,
    note: true,
    body: 'body',
    fields: [{ key: 'form', kind: 'bool', label: 'Mostra il modulo per scriverci' }],
    media: OBJ,
    add: () => ({ type: 'cta-contact', heading: 'Scriveteci', form: true }),
  },
};
const typeOf = (b: Data): TypeSpec => TYPES[b.type] ?? { name: b.type, icon: 'text', desc: '' };

/* ---------- model helpers ---------- */

export const galleriesOf = (model: Model): [id: string, title: string, photos: Data[]][] =>
  [...model.byId.values()]
    .filter((i) => i.kind === 'gallery')
    .map((g) => [g.id.split('/').pop()!.replace(/\.ya?ml$/, ''), String(g.data.title || 'Galleria'), working(g).data.photos || []]);
export const listOf = (model: Model, file: string): Data[] => {
  const it = [...model.byId.values()].find((i) => i.kind === 'list' && i.id.endsWith(file));
  return it ? listItems(working(it).data).map((x, i) => ({ ...x, id: x.id ?? `voce-${i + 1}` })) : [];
};
const pagesOf = (model: Model) =>
  [...model.byId.values()]
    .filter((i) => i.kind === 'page')
    .map((p) => [p.data.slug ? `/${p.data.slug}/` : '/', String(p.data.nav?.label || p.data.title || p.data.slug)] as [string, string])
    .sort((a, b) => a[0].localeCompare(b[0]));

/** Photo, video or gallery of a section, wherever the site keeps them. */
export interface MediaView {
  mode: Mode;
  image?: string;
  alt?: string;
  focus?: string;
  video?: string;
  gallery?: string;
  count?: number;
}
const KEYS = { image: 'image', alt: 'alt', focus: 'focus', video: 'video' };
export function mediaOf(b: Data): MediaView {
  const m = typeOf(b).media;
  if (!m) return { mode: 'nessuna' };
  if (m.own) return { mode: 'galleria', gallery: b.gallery, count: b.count };
  const k = m.native ?? KEYS;
  const src = m.native ? b : (b.media ?? {});
  const g = b.media ?? {};
  const v: MediaView = { mode: 'nessuna', image: src[k.image], alt: src[k.alt], focus: k.focus && src[k.focus], video: k.video && src[k.video], gallery: g.gallery, count: g.count };
  v.mode = v.video ? 'video' : v.gallery ? 'galleria' : v.image ? 'foto' : 'nessuna';
  return v;
}
function putMedia(b: Data, patch: Partial<Record<keyof typeof KEYS | 'gallery' | 'count', unknown>>): Data {
  const m = typeOf(b).media!;
  const out: Data = { ...b };
  if (m.own) {
    for (const [k, v] of Object.entries(patch)) if (k === 'gallery' || k === 'count') out[k] = v;
    return out;
  }
  const media: Data = { ...(b.media ?? {}) };
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'gallery' || k === 'count' || !m.native) media[k] = v;
    else {
      const key = (m.native as Record<string, string | undefined>)[k];
      if (key) out[key] = v;
    }
  }
  for (const k of Object.keys(media)) if (media[k] === undefined) delete media[k];
  out.media = Object.keys(media).length ? media : undefined;
  return out;
}

/* ---------- the look ("Aspetto") ---------- */

const LOOK_DEF: Data = { scroll: 'normale', fixed: 'auto', width: 'normale', space: 'normale', divider: 'nessuno', device: 'tutti' };
function putLook(b: Data, key: string, val: string | undefined): Data {
  const look: Data = { ...(b.look ?? {}) };
  if (val === undefined || val === LOOK_DEF[key]) delete look[key];
  else look[key] = val;
  if (look.scroll !== 'fisso') delete look.fixed;
  return { ...b, look: Object.keys(look).length ? look : undefined };
}

// small drawings of each layout
const MINI: Record<string, string> = {
  standard: '<div class="mini" style="grid-template-columns:1fr 1fr"><div class="tx"><i></i><i></i><i></i></div><div class="ph"></div></div>',
  mosaic: '<div class="mini" style="grid-template-rows:1.6fr 1fr"><div class="ph" style="display:grid;align-content:end;padding:3px"><div class="tx"><i style="background:#fff;width:50%"></i></div></div><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:3px"><div class="ph"></div><div style="background:#22301f;border-radius:3px"></div><div class="ph"></div><div style="background:#fffdf8;border-radius:3px"></div></div></div>',
  center: '<div class="mini" style="background:#b9c4ae;place-content:center"><div class="tx" style="width:54px;justify-items:center"><i style="width:100%;background:#fff"></i><i style="width:70%;background:#eee"></i></div></div>',
  right: '<div class="mini" style="grid-template-columns:1.2fr 1fr"><div class="tx"><i></i><i></i><i></i></div><div class="ph"></div></div>',
  left: '<div class="mini" style="grid-template-columns:1fr 1.2fr"><div class="ph"></div><div class="tx"><i></i><i></i><i></i></div></div>',
  below: '<div class="mini" style="grid-template-rows:auto 1fr"><div class="tx"><i></i><i></i></div><div class="ph"></div></div>',
  overlay: '<div class="mini" style="background:#b9c4ae;place-content:center"><div class="tx" style="width:60px"><i style="background:#fff"></i><i style="background:#eee"></i></div></div>',
  wide: '<div class="mini" style="grid-template-rows:1.4fr auto;padding:0 0 6px"><div class="ph" style="border-radius:5px 5px 0 0"></div><div class="tx" style="padding:0 6px"><i></i><i></i></div></div>',
  tiles: '<div class="mini" style="grid-template-columns:1fr 1fr 1fr;align-content:center"><div style="background:#e2d6c0;height:70%;border-radius:3px"></div><div style="background:#e2d6c0;height:70%;border-radius:3px"></div><div style="background:#e2d6c0;height:70%;border-radius:3px"></div></div>',
  cards: '<div class="mini" style="grid-template-columns:1fr 1fr 1fr"><div style="display:grid;grid-template-rows:1fr auto;gap:2px"><div class="ph"></div><div class="tx"><i></i></div></div><div style="display:grid;grid-template-rows:1fr auto;gap:2px"><div class="ph"></div><div class="tx"><i></i></div></div><div style="display:grid;grid-template-rows:1fr auto;gap:2px"><div class="ph"></div><div class="tx"><i></i></div></div></div>',
  rail: '<div class="mini" style="grid-template-columns:1fr 1fr .5fr"><div class="ph"></div><div class="ph"></div><div class="ph" style="opacity:.5"></div></div>',
};
MINI['center-text'] = '<div class="mini" style="grid-template-rows:auto 1fr;justify-items:center"><div class="tx" style="width:60%;justify-items:center"><i></i><i style="width:80%"></i></div><div class="ph" style="width:80%"></div></div>';
const FX: [string, string, string, string][] = [
  ['normale', 'Normale', 'Tutto scorre insieme.', '<div class="fxm fxm--normale"><div class="fxm__page"><div class="tx"><i></i><i></i><i></i></div><div class="ph"></div></div></div>'],
  ['fisso', 'Fissa e scorri', "La parte più corta resta ferma mentre l'altra scorre.", '<div class="fxm fxm--fisso"><div class="tx"><i></i><i></i><i></i></div><div class="fxm__col"><div class="ph"></div><div class="ph"></div></div></div>'],
  ['parallasse', 'Parallasse', 'La foto scorre più lenta del testo: dà profondità.', '<div class="fxm fxm--parallasse"><div class="fxm__win"><div class="ph"></div></div><div class="tx"><i></i><i></i></div></div>'],
  ['comparsa', 'Comparsa morbida', 'Testo e foto entrano piano quando arrivano sullo schermo.', '<div class="fxm fxm--comparsa"><div class="tx"><i></i><i></i><i></i></div><div class="ph"></div></div>'],
  ['sfondo', 'Foto ferma sullo sfondo', 'La foto resta ferma a tutto schermo, il testo ci scorre sopra.', '<div class="fxm fxm--sfondo"><div class="ph"></div><div class="fxm__card"><div class="tx"><i></i><i></i></div></div></div>'],
];

/* ---------- small pieces ---------- */

function Seg({ value, options, onPick, fill, label }: { value: unknown; options: [string, ComponentChildren][]; onPick: (v: string) => void; fill?: boolean; label: string }) {
  return (
    <div class={`pe-seg${fill ? ' pe-seg--fill' : ''}`} role="group" aria-label={label}>
      {options.map(([v, t]) => (
        <button type="button" key={v} aria-pressed={value === v} onClick={() => onPick(v)}>
          {t}
        </button>
      ))}
    </div>
  );
}

function Zone({ icon, title, children, side }: { icon: string; title: string; children: ComponentChildren; side?: ComponentChildren }) {
  return (
    <div class="pe-zone">
      <h4>
        <Icon n={icon} />
        {title}
        {side}
      </h4>
      {children}
    </div>
  );
}

/** The photos already on the site, to reuse one without uploading it again. */
function Library({ model, onPick, onClose }: { model: Model; onPick: (ref: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const names = model.photos.filter((n) => /\.(jpe?g|png|webp|avif)$/i.test(n) && n.toLowerCase().includes(q.toLowerCase()));
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  return (
    <div class="pe-modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="pe-modal__box" role="dialog" aria-modal="true" aria-label="Foto del sito">
        <header>
          <div>
            <h2>Foto del sito</h2>
            <p class="p-quiet">{model.photos.length} foto già caricate. Tocca quella da usare.</p>
          </div>
          <button type="button" class="pe-iconbtn" aria-label="Chiudi" onClick={onClose}>
            <Icon n="x" />
          </button>
        </header>
        <input class="pe-input" type="search" placeholder="Cerca per nome" aria-label="Cerca tra le foto" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        <div class="pe-lib">
          {names.map((n) => (
            <button type="button" key={n} title={n} onClick={() => (onPick(PHOTO_PREFIX + n), onClose())}>
              <img src={photoUrl(PHOTO_PREFIX + n) ?? ''} alt="" loading="lazy" />
            </button>
          ))}
          {!names.length && <p class="p-quiet">Nessuna foto con questo nome.</p>}
        </div>
      </div>
    </div>
  );
}

function PhotoChoice({ model, prefix, onPicked, has }: { model: Model; prefix: string; onPicked: (ref: string) => void; has: boolean }) {
  const [lib, setLib] = useState(false);
  return (
    <div class="pe-row">
      <PhotoPicker label={has ? 'Carica un\'altra foto' : 'Carica una foto'} prefix={prefix} onPicked={([f]) => onPicked(f)} primary={!has} />
      <button type="button" class="p-btn p-btn--small" onClick={() => setLib(true)}>
        <Icon n="gallery" />
        Scegli tra le foto del sito
      </button>
      {lib && <Library model={model} onPick={onPicked} onClose={() => setLib(false)} />}
    </div>
  );
}

/* ---------- zone: photo, video or gallery ---------- */

function MediaZone({ b, put, model }: { b: Data; put: (b: Data) => void; model: Model }) {
  const t = typeOf(b);
  const m = t.media!;
  const v = mediaOf(b);
  const [want, setWant] = useState<Mode | null>(null);
  const mode: Mode = want ?? (v.mode === 'nessuna' && !m.modes.includes('nessuna') ? m.modes[0] : v.mode);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const vid = useRef<HTMLInputElement>(null);
  const galleries = galleriesOf(model);
  const set = (patch: Parameters<typeof putMedia>[1]) => put(putMedia(b, patch));

  const choose = (k: Mode) => {
    setWant(k);
    if (k === 'nessuna') set({ image: undefined, alt: undefined, focus: undefined, video: undefined, gallery: undefined, count: undefined });
    if (k === 'foto') set({ video: undefined, gallery: undefined, count: undefined });
    if (k === 'video') set({ gallery: undefined, count: undefined });
    if (k === 'galleria' && !v.gallery) set({ image: undefined, alt: undefined, focus: undefined, video: undefined, gallery: galleries[0]?.[0], count: 4 });
  };
  const pickVideo = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    setBusy(true);
    setErr('');
    try {
      set({ video: await addVideo(f) });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
      if (vid.current) vid.current.value = '';
    }
  };
  const photo = (label: string) =>
    v.image ? (
      <div class="pe-photo">
        <FocusPicker src={v.image} value={v.focus} onChange={(f) => set({ focus: f })} />
        <PhotoChoice model={model} prefix="foto" has onPicked={(ref) => set({ image: ref, focus: undefined })} />
        <Labelled label="Descrizione per Google" side={<Count text={v.alt ?? ''} max={125} />} hint="Cosa si vede nella foto. Serve a Google Immagini e a chi non vede.">
          <Grow aria-label="Descrizione della foto" value={v.alt ?? ''} onInput={(a) => set({ alt: a })} />
        </Labelled>
        {m.modes.includes('nessuna') && mode === 'foto' && (
          <button type="button" class="p-btn p-btn--small p-btn--quiet pe-self-start" onClick={() => choose('nessuna')}>
            Togli la foto
          </button>
        )}
      </div>
    ) : (
      <div class="pe-empty">
        <Icon n="photo" />
        <strong>{label}</strong>
        <PhotoChoice model={model} prefix="foto" has={false} onPicked={(ref) => set({ image: ref })} />
      </div>
    );

  const gallery = () => {
    const g = galleries.find(([id]) => id === v.gallery);
    const counts = m.own ? (m.min ? [4, 5, 6] : []) : [2, 3, 4, 5, 6];
    const n = v.count ?? (m.own ? 6 : 4);
    return (
      <div class="pe-fields">
        <Labelled label="Galleria">
          <select class="pe-input" value={v.gallery ?? ''} onChange={(e) => set({ gallery: (e.target as HTMLSelectElement).value })}>
            {!g && <option value="">Scegli una galleria</option>}
            {galleries.map(([id, title, photos]) => (
              <option value={id} key={id}>
                {title} · {photos.length} foto
              </option>
            ))}
          </select>
        </Labelled>
        {counts.length > 0 && (
          <div class="p-input">
            <span class="p-input__label">Foto mostrate</span>
            <Seg label="Foto mostrate" value={String(n)} options={counts.map((c) => [String(c), String(c)])} onPick={(c) => set({ count: Number(c) })} />
          </div>
        )}
        {g && (
          <div class="pe-thumbs">
            {(m.own && !m.min ? g[2].slice(0, 12) : g[2].slice(0, n)).map((p, i) => (
              <img key={i} src={photoUrl(p.file) ?? ''} alt="" loading="lazy" />
            ))}
          </div>
        )}
        <a class="p-quiet" href={`#/src/content/it/galleries/${v.gallery}.yaml`}>
          Le foto e le loro descrizioni si cambiano nella galleria →
        </a>
      </div>
    );
  };

  const kinds: [Mode, string, string][] = [
    ['nessuna', 'Nessuna', 'none'],
    ['foto', 'Foto', 'photo'],
    ['video', 'Video', 'video'],
    ['galleria', 'Galleria', 'gallery'],
  ];
  return (
    <div class="pe-media">
      {m.modes.length > 1 && (
        <Seg
          label="Tipo di contenuto"
          value={mode}
          onPick={(k) => choose(k as Mode)}
          options={kinds.filter(([k]) => m.modes.includes(k)).map(([k, l, ic]) => [k, <><Icon n={ic} />{l}</>])}
        />
      )}
      {mode === 'foto' && photo(t.media?.native && b.type === 'map' ? "Manca l'immagine della mappa" : 'Nessuna foto scelta')}
      {mode === 'video' && (
        <div class="pe-fields">
          {v.video ? (
            <div class="pe-video">
              <video src={videoUrl(v.video)} muted loop playsInline autoPlay preload="metadata" />
              <div class="pe-row">
                <button type="button" class="p-btn p-btn--small" disabled={busy} onClick={() => vid.current?.click()}>
                  {busy ? 'Preparo il video…' : 'Cambia video'}
                </button>
                <button type="button" class="p-btn p-btn--small p-btn--quiet" onClick={() => set({ video: undefined })}>
                  Togli il video
                </button>
              </div>
            </div>
          ) : (
            <div class="pe-empty">
              <Icon n="video" />
              <strong>Nessun video scelto</strong>
              <button type="button" class="p-btn p-btn--small p-btn--primary" disabled={busy} onClick={() => vid.current?.click()}>
                {busy ? 'Preparo il video…' : 'Scegli il video'}
              </button>
            </div>
          )}
          <input ref={vid} type="file" accept="video/mp4,video/webm" hidden onChange={(e) => pickVideo((e.target as HTMLInputElement).files)} />
          {err && <p class="p-error">{err}</p>}
          <p class="p-quiet">MP4 o WebM fino a 20 MB, gira muto e a ripetizione. La foto qui sotto si vede mentre il video si carica.</p>
          <div class="pe-sub">
            <span class="p-input__label">Foto di copertina</span>
            {photo('Scegli una foto di copertina')}
          </div>
        </div>
      )}
      {mode === 'galleria' && gallery()}
      {mode === 'nessuna' && <p class="p-quiet">Questa sezione non ha foto né video. Scegline uno qui sopra per aggiungerlo.</p>}
    </div>
  );
}

/* ---------- zone: buttons ---------- */

function LinkSelect({ value, onChange, groups }: { value: string; onChange: (v: string) => void; groups: [string, [string, string][]][] }) {
  const known = groups.some(([, opts]) => opts.some(([u]) => u === value));
  const [custom, setCustom] = useState(!known && Boolean(value));
  return (
    <div class="pe-link__where">
      <Icon n="link" />
      <select
        class="pe-input"
        aria-label="Porta a"
        value={custom ? '__altro' : value}
        onChange={(e) => {
          const v = (e.target as HTMLSelectElement).value;
          setCustom(v === '__altro');
          if (v !== '__altro') onChange(v);
        }}
      >
        {!known && !custom && <option value="">Scegli dove porta</option>}
        {groups.map(([label, opts]) => (
          <optgroup label={label} key={label}>
            {opts.map(([u, t]) => (
              <option value={u} key={u}>
                {t}
              </option>
            ))}
          </optgroup>
        ))}
        <option value="__altro">Un altro indirizzo…</option>
      </select>
      {custom && <input class="pe-input" aria-label="Indirizzo" placeholder="https://… oppure /pagina/" value={value} onInput={(e) => onChange((e.target as HTMLInputElement).value)} />}
    </div>
  );
}

function linkGroups(model: Model, page: Data): [string, [string, string][]][] {
  const s = model.settings?.data ?? {};
  const digits = (p: unknown) => String(p ?? '').replace(/[^\d+]/g, '');
  const direct: [string, string][] = [];
  if (s.phone) direct.push([`tel:${digits(s.phone)}`, `Chiamata · ${s.phone}`]);
  if (s.whatsapp) direct.push([`https://wa.me/${digits(s.whatsapp).replace('+', '')}`, `WhatsApp · ${s.whatsapp}`]);
  if (s.email) direct.push([`mailto:${s.email}`, `Email · ${s.email}`]);
  const anchors: [string, string][] = (page.blocks || [])
    .filter((b: Data) => b.anchor)
    .map((b: Data) => [`#${b.anchor}`, `${b.heading || b.title || typeOf(b).name} (#${b.anchor})`]);
  return [
    ['Pagine del sito', pagesOf(model)],
    ['Sezioni di questa pagina', anchors],
    ['Contatto diretto', direct],
  ].filter(([, o]) => (o as unknown[]).length) as [string, [string, string][]][];
}

function ActionsZone({ b, put, groups }: { b: Data; put: (b: Data) => void; groups: [string, [string, string][]][] }) {
  const list: Data[] = b.actions || [];
  const setList = (l: Data[]) => put({ ...b, actions: l.length ? l : undefined });
  const row = (i: number, patch: Data) => setList(list.map((a, k) => (k === i ? { ...a, ...patch } : a)));
  return (
    <div class="pe-fields">
      {list.length ? (
        <div class="pe-links">
          {list.map((a, i) => (
            <div class="pe-link" key={a[ORIGIN] ?? `n${i}`}>
              <input class="pe-input" aria-label="Scritta del pulsante" placeholder="Scritta del pulsante" value={a.label ?? ''} onInput={(e) => row(i, { label: (e.target as HTMLInputElement).value })} />
              <LinkSelect value={a.link ?? ''} onChange={(link) => row(i, { link })} groups={groups} />
              <select class="pe-input pe-link__style" aria-label="Aspetto" value={a.style ?? (i === 0 ? 'principale' : 'secondario')} onChange={(e) => row(i, { style: (e.target as HTMLSelectElement).value })}>
                <option value="principale">Pulsante pieno</option>
                <option value="secondario">Collegamento</option>
              </select>
              <span class="pe-link__acts">
                <button type="button" class="pe-iconbtn" aria-label="Sposta su" disabled={i === 0} onClick={() => setList(move(list, i, i - 1))}><Icon n="up" /></button>
                <button type="button" class="pe-iconbtn pe-iconbtn--danger" aria-label="Togli il pulsante" onClick={() => setList(list.filter((_, k) => k !== i))}><Icon n="x" /></button>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p class="pe-none">Nessun pulsante. Aggiungine uno per portare le persone a un'altra pagina, a una sezione, al telefono o a WhatsApp.</p>
      )}
      <div>
        <button type="button" class="p-btn p-btn--small" onClick={() => setList([...list, { label: '', link: '/contatti/', style: list.length ? 'secondario' : 'principale' }])}>
          <Icon n="plus" />
          Aggiungi un pulsante
        </button>
      </div>
      <Labelled label="Indirizzo di questa sezione" hint="Serve per portare qualcuno direttamente qui, da un pulsante o da un'altra pagina.">
        <div class="pe-prefix">
          <span>#</span>
          <input
            aria-label="Indirizzo di questa sezione"
            placeholder="es. servizi"
            value={b.anchor ?? ''}
            onInput={(e) => {
              const v = (e.target as HTMLInputElement).value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
              put({ ...b, anchor: v || undefined });
            }}
          />
        </div>
      </Labelled>
    </div>
  );
}

/* ---------- zone: reviews or questions shown ---------- */

function PicksZone({ b, put, model }: { b: Data; put: (b: Data) => void; model: Model }) {
  const isFaq = b.type === 'faq';
  const all = listOf(model, isFaq ? 'faq.yaml' : 'reviews.yaml');
  const tags = isFaq ? [...new Set(all.flatMap((q) => q.tags || []))].sort() : [];
  const pool = isFaq && b.tag ? all.filter((q) => (q.tags || []).includes(b.tag)) : all;
  const chosen: string[] | undefined = b.ids;
  const label = (x: Data) => (isFaq ? x.question : `${x.title || x.text?.slice(0, 60)} · ${x.author ?? ''}`);
  const toggle = (id: string) => {
    const set = new Set(chosen ?? []);
    set.has(id) ? set.delete(id) : set.add(id);
    const ids = all.map((x) => x.id).filter((x) => set.has(x));
    if (ids.length) put({ ...b, ids });
  };
  return (
    <div class="pe-fields">
      {isFaq && (
        <Labelled label="Argomento">
          <select class="pe-input" value={b.tag ?? ''} onChange={(e) => put({ ...b, tag: (e.target as HTMLSelectElement).value || undefined, ids: undefined })}>
            <option value="">Tutte le domande</option>
            {tags.map((t) => (
              <option value={t} key={t}>{t}</option>
            ))}
          </select>
        </Labelled>
      )}
      <Seg
        label="Quali mostrare"
        value={chosen ? 'scelte' : 'tutte'}
        onPick={(v) => put({ ...b, ids: v === 'tutte' ? undefined : pool.map((x) => x.id) })}
        options={[['tutte', isFaq ? `Tutte quelle dell'argomento (${pool.length})` : `Tutte (${all.length})`], ['scelte', 'Solo quelle scelte']]}
      />
      {chosen && (
        <ul class="pe-picks">
          {all
            .filter((x) => !isFaq || !b.tag || chosen.includes(x.id) || (x.tags || []).includes(b.tag))
            .map((x) => (
              <li key={x.id}>
                <label class="p-check">
                  <input type="checkbox" checked={chosen.includes(x.id)} onChange={() => toggle(x.id)} />
                  {label(x)}
                </label>
              </li>
            ))}
        </ul>
      )}
      <a class="p-quiet" href={`#/src/content/it/${isFaq ? 'faq' : 'reviews'}.yaml`}>
        {isFaq ? 'Le domande e le risposte si scrivono in «Domande frequenti» →' : 'Le recensioni si scrivono in «Recensioni» →'}
      </a>
    </div>
  );
}

/* ---------- zone: look ---------- */

function LookZone({ b, put }: { b: Data; put: (b: Data) => void }) {
  const t = typeOf(b);
  const L: Data = b.look ?? {};
  const look = (k: string, v: string | undefined) => put(putLook(b, k, v));
  const hasMedia = mediaOf(b).mode === 'foto' || mediaOf(b).mode === 'video';
  const scroll = L.scroll ?? 'normale';
  // "sfondo" exists only for text and photo; "fisso" needs a photo beside the text
  const fx = FX.filter(([k]) => k === scroll || (k === 'sfondo' ? b.type === 'text-image' : k !== 'fisso' || hasMedia));
  const layoutKey = (v: string) => (t.layout?.key === 'side' && v === 'center' ? 'center-text' : v);
  const swatch = (v: string | undefined, label: string, c: string) => (
    <button type="button" class="pe-swatch" aria-pressed={L.bg === v} onClick={() => look('bg', v)}>
      <span style={{ background: c }} />
      {label}
    </button>
  );
  return (
    <div class="pe-look">
      {t.layout && (
        <div class="p-input">
          <span class="p-input__label">Come si presenta</span>
          <div class="pe-layouts">
            {t.layout.options.map(([v, label]) => (
              <button type="button" key={v} class="pe-layout" aria-pressed={(b[t.layout!.key] ?? t.layout!.def) === v} onClick={() => put({ ...b, [t.layout!.key]: v === t.layout!.def && b[t.layout!.key] === undefined ? undefined : v })}>
                <span dangerouslySetInnerHTML={{ __html: MINI[layoutKey(v)] ?? MINI.tiles }} />
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div class="p-input">
        <span class="p-input__label">Mentre si scorre la pagina</span>
        <div class="pe-layouts pe-layouts--fx">
          {fx.map(([k, label, desc, art]) => (
            <button type="button" key={k} class="pe-layout" title={desc} aria-pressed={scroll === k} onClick={() => look('scroll', k)}>
              <span dangerouslySetInnerHTML={{ __html: art }} />
              {label}
            </button>
          ))}
        </div>
        <span class="p-quiet">{FX.find(([k]) => k === scroll)?.[2]} {scroll !== 'normale' && "Lo vedi muoversi nell'anteprima."}</span>
      </div>
      {scroll === 'fisso' && (
        <div class="p-input">
          <span class="p-input__label">Cosa resta fermo</span>
          <Seg fill label="Cosa resta fermo" value={L.fixed ?? 'auto'} onPick={(v) => look('fixed', v)} options={[['auto', 'La parte più corta'], ['testo', 'Il testo'], ['foto', 'La foto']]} />
          <span class="p-quiet">Sul telefono le parti vanno una sotto l'altra e scorrono normalmente.</span>
        </div>
      )}
      <div class="pe-opts">
        {hasMedia && (
          <div class="p-input">
            <span class="p-input__label">Forma della foto</span>
            <Seg fill label="Forma della foto" value={L.ratio ?? 'auto'} onPick={(v) => look('ratio', v === 'auto' ? undefined : v)} options={[['auto', 'Automatica'], ['4:5', 'Verticale'], ['4:3', '4:3'], ['16:9', 'Larga'], ['1:1', 'Quadrata'], ['originale', 'Intera']]} />
          </div>
        )}
        <div class="p-input">
          <span class="p-input__label">Larghezza</span>
          <Seg fill label="Larghezza" value={L.width ?? 'normale'} onPick={(v) => look('width', v)} options={[['stretta', 'Stretta'], ['normale', 'Normale'], ['piena', 'Tutto schermo']]} />
        </div>
        <div class="p-input">
          <span class="p-input__label">Testo allineato</span>
          <Seg fill label="Testo allineato" value={L.align ?? 'auto'} onPick={(v) => look('align', v === 'auto' ? undefined : v)} options={[['auto', 'Come ora'], ['sinistra', 'A sinistra'], ['centro', 'Al centro']]} />
        </div>
        <div class="p-input">
          <span class="p-input__label">Spazio sopra e sotto</span>
          <Seg fill label="Spazio sopra e sotto" value={L.space ?? 'normale'} onPick={(v) => look('space', v)} options={[['compatto', 'Poco'], ['normale', 'Normale'], ['ampio', 'Tanto']]} />
        </div>
        <div class="p-input">
          <span class="p-input__label">Sfondo</span>
          <div class="pe-swatches">
            {swatch(undefined, 'Come ora', 'linear-gradient(135deg,#f5efe3 50%,#e2d6c0 50%)')}
            {swatch('chiaro', 'Carta', '#f5efe3')}
            {swatch('sabbia', 'Sabbia', '#e2d6c0')}
            {swatch('bianco', 'Bianco', '#fffdf8')}
            {swatch('scuro', 'Bosco', '#22301f')}
          </div>
        </div>
        <div class="p-input">
          <span class="p-input__label">Separatore sotto</span>
          <Seg fill label="Separatore sotto" value={L.divider ?? 'nessuno'} onPick={(v) => look('divider', v)} options={[['nessuno', 'Nessuno'], ['linea', 'Linea'], ['montagne', 'Montagne']]} />
        </div>
        <div class="p-input">
          <span class="p-input__label">Si vede su</span>
          <Seg fill label="Si vede su" value={L.device ?? 'tutti'} onPick={(v) => look('device', v)} options={[['tutti', 'Tutti gli schermi'], ['computer', 'Solo computer'], ['telefono', 'Solo telefono']]} />
        </div>
        <Labelled label="Quota per l'altimetro" hint="La quota che segna l'altimetro a lato mentre si scorre (in metri).">
          <input
            class="pe-input"
            type="number"
            min={0}
            max={4810}
            placeholder="—"
            value={b.altitude ?? ''}
            onInput={(e) => {
              const n = parseInt((e.target as HTMLInputElement).value, 10);
              put({ ...b, altitude: Number.isFinite(n) ? n : undefined });
            }}
          />
        </Labelled>
      </div>
    </div>
  );
}

/* ---------- one section ---------- */

const titleOf = (b: Data, model: Model, page: Data): string => {
  const t = typeOf(b);
  if (t.title && b[t.title]) return b[t.title];
  if (b.type === 'quote') return b.text ? `«${b.text}»` : '';
  if (b.type === 'facts') return (b.items || []).map((x: Data) => x.value).filter(Boolean).join(' · ');
  if (b.type === 'curiosity') {
    const s = b.section ?? page.section;
    return listOf(model, 'curiosities.yaml').find((c) => (c.sections || []).includes(s))?.text ?? '';
  }
  return '';
};

function thumbOf(b: Data, model: Model): string | null {
  const v = mediaOf(b);
  if (v.image) return photoUrl(v.image);
  if (v.gallery) return photoUrl(galleriesOf(model).find(([id]) => id === v.gallery)?.[2][0]?.file);
  const it = (b.items || b.tiles || []).find((x: Data) => x.image);
  return it ? photoUrl(it.image) : null;
}

function Tags({ b }: { b: Data }) {
  const v = mediaOf(b);
  const t = typeOf(b);
  const out: ComponentChildren[] = [];
  if (v.mode === 'foto') out.push(v.alt ? <span class="pe-tag"><Icon n="photo" />Foto</span> : <span class="pe-tag pe-tag--warn"><Icon n="warn" />Foto senza descrizione</span>);
  if (v.mode === 'video') out.push(<span class="pe-tag"><Icon n="video" />Video</span>);
  if (v.mode === 'galleria') out.push(<span class="pe-tag"><Icon n="gallery" />Galleria{v.count ? ` · ${v.count} foto` : ''}</span>);
  if (t.media?.modes.length === 1 && t.media.modes[0] === 'foto' && !v.image) out.push(<span class="pe-tag pe-tag--warn"><Icon n="warn" />Manca la foto</span>);
  if (b.type === 'text-image' && !v.image) out.push(<span class="pe-tag pe-tag--warn"><Icon n="warn" />Manca la foto</span>);
  const n = (b.actions || []).length;
  if (n) out.push(<span class="pe-tag"><Icon n="link" />{n === 1 ? '1 pulsante' : `${n} pulsanti`}</span>);
  if (Array.isArray(b.items)) out.push(<span class="pe-tag">{b.items.length} {(t.lists?.title ?? 'elementi').toLowerCase()}</span>);
  if (b.anchor) out.push(<span class="pe-tag"><Icon n="hash" />{b.anchor}</span>);
  if (b.look?.scroll && b.look.scroll !== 'normale') out.push(<span class="pe-tag">{FX.find(([k]) => k === b.look.scroll)?.[1]}</span>);
  if (b.hidden) out.push(<span class="pe-tag"><Icon n="eyeOff" />Nascosta</span>);
  return <>{out}</>;
}

function SectionBody({ b, i, set, put, model, groups }: { b: Data; i: number; set: (p: Path, v: unknown) => void; put: (b: Data) => void; model: Model; groups: [string, [string, string][]][] }) {
  const t = typeOf(b);
  const path: Path = ['blocks', i];
  const text = (key: string, val: string, req = false) => put({ ...b, [key]: val === '' && !req ? undefined : val });
  const texts = (
    <div class="pe-fields">
      {b.type === 'hero' && (
        <p class="pe-hint">
          <Icon n="search" />
          <span>
            Questo è il <strong>titolo principale</strong> della pagina: Google lo legge per primo.
          </span>
        </p>
      )}
      {(t.kicker || t.note) && (
        <div class="pe-two">
          {t.kicker && (
            <Labelled label="Titolo piccolo sopra" hint="Facoltativo.">
              <input class="pe-input" placeholder="es. Valmalenco" value={b.kicker ?? ''} onInput={(e) => text('kicker', (e.target as HTMLInputElement).value)} />
            </Labelled>
          )}
          {t.note && (
            <Labelled label="Quota o nota" hint="Accanto al titolo piccolo.">
              <input class="pe-input" placeholder="es. 1950 m" value={b.note ?? ''} onInput={(e) => text('note', (e.target as HTMLInputElement).value)} />
            </Labelled>
          )}
        </div>
      )}
      {t.title && (
        <Labelled label={b.type === 'hero' ? 'Titolo principale' : 'Titolo'}>
          <input class="pe-input pe-input--title" placeholder={t.name} value={b[t.title] ?? ''} onInput={(e) => text(t.title!, (e.target as HTMLInputElement).value, b.type === 'hero')} />
        </Labelled>
      )}
      {t.lead && (
        <Labelled label="Frase in evidenza">
          <Grow aria-label="Frase in evidenza" value={b.lead ?? ''} onInput={(v) => text('lead', v)} />
        </Labelled>
      )}
      {t.body && (
        <Labelled label={t.bodyLabel ?? 'Testo'}>
          <Markdown label={t.bodyLabel ?? 'Testo'} value={b[t.body] ?? ''} onInput={(v) => text(t.body!, v, t.bodyReq)} />
        </Labelled>
      )}
      {(t.fields ?? []).map((s) => (
        <FieldEdit key={s.key} spec={s} obj={b} path={path} set={set} />
      ))}
      {b.type === 'curiosity' && <p class="p-quiet">Il testo viene scelto tra quelli della lista «Lo sapevi?».</p>}
    </div>
  );
  const lists = t.lists && (
    <Zone icon="cards" title={t.lists.title}>
      {t.lists.specs
        .filter((s) => b.type !== 'hero' || s.key !== 'tiles' || b.layout === 'mosaic' || (b.tiles || []).length)
        .map((s) => (
          <FieldEdit key={s.key} spec={s} obj={b} path={path} set={set} />
        ))}
    </Zone>
  );
  return (
    <div class="pe-card__body">
      {t.media ? (
        <div class="pe-pair">
          <Zone icon="text" title="Testi">{texts}</Zone>
          <Zone icon="photo" title={t.media.own ? 'Galleria' : 'Foto, video o galleria'}>
            <MediaZone b={b} put={put} model={model} />
          </Zone>
        </div>
      ) : (
        <Zone icon="text" title="Testi">{texts}</Zone>
      )}
      {lists}
      {t.picks && (
        <Zone icon={t.picks === 'faq' ? 'question' : 'star'} title={t.picks === 'faq' ? 'Domande mostrate' : 'Recensioni mostrate'}>
          <PicksZone b={b} put={put} model={model} />
        </Zone>
      )}
      <Zone icon="link" title="Pulsanti e link">
        <ActionsZone b={b} put={put} groups={groups} />
      </Zone>
      <details class="pe-more">
        <summary>
          <Icon n="right" />
          Aspetto e altre opzioni
        </summary>
        <LookZone b={b} put={put} />
      </details>
    </div>
  );
}

/* ---------- adding a section ---------- */

function Picker({ onPick, onClose }: { onPick: (type: string) => void; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  return (
    <div class="pe-modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="pe-modal__box" role="dialog" aria-modal="true" aria-label="Aggiungi una sezione">
        <header>
          <div>
            <h2>Aggiungi una sezione</h2>
            <p class="p-quiet">Ogni sezione ha titolo, testo, foto o video e pulsanti. Cambia solo come si presenta.</p>
          </div>
          <button type="button" class="pe-iconbtn" aria-label="Chiudi" onClick={onClose}>
            <Icon n="x" />
          </button>
        </header>
        <div class="pe-picker">
          {Object.entries(TYPES)
            .filter(([, t]) => t.add)
            .map(([k, t]) => (
              <button type="button" key={k} onClick={() => onPick(k)}>
                <span class="pe-picker__name">
                  <Icon n={t.icon} />
                  <strong>{t.name}</strong>
                </span>
                <span>{t.desc}</span>
              </button>
            ))}
          <button type="button" disabled title="Arriva con il prossimo aggiornamento">
            <span class="pe-picker__name">
              <Icon n="gift" />
              <strong>Buoni regalo</strong>
              <span class="pe-new">in arrivo</span>
            </span>
            <span>I buoni da acquistare online, con prezzo e validità.</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Google ---------- */

interface Check {
  ok: boolean;
  title: string;
  text: string;
  info?: boolean; // shown, not counted in the score
}
const allText = (v: unknown): string => (typeof v === 'string' ? v : Array.isArray(v) ? v.map(allText).join(' ') : v && typeof v === 'object' ? Object.values(v).map(allText).join(' ') : '');

export function checks(data: Data): Check[] {
  const seo = data.seo ?? {};
  const t: string = seo.title ?? '';
  const d: string = seo.description ?? '';
  const blocks: Data[] = (data.blocks || []).filter((b: Data) => !b.hidden);
  const words = allText(blocks).toLowerCase() + ' ' + (t + ' ' + d).toLowerCase();
  const kw: string[] = seo.keywords || [];
  // a phrase counts when each of its words is in the page ("maneggio Sondrio" matches "Maneggio ad Albosaggia, Sondrio")
  const missing = kw.filter((k) => !k.toLowerCase().split(/s+/).filter((w) => w.length > 2).every((w) => words.includes(w)));
  const photos = blocks.flatMap((b) => {
    const v = mediaOf(b);
    return [...(v.image ? [v.alt] : []), ...[...(b.items || []), ...(b.tiles || [])].filter((x: Data) => x.image).map((x: Data) => x.alt)];
  });
  const noAlt = photos.filter((a) => !a || String(a).trim().length < 8).length;
  const links = blocks.flatMap((b) => [...(b.actions || []).map((a: Data) => a.link), ...(b.items || []).map((x: Data) => x.link), ...(b.tiles || []).map((x: Data) => x.link), b.link]).filter((l) => typeof l === 'string' && l.startsWith('/'));
  return [
    { ok: t.length >= 30 && t.length <= 60, title: 'Titolo per Google', text: t.length > 60 ? `Troppo lungo: Google lo taglia (${t.length} caratteri su 60).` : t.length < 30 ? 'Troppo corto: aggiungi il luogo o il servizio.' : 'Lunghezza giusta.' },
    { ok: d.length >= 70 && d.length <= 155, title: 'Descrizione per Google', text: d.length > 155 ? `Troppo lunga (${d.length} su 155).` : d.length < 70 ? 'Troppo corta: racconta cosa si trova nella pagina.' : 'Lunghezza giusta.' },
    {
      ok: kw.length > 0 && !missing.length,
      title: 'Frasi di ricerca nei testi',
      text: !kw.length ? 'Aggiungi qui sotto le frasi che le persone cercano su Google.' : missing.length ? `Non compaiono nei testi: ${missing.join(', ')}.` : 'Tutte compaiono nei testi della pagina.',
    },
    { ok: noAlt === 0, title: 'Ogni foto ha la sua descrizione', text: noAlt ? `${noAlt} foto senza descrizione (o troppo corta).` : `${photos.length} foto, tutte descritte.` },
    { ok: Boolean(blocks[0]?.type === 'hero' && blocks[0].title), title: 'Un solo titolo principale', text: "Lo prende dall'apertura." },
    { ok: links.length >= 2, title: 'Collegamenti ad altre pagine del sito', text: `${links.length} collegamenti: aiutano Google a trovare le altre pagine.` },
    { ok: Boolean(seo.image), title: 'Foto per la condivisione', text: seo.image ? 'Si vede quando la pagina viene condivisa.' : 'Scegline una qui sotto.' },
    { ok: false, info: true, title: 'Traduzioni', text: 'Le versioni in inglese, tedesco, francese, spagnolo e russo arrivano con il prossimo aggiornamento.' },
  ];
}
export const score = (list: Check[]) => {
  const counted = list.filter((c) => !c.info);
  return [counted.filter((c) => c.ok).length, counted.length] as const;
};

function Chips({ list, onChange, placeholder, place }: { list: string[]; onChange: (l: string[] | undefined) => void; placeholder: string; place?: boolean }) {
  const [v, setV] = useState('');
  const add = () => {
    const x = v.trim();
    if (x && !list.some((k) => k.toLowerCase() === x.toLowerCase())) onChange([...list, x]);
    setV('');
  };
  return (
    <div class="pe-chips">
      {list.map((k) => (
        <span class={`pe-chip${place ? ' pe-chip--place' : ''}`} key={k}>
          {place && <Icon n="pin" />}
          {k}
          <button type="button" aria-label={`Togli ${k}`} onClick={() => onChange(list.filter((x) => x !== k).length ? list.filter((x) => x !== k) : undefined)}>
            ×
          </button>
        </span>
      ))}
      <input
        placeholder={placeholder}
        aria-label={placeholder}
        value={v}
        onInput={(e) => setV((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
          } else if (e.key === 'Backspace' && !v && list.length) onChange(list.slice(0, -1).length ? list.slice(0, -1) : undefined);
        }}
        onBlur={add}
      />
    </div>
  );
}

function SeoTab({ data, set, model }: { data: Data; set: (p: Path, v: unknown) => void; model: Model }) {
  const seo = data.seo ?? {};
  const list = checks(data);
  const [ok, n] = score(list);
  const url = `${SITE_URL.replace(/^https?:\/\//, '')}/${data.slug ? `${data.slug}/` : ''}`;
  const [lib, setLib] = useState(false);
  return (
    <div class="pe-seo">
      <div class="pe-stack">
        <section class="pe-box">
          <h3>Come appare su Google</h3>
          <p class="p-quiet">Si aggiorna mentre scrivi.</p>
          <div class="pe-serp">
            <div class="pe-serp__site">
              <span class="pe-serp__fav">
                <img src="/favicon.png" alt="" />
              </span>
              <span>
                Equitazione Alpina
                <br />
                <span class="pe-serp__url">https://{url}</span>
              </span>
            </div>
            <div class="pe-serp__title">{seo.title || 'Titolo per Google'}</div>
            <div class="pe-serp__desc">{seo.description || 'Descrizione per Google'}</div>
          </div>
          <div class="pe-fields">
            <FieldEdit spec={{ key: 'title', kind: 'line', label: 'Titolo per Google', req: true, limit: 60, hint: 'Il nome del sito, cosa offri e dove.' }} obj={seo} path={['seo']} set={set} />
            <FieldEdit spec={{ key: 'description', kind: 'para', label: 'Descrizione per Google', req: true, limit: 155, hint: 'Due righe che invogliano a cliccare.' }} obj={seo} path={['seo']} set={set} />
            <Labelled label="Indirizzo della pagina" hint={data.slug ? "L'indirizzo non si cambia da qui: i collegamenti già condivisi smetterebbero di funzionare." : 'La pagina iniziale non cambia indirizzo.'}>
              <div class="pe-prefix">
                <span>{SITE_URL.replace(/^https?:\/\//, '')}/</span>
                <input value={data.slug ? `${data.slug}/` : ''} placeholder="(pagina iniziale)" disabled aria-label="Indirizzo della pagina" />
              </div>
            </Labelled>
          </div>
        </section>
        <section class="pe-box">
          <h3>Cosa cercano le persone</h3>
          <p class="p-quiet">Le frasi e i paesi per cui vuoi essere trovato. Ti avvisiamo se le frasi non compaiono nei testi della pagina.</p>
          <div class="pe-fields">
            <div class="p-input">
              <span class="p-input__label">Frasi di ricerca</span>
              <Chips list={seo.keywords ?? []} onChange={(l) => set(['seo', 'keywords'], l)} placeholder="Aggiungi una frase e premi Invio" />
            </div>
            <div class="p-input">
              <span class="p-input__label">Zone da cui arrivano i clienti</span>
              <Chips place list={seo.areaServed ?? []} onChange={(l) => set(['seo', 'areaServed'], l)} placeholder="Aggiungi un paese, es. Chiuro" />
              <span class="p-quiet">
                {data.localBusiness
                  ? 'Finiscono nei dati dell’attività che legge Google (e Google Maps). Non creano pagine finte, che Google penalizza.'
                  : 'Si usano nelle pagine con i dati dell’attività (la Home). Su questa pagina servono solo ai controlli.'}
              </span>
            </div>
          </div>
        </section>
        <section class="pe-box">
          <h3>Quando la pagina viene condivisa</h3>
          <p class="p-quiet">WhatsApp, Facebook, Messenger.</p>
          <div class="pe-share-row">
            <div class="pe-share">
              {seo.image ? <img src={photoUrl(seo.image) ?? ''} alt="" /> : <div class="pe-share__none">Nessuna foto</div>}
              <div>
                <small>{SITE_URL.replace(/^https?:\/\/(www\.)?/, '')}</small>
                <strong>{seo.title || data.title}</strong>
              </div>
            </div>
            <div class="pe-fields">
              <PhotoPicker label="Carica una foto" prefix="condivisione" onPicked={([f]) => set(['seo', 'image'], f)} />
              <button type="button" class="p-btn p-btn--small" onClick={() => setLib(true)}>
                <Icon n="gallery" />
                Scegli tra le foto del sito
              </button>
              {lib && <Library model={model} onPick={(f) => set(['seo', 'image'], f)} onClose={() => setLib(false)} />}
            </div>
          </div>
        </section>
        <section class="pe-box">
          <h3>Avanzate</h3>
          <label class="pe-switch">
            <input type="checkbox" checked={!data.noindex} onChange={(e) => set(['noindex'], (e.target as HTMLInputElement).checked ? undefined : true)} />
            Mostra questa pagina su Google
          </label>
        </section>
      </div>
      <aside class="pe-box pe-seo__aside">
        <div class="pe-score">
          <span class="pe-ring" style={{ '--p': Math.round((ok / n) * 100) }}>
            <span>
              {ok}/{n}
            </span>
          </span>
          <div>
            <h3>Pronta per Google</h3>
            <p class="p-quiet">Controlli fatti mentre scrivi.</p>
          </div>
        </div>
        <ul class="pe-checks">
          {list.map((c) => (
            <li key={c.title}>
              <Icon n={c.ok ? 'check' : c.info ? 'globe' : 'warn'} cls={c.ok ? 'ok' : c.info ? 'info' : 'warn'} />
              <span>
                {c.title}
                <small>{c.text}</small>
              </span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

/* ---------- the page ---------- */

const LANGS: [string, string][] = [['it', 'Italiano'], ['en', 'Inglese'], ['de', 'Tedesco'], ['fr', 'Francese'], ['es', 'Spagnolo'], ['ru', 'Russo']];
const newKey = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function PageEditor({ item, model }: { item: Item; model: Model }) {
  const { data } = working(item);
  const blocks: Data[] = data.blocks || [];
  const set = (path: Path, value: unknown) => saveDraft(item, setIn(data, path, value));
  const putBlock = (i: number) => (b: Data) => set(['blocks', i], b);
  const setBlocks = (l: Data[]) => set(['blocks'], l);
  const [open, setOpen] = useState(0);
  const [view, setView] = useState<'contenuto' | 'seo' | 'impostazioni'>('contenuto');
  const [pv, setPv] = useState(() => localStorage.getItem('pannello.preview') !== 'off');
  const [lang, setLang] = useState('it');
  const [adding, setAdding] = useState<number | null>(null);
  const [focusPv, setFocusPv] = useState(0); // bumped to scroll the preview to the open section
  const col = useRef<HTMLDivElement>(null);
  const issues = allDrafts()[item.id] ? problems(item, data) : [];
  const list = checks(data);
  const [ok, n] = score(list);
  const groups = linkGroups(model, data);
  const live = pageUrl(data.slug ?? '');

  const showCard = (i: number) =>
    requestAnimationFrame(() => {
      const el = document.getElementById(`pe-card-${i}`);
      el?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  const toggle = (i: number) => {
    const next = open === i ? -1 : i;
    setOpen(next);
    if (next >= 0) {
      setFocusPv((x) => x + 1);
      showCard(next);
    }
  };
  const togglePv = () => {
    localStorage.setItem('pannello.preview', pv ? 'off' : 'on');
    setPv(!pv);
  };
  const add = (type: string, at: number) => {
    const b = { ...TYPES[type].add!(data, model), [ORIGIN]: newKey() };
    const l = [...blocks];
    l.splice(at + 1, 0, b);
    setBlocks(l);
    setAdding(null);
    setOpen(at + 1);
    setFocusPv((x) => x + 1);
    showCard(at + 1);
  };
  const dup = (i: number) => {
    const copy = { ...strip(structuredClone(blocks[i])), [ORIGIN]: newKey() };
    if (copy.anchor) delete copy.anchor; // an address must stay unique on the page
    const l = [...blocks];
    l.splice(i + 1, 0, copy);
    setBlocks(l);
    setOpen(i + 1);
  };
  const del = (i: number) => {
    const name = titleOf(blocks[i], model, data) || typeOf(blocks[i]).name;
    if (!confirm(`Eliminare la sezione «${name}» dalla pagina? Finché non pubblichi puoi ancora annullare tutte le modifiche alla pagina.`)) return;
    setBlocks(blocks.filter((_, k) => k !== i));
    setOpen(-1);
  };
  const mv = (i: number, to: number) => {
    setBlocks(move(blocks, i, to));
    if (open === i) setOpen(to);
  };

  const card = (b: Data, i: number) => {
    const t = typeOf(b);
    const isOpen = i === open;
    const title = titleOf(b, model, data);
    const thumb = thumbOf(b, model);
    const hero = b.type === 'hero';
    return (
      <article class={`pe-card${isOpen ? ' pe-card--open' : ''}${b.hidden ? ' pe-card--off' : ''}`} id={`pe-card-${i}`} key={b[ORIGIN] ?? `n${i}`}>
        <div class="pe-card__head" role="button" tabIndex={0} aria-expanded={isOpen} onClick={() => toggle(i)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), toggle(i))}>
          <span class="pe-card__n">{i + 1}</span>
          {thumb ? <img class="pe-card__thumb" src={thumb} alt="" loading="lazy" /> : <span class="pe-card__thumb"><Icon n={t.icon} /></span>}
          <span class="pe-card__main">
            <span class="pe-tag pe-tag--type">{t.name}</span>
            <span class={`pe-card__title${title ? '' : ' pe-card__title--empty'}`}>{title || 'Senza titolo'}</span>
            <span class="pe-card__meta">
              <Tags b={b} />
            </span>
          </span>
          <span class="pe-card__acts" onClick={(e) => e.stopPropagation()}>
            <button type="button" class="pe-iconbtn" title="Sposta su" aria-label="Sposta su" disabled={hero || i <= 1} onClick={() => mv(i, i - 1)}><Icon n="up" /></button>
            <button type="button" class="pe-iconbtn" title="Sposta giù" aria-label="Sposta giù" disabled={hero || i === blocks.length - 1} onClick={() => mv(i, i + 1)}><Icon n="down" /></button>
            <button type="button" class="pe-iconbtn" title={b.hidden ? 'Mostra sul sito' : 'Nascondi dal sito'} aria-label={b.hidden ? 'Mostra sul sito' : 'Nascondi dal sito'} disabled={hero} onClick={() => putBlock(i)({ ...b, hidden: b.hidden ? undefined : true })}><Icon n={b.hidden ? 'eyeOff' : 'eye'} /></button>
            <button type="button" class="pe-iconbtn" title="Duplica" aria-label="Duplica" disabled={hero} onClick={() => dup(i)}><Icon n="copy" /></button>
            <button type="button" class="pe-iconbtn pe-iconbtn--danger" title="Elimina" aria-label="Elimina" disabled={hero} onClick={() => del(i)}><Icon n="trash" /></button>
          </span>
          <span class="pe-card__chev"><Icon n="down" /></span>
        </div>
        {isOpen && <SectionBody b={b} i={i} set={set} put={putBlock(i)} model={model} groups={groups} />}
      </article>
    );
  };

  return (
    <div class={`pe${pv ? '' : ' pe--nopv'}`}>
      <div class="pe__col" ref={col}>
        <div class="pe__wrap">
          <header class="pe-head">
            <div class="pe-head__title">
              <h1>{data.title || item.title}</h1>
              <span class="pe-head__url">
                {data.draft ? 'Nascosta: non è sul sito' : <a href={live} target="_blank" rel="noopener">{live.replace(/^https?:\/\//, '')} <Icon n="ext" /></a>}
              </span>
            </div>
            <div class="pe-langs" role="group" aria-label="Lingua">
              {LANGS.map(([k, name]) => (
                <button type="button" key={k} aria-pressed={lang === k} title={k === 'it' ? name : `${name}: traduzione in arrivo`} onClick={() => setLang(k)}>
                  <i class={k === 'it' ? '' : 'todo'} />
                  {k.toUpperCase()}
                </button>
              ))}
            </div>
            <button type="button" class="p-btn p-btn--small pe-pvbtn" onClick={togglePv}>
              <Icon n={pv ? 'eyeOff' : 'eye'} />
              {pv ? 'Nascondi anteprima' : 'Mostra anteprima'}
            </button>
          </header>
          {lang !== 'it' && (
            <div class="pe-langnote">
              <Icon n="globe" />
              <span>
                <strong>{LANGS.find(([k]) => k === lang)![1]}: non ancora tradotta.</strong> Le traduzioni arrivano con il prossimo aggiornamento: i campi mostreranno il testo italiano accanto a quello tradotto, foto e collegamenti restano gli stessi.
              </span>
            </div>
          )}
          <DraftBar item={item} />
          {issues.length > 0 && (
            <div class="p-issues" role="status">
              <strong>Da sistemare prima di pubblicare:</strong>
              <ul>{issues.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
          <div class="pe-stats">
            <button type="button" class="pe-stat" onClick={() => setView('contenuto')}>
              <span class="pe-stat__ico"><Icon n="cards" /></span>
              <span>
                <strong>{blocks.length} sezioni</strong>
                <span>{blocks.filter((b) => b.hidden).length || 'nessuna'} nascoste</span>
              </span>
            </button>
            <button type="button" class="pe-stat" onClick={() => setView('seo')}>
              <span class="pe-ring pe-ring--small" style={{ '--p': Math.round((ok / n) * 100) }}>
                <span>{ok}/{n}</span>
              </span>
              <span>
                <strong>Google</strong>
                <span>{n - ok ? `${n - ok} ${n - ok === 1 ? 'cosa' : 'cose'} da sistemare` : 'tutto a posto'}</span>
              </span>
            </button>
            <button type="button" class="pe-stat" onClick={() => setLang(lang === 'it' ? 'en' : 'it')}>
              <span class="pe-stat__ico"><Icon n="globe" /></span>
              <span>
                <strong>Lingue</strong>
                <span>Italiano · 5 in arrivo</span>
              </span>
            </button>
          </div>
          <div class="pe-tabs" role="tablist">
            {(
              [
                ['contenuto', 'Contenuto'],
                ['seo', 'Google e condivisione'],
                ['impostazioni', 'Impostazioni pagina'],
              ] as const
            ).map(([k, label]) => (
              <button type="button" role="tab" key={k} aria-selected={view === k} onClick={() => setView(k)}>
                {label}
              </button>
            ))}
          </div>
          {view === 'contenuto' && (
            <div class="pe-list">
              {blocks.map((b, i) => (
                <Fragment key={b[ORIGIN] ?? `n${i}`}>
                  {card(b, i)}
                  <div class="pe-ins">
                    <button type="button" onClick={() => setAdding(i)}>
                      <Icon n="plus" />
                      Aggiungi qui
                    </button>
                  </div>
                </Fragment>
              ))}
              <button type="button" class="p-btn pe-addend" onClick={() => setAdding(blocks.length - 1)}>
                <Icon n="plus" />
                Aggiungi una sezione in fondo
              </button>
            </div>
          )}
          {view === 'seo' && <SeoTab data={data} set={set} model={model} />}
          {view === 'impostazioni' && (
            <section class="pe-box pe-fields">
              <h3>Pagina</h3>
              <Visibility item={item} data={data} model={model} />
              <FieldEdit spec={{ key: 'title', kind: 'line', label: 'Nome della pagina', req: true, hint: 'Compare nel percorso in cima alla pagina e negli elenchi.' }} obj={data} path={[]} set={set} />
              <FieldEdit spec={{ key: 'label', kind: 'line', label: 'Nome nel menu', hint: 'Se vuoto si usa il nome della pagina.' }} obj={data.nav ?? {}} path={['nav']} set={set} />
              <Mockup item={item} data={data} set={set} />
              <p class="p-quiet">
                Sezione del sito: {SECTIONS[data.section] ?? data.section} · Indirizzo: /{data.slug ? `${data.slug}/` : ''}
              </p>
            </section>
          )}
        </div>
      </div>
      {pv && (
        <div class="pe__pv">
          <Preview
            data={data}
            pub={item.data}
            model={model}
            sel={view === 'contenuto' ? open : -1}
            focus={focusPv}
            onSelect={(i) => {
              setView('contenuto');
              setOpen(i);
              showCard(i);
            }}
          />
        </div>
      )}
      {adding !== null && <Picker onPick={(t) => add(t, adding)} onClose={() => setAdding(null)} />}
    </div>
  );
}
