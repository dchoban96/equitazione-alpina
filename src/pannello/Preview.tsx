// Live preview of the page being edited. A published page is shown as itself,
// changed in place as you type (live.ts). A page not published yet, and any
// section the published page cannot show yet, is drawn here in the site's
// colours and type: close to the site, but not the site itself.
import { Fragment, render as paint, type ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { photoUrl, type Model } from './content';
import { videoUrl, type Data } from './Editor';
import { Icon } from './icons';
import { md } from './md';
import { reveal, setup, show, type Live } from './live';
import PV_CSS from './preview.css?inline';
import { galleriesOf, listOf, mediaOf, TYPES } from './PageEditor';

const RATIO: Record<string, string> = { '4:5': '4 / 5', '4:3': '4 / 3', '16:9': '16 / 9', '1:1': '1 / 1', originale: 'auto' };
const RIDGE =
  '<svg class="pv-ridge" viewBox="0 0 400 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 40V26l40-12 30 8 45-18 40 14 30-6 50 16 40-12 35 8 40-10 50 14v20z" fill="#dfe7d5"/><path d="M0 40V32l55-10 35 6 50-12 45 12 40-4 45 10 50-12 40 8 40-4v24z" fill="#c9d6bd"/></svg>';

const Md = ({ s, cls = '' }: { s?: string; cls?: string }) => (s ? <div class={`pv-prose ${cls}`} dangerouslySetInnerHTML={{ __html: md(s) }} /> : null);
const firstPara = (s?: string) => (s || '').split(/\n\s*\n/)[0];
const img = (ref: unknown, focus?: string, cls = '') => {
  const url = photoUrl(ref);
  return url ? <img class={cls} src={url} alt="" loading="lazy" style={focus ? { objectPosition: focus } : undefined} /> : null;
};

function Head({ b }: { b: Data }) {
  return (
    <>
      {(b.kicker || b.note) && (
        <p class="pv-kicker">
          {b.kicker}
          {b.note && <span>{b.note}</span>}
        </p>
      )}
      {b.heading && <h2>{b.heading}</h2>}
    </>
  );
}

function Btns({ b }: { b: Data }) {
  const list: Data[] = b.actions || [];
  if (!list.length) return null;
  return (
    <div class="pv-btns">
      {list.map((a, i) =>
        (a.style ?? (i ? 'secondario' : 'principale')) === 'secondario' ? (
          <span class="pv-link" key={i}>{a.label || 'Collegamento'} →</span>
        ) : (
          <span class="pv-btn" key={i}>{a.label || 'Pulsante'}</span>
        ),
      )}
    </div>
  );
}

/** The photo, video or gallery of a section. `empty`: show a placeholder when the site needs a photo. */
function Media({ b, model, empty }: { b: Data; model: Model; empty?: boolean }) {
  const v = mediaOf(b);
  if (v.mode === 'galleria') {
    const photos = galleriesOf(model).find(([id]) => id === v.gallery)?.[2] ?? [];
    return <div class="pv-gal">{photos.slice(0, v.count ?? (b.type === 'gallery-preview' ? 6 : 4)).map((p, i) => <Fragment key={i}>{img(p.file, p.focus)}</Fragment>)}</div>;
  }
  if (v.mode === 'video')
    return (
      <div class="pv-video">
        {img(v.image, v.focus, 'pv-img') ?? <div class="pv-img pv-empty" />}
        {v.video && <video class="pv-img" src={videoUrl(v.video)} muted loop playsInline autoPlay preload="metadata" />}
      </div>
    );
  if (v.image) return img(v.image, v.focus, 'pv-img');
  if (empty)
    return (
      <div class="pv-img pv-empty">
        <Icon n="photo" />
        Foto da scegliere
      </div>
    );
  return null;
}

/** Hero background: photo, with the video playing over it. */
function HeroBg({ b }: { b: Data }) {
  const v = mediaOf(b);
  return (
    <>
      {img(v.image, v.focus)}
      {v.video && <video src={videoUrl(v.video)} muted loop playsInline autoPlay preload="metadata" />}
    </>
  );
}

function render(b: Data, model: Model, page: Data): ComponentChildren {
  const media = <Media b={b} model={model} />;
  switch (b.type) {
    case 'hero': {
      const v = mediaOf(b);
      const kicker = b.kicker && <p class="pv-kicker">{b.kicker}</p>;
      if (b.layout === 'mosaic')
        return (
          <>
            <div class="pv-hero pv-hero--short">
              <HeroBg b={b} />
              <div class="pv-hero__in">
                <h1>{b.title}</h1>
                <Md s={firstPara(b.intro)} />
                <Btns b={b} />
              </div>
            </div>
            {(b.tiles || []).length > 0 && (
              <div class="pv-tiles">
                {b.tiles.map((t: Data, i: number) =>
                  t.image ? (
                    <Fragment key={i}>{img(t.image, t.focus)}</Fragment>
                  ) : t.highlight ? (
                    <div class="pv-tile pv-tile--dark" key={i}>{t.text}</div>
                  ) : (
                    <div class="pv-tile" key={i}>
                      <strong>{t.title}</strong>
                      <span>{t.label || 'Scopri'} →</span>
                    </div>
                  ),
                )}
              </div>
            )}
          </>
        );
      if (b.layout === 'center')
        return (
          <div class="pv-hero pv-hero--center">
            <HeroBg b={b} />
            <div class="pv-hero__in">
              {kicker}
              <h1>{b.title}</h1>
              <Btns b={b} />
            </div>
          </div>
        );
      return (
        <>
          <div class={`pv-hero2${v.image || v.video ? '' : ' pv-hero2--text'}`}>
            <div>
              {kicker}
              <h1>{b.title}</h1>
              <Md s={b.intro} />
              <Btns b={b} />
            </div>
            {(v.image || v.video) && (
              <div class="pv-hero2__media">
                {media}
                {(b.panel || []).length > 0 && (
                  <dl class="pv-panel">
                    {b.panel.slice(0, 4).map((p: Data, i: number) => (
                      <div key={i}>
                        <dt>{p.label}</dt>
                        <dd>{p.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )}
          </div>
          {b.closing && (
            <p class="pv-closing">
              “{b.closing}”<small>{b.footnote}</small>
            </p>
          )}
        </>
      );
    }
    case 'text':
      return mediaOf(b).mode !== 'nessuna' ? (
        <div class="pv-split">
          <div>
            <Head b={b} />
            <Md s={b.body} />
            <Btns b={b} />
          </div>
          {media}
        </div>
      ) : (
        <>
          <Head b={b} />
          <Md s={b.body} />
          <Btns b={b} />
        </>
      );
    case 'text-image': {
      const fig = (
        <figure class="pv-fig">
          <Media b={b} model={model} empty />
          {b.caption && <figcaption>{b.caption}</figcaption>}
        </figure>
      );
      const txt = (
        <div>
          <Head b={b} />
          {b.lead && <p class="pv-lead">{b.lead}</p>}
          <Md s={b.body} />
          {(b.details || []).length > 0 && (
            <dl class="pv-details">
              {b.details.map((d: Data, i: number) => (
                <div key={i}>
                  <dt>{d.label}</dt>
                  <dd>{d.value}</dd>
                </div>
              ))}
            </dl>
          )}
          <Btns b={b} />
        </div>
      );
      if (b.look?.scroll === 'sfondo')
        return (
          <div class="pv-fixbg">
            <Media b={b} model={model} empty />
            <div class="pv-fixbg__text">{txt}</div>
          </div>
        );
      const side = b.side ?? 'right';
      if (side === 'overlay')
        return (
          <div class="pv-over">
            <Media b={b} model={model} empty />
            <div class="pv-over__in">{txt}</div>
          </div>
        );
      if (side === 'wide')
        return (
          <>
            <div class="pv-wide">{fig}</div>
            <div class="pv-narrow">{txt}</div>
          </>
        );
      if (side === 'center')
        return (
          <>
            <div class="pv-center">{txt}</div>
            <div class="pv-center pv-center--media">{fig}</div>
          </>
        );
      if (side === 'below')
        return (
          <>
            {txt}
            {fig}
          </>
        );
      return (
        <div class={`pv-split${side === 'left' ? ' pv-split--left' : ''}`}>
          {txt}
          {fig}
        </div>
      );
    }
    case 'facts':
      return (
        <>
          <Head b={b} />
          <dl class="pv-facts">
            {(b.items || []).map((x: Data, i: number) => (
              <div key={i}>
                <dt>{x.label}</dt>
                <dd>{x.value}</dd>
              </div>
            ))}
          </dl>
          {media}
          <Btns b={b} />
        </>
      );
    case 'cards': {
      const style = b.style ?? 'tiles';
      return (
        <>
          <Head b={b} />
          {media}
          <div class={`pv-cards pv-cards--${style}`}>
            {(b.items || []).map((x: Data, i: number) => (
              <div class="pv-card" key={i}>
                {style !== 'tiles' && img(x.image, x.focus)}
                {x.label && style === 'tiles' && <small class="pv-card__label">{x.label}</small>}
                <h3>{x.title}</h3>
                <Md s={x.text} />
                {x.link && <span class="pv-link">{x.label || 'Scopri'} →</span>}
              </div>
            ))}
          </div>
          <Btns b={b} />
        </>
      );
    }
    case 'places':
      return (
        <>
          <Head b={b} />
          {media}
          <div class="pv-places">
            {(b.items || []).map((x: Data, i: number) => (
              <div key={i}>
                {x.altitude && <small>{x.approximate ? '≈ ' : ''}{x.altitude} m</small>}
                <h3>{x.name}</h3>
                <Md s={x.text} />
                {x.season && <span class="pv-chip">{x.season}</span>}
              </div>
            ))}
          </div>
          <Btns b={b} />
        </>
      );
    case 'quote':
      return (
        <>
          <blockquote class="pv-bigquote">
            «{b.text}»{b.author && <small>{b.author}</small>}
          </blockquote>
          {media}
          <Btns b={b} />
        </>
      );
    case 'gallery-preview':
      return (
        <>
          <Head b={b} />
          {media}
          {b.link && <span class="pv-link">Vedi tutte le foto →</span>}
          <Btns b={b} />
        </>
      );
    case 'gallery': {
      const photos = galleriesOf(model).find(([id]) => id === b.gallery)?.[2] ?? [];
      return (
        <>
          <Head b={b} />
          <div class="pv-grid">{photos.slice(0, 9).map((p, i) => <Fragment key={i}>{img(p.file, p.focus)}</Fragment>)}</div>
          {photos.length > 9 && <p class="pv-ph">e altre {photos.length - 9} foto</p>}
          <Btns b={b} />
        </>
      );
    }
    case 'reviews': {
      const all = listOf(model, 'reviews.yaml');
      const shown = b.ids ? b.ids.map((id: string) => all.find((r) => r.id === id)).filter(Boolean) : all;
      return (
        <>
          <Head b={b} />
          {(b.rating || b.count) && (
            <div class="pv-rev">
              <strong>{b.rating}</strong>
              <span class="pv-stars">★★★★★</span>
              <span>{b.count}</span>
            </div>
          )}
          {media}
          <div class="pv-revs">
            {shown.slice(0, 2).map((r: Data, i: number) => (
              <blockquote class="pv-quote" key={i}>
                {r.title && <strong>{r.title}</strong>}
                {r.text}
                <small>
                  {r.author}
                  {r.date ? ` · ${r.date}` : ''}
                </small>
              </blockquote>
            ))}
          </div>
          {shown.length > 2 && <p class="pv-ph">e altre {shown.length - 2} recensioni, una alla volta</p>}
          {b.sourceLabel && <span class="pv-link">{b.sourceLabel} →</span>}
          <Btns b={b} />
        </>
      );
    }
    case 'faq': {
      const all = listOf(model, 'faq.yaml');
      const qs = b.ids ? b.ids.map((id: string) => all.find((q) => q.id === id)).filter(Boolean) : all.filter((q) => !b.tag || (q.tags || []).includes(b.tag));
      return (
        <>
          <Head b={b} />
          {media}
          <div class="pv-faq">
            {qs.slice(0, 5).map((q: Data, i: number) => (
              <div class="pv-faq__q" key={i}>
                {q.question}
                <span>+</span>
              </div>
            ))}
          </div>
          {qs.length > 5 && <p class="pv-ph">e altre {qs.length - 5} domande</p>}
          <Btns b={b} />
        </>
      );
    }
    case 'curiosity': {
      const s = b.section ?? page.section;
      const c = listOf(model, 'curiosities.yaml').find((x) => (x.sections || []).includes(s));
      return (
        <>
          <div class="pv-curio">
            <p class="pv-kicker">Lo sapevi?</p>
            <p>{c?.text ?? 'Nessuna curiosità per questa sezione.'}</p>
          </div>
          {media}
          <Btns b={b} />
        </>
      );
    }
    case 'article-list': {
      const arts = [...model.byId.values()]
        .filter((a) => a.kind === 'article' && !a.data.draft && (!b.section || a.data.section === b.section))
        .sort((x, y) => String(y.data.date).localeCompare(String(x.data.date)))
        .slice(0, b.count ?? 3);
      return (
        <>
          <Head b={b} />
          {media}
          <ul class="pv-arts">
            {arts.map((a) => (
              <li key={a.id}>
                {img(a.data.cover, a.data.coverFocus)}
                <strong>{a.data.title}</strong>
                <span>{a.data.summary}</span>
              </li>
            ))}
            {!arts.length && <li class="pv-ph">Nessun articolo in questa sezione.</li>}
          </ul>
          <Btns b={b} />
        </>
      );
    }
    case 'map':
      return (
        <>
          <Head b={b} />
          <figure class="pv-map">
            <Media b={b} model={model} empty />
            {b.label && <span class="pv-map__label">{b.label}</span>}
          </figure>
          <Btns b={b} />
        </>
      );
    case 'cta-contact': {
      const s = model.settings?.data ?? {};
      return (
        <>
          <Head b={b} />
          <Md s={b.body} />
          {media}
          <ul class="pv-contacts">
            {s.phone && <li>{s.phone}</li>}
            {s.email && <li>{s.email}</li>}
            {s.address && <li>{[s.address.street, s.address.locality, s.address.province && `(${s.address.province})`].filter(Boolean).join(' ')}</li>}
          </ul>
          {b.form !== false && (
            <div class="pv-form">
              <span />
              <span />
              <span class="big" />
              <em class="pv-btn">Invia</em>
            </div>
          )}
          <Btns b={b} />
        </>
      );
    }
    default:
      return (
        <>
          <Head b={b} />
          <p class="pv-ph">Sezione «{b.type}»</p>
        </>
      );
  }
}

function lookClass(L: Data | undefined) {
  if (!L) return '';
  return ['bg', 'space', 'width', 'align', 'scroll', 'fixed', 'device']
    .filter((k) => L[k])
    .map((k) => ` pv-${{ bg: 'bg', space: 'sp', width: 'w', align: 'al', scroll: 'fx', fixed: 'fix', device: 'dev' }[k]}--${L[k]}`)
    .join('');
}

/** One section as drawn by the panel, with its divider. */
function Sec({ b, i, model, page, sel, onSelect, tag }: { b: Data; i: number; model: Model; page: Data; sel?: number; onSelect?: (i: number) => void; tag: ComponentChildren }) {
  const L = b.look;
  return (
    <>
      <section
        class={`pv-sec pv-sec--${b.type}${lookClass(L)}${i === sel ? ' is-sel' : ''}${b.hidden ? ' is-off' : ''}`}
        data-pv={i}
        style={L?.ratio ? { '--ratio': RATIO[L.ratio] } : undefined}
        onClick={() => onSelect?.(i)}
      >
        {tag}
        {render(b, model, page)}
      </section>
      {L?.divider === 'montagne' ? <div class="pv-div" dangerouslySetInnerHTML={{ __html: RIDGE }} /> : L?.divider === 'linea' ? <hr class="pv-hr" /> : null}
    </>
  );
}

export function Page({ data, model, sel = -1, onSelect }: { data: Data; model: Model; sel?: number; onSelect?: (i: number) => void }) {
  const blocks: Data[] = data.blocks || [];
  return (
    <div class="pv">
      <header class={`pv-top${data.headerOverlay ? ' pv-top--over' : ''}`}>
        <span class="pv-logo">Equitazione Alpina</span>
        <span class="pv-nav">
          <i>Equitazione</i>
          <i>Pastore</i>
          <i>Capra Orobica</i>
          <i>Contatti</i>
        </span>
        <span class="pv-burger">
          <Icon n="menu" />
        </span>
      </header>
      {blocks.map((b, i) => {
        const L = b.look;
        const tag = (
          <span class="pv-tag">
            {i + 1} · {TYPES[b.type]?.name ?? b.type}
            {b.hidden ? ' · nascosta' : ''}
            {L?.device === 'computer' ? ' · solo computer' : L?.device === 'telefono' ? ' · solo telefono' : ''}
          </span>
        );
        return <Sec key={i} b={b} i={i} model={model} page={data} sel={sel} onSelect={onSelect} tag={tag} />;
      })}
      <footer class="pv-foot">Equitazione Alpina · Albosaggia (SO)</footer>
    </div>
  );
}

/** A section the published page cannot show yet, drawn inside the real page (in its own shadow root, so the styles don't mix). */
function drawInto(b: Data, i: number, model: Model, page: Data): Node {
  const host = document.createElement('div');
  host.className = 'pv-host';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${PV_CSS}</style>`;
  const box = document.createElement('div');
  root.append(box);
  const tag = <span class="pv-approx">Disegno indicativo: la vedrai com’è davvero dopo Pubblica</span>;
  paint(
    <div class="pv pv--one">
      <Sec b={b} i={i} model={model} page={page} tag={tag} />
    </div>,
    box,
  );
  return host;
}

type Device = 'phone' | 'desktop';
const PHONE = 390;
const DESK = 1280;

/** The frame: phone or computer, full screen, and the page inside. */
export function Preview({ data, pub, model, sel, focus, onSelect }: { data: Data; pub: Data; model: Model; sel: number; focus: number; onSelect: (i: number) => void }) {
  const [mode, setMode] = useState<Device>(() => (localStorage.getItem('pannello.preview.device') === 'desktop' ? 'desktop' : 'phone'));
  const [big, setBig] = useState(false);
  const [box, setBox] = useState({ w: 400, h: 600 });
  const stage = useRef<HTMLDivElement>(null);
  const dev = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const live = useRef<Live | null>(null);
  // 'real': the published page; 'drawn': the panel's drawing (page not published, or not reachable)
  const [kind, setKind] = useState<'loading' | 'real' | 'drawn'>(pub.draft ? 'drawn' : 'loading');
  const pick$ = useRef(onSelect);
  pick$.current = onSelect;
  const want = useRef(false); // scroll to the selected section after the next update
  const slug = pub.slug ?? '';
  const src = `/${slug ? `${slug}/` : ''}`;

  useLayoutEffect(() => {
    const st = stage.current!;
    const fit = () => setBox({ w: st.clientWidth, h: st.clientHeight });
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(st);
    return () => ro.disconnect();
  }, [big]);

  // the drawing: how much the computer width is shrunk, and scrolling the stage
  const zoom = mode === 'desktop' ? Math.min(1, (box.w - 32) / DESK) : 1;
  const scrollDrawn = (i: number, smooth: boolean) => {
    const el = dev.current?.querySelector(`[data-pv="${i}"]`) as HTMLElement | null;
    if (!el || !stage.current) return;
    const top = dev.current!.offsetTop + el.offsetTop * zoom - 16;
    stage.current.scrollTo({ top, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  };

  const onLoad = () => {
    let l: Live | null = null;
    try {
      l = setup(frame.current!, (i) => pick$.current(i));
    } catch {
      l = null; // another site (local tests): the drawing it is
    }
    live.current = l;
    want.current = sel >= 0;
    setKind(l ? 'real' : 'drawn');
  };

  // apply the edits to the page, a moment after the last key
  useEffect(() => {
    if (kind !== 'real' || !live.current) return;
    const t = setTimeout(() => {
      const l = live.current!;
      show(l, data.blocks || [], pub.blocks || [], sel, (b, i) => drawInto(b, i, model, data));
      if (want.current && sel >= 0) reveal(l, sel, !matchMedia('(prefers-reduced-motion: reduce)').matches);
      want.current = false;
    }, 120);
    return () => clearTimeout(t);
  }, [data, sel, kind]);

  useEffect(() => {
    if (sel < 0) return;
    if (kind === 'real') want.current = true;
    else requestAnimationFrame(() => scrollDrawn(sel, true));
  }, [focus]);
  useEffect(() => {
    if (sel < 0) return;
    if (kind === 'real' && live.current) requestAnimationFrame(() => reveal(live.current!, sel, false));
    else if (kind === 'drawn') requestAnimationFrame(() => scrollDrawn(sel, false));
  }, [mode, big, zoom]);
  useEffect(() => {
    if (!big) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setBig(false);
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [big]);

  const pick = (d: Device) => {
    localStorage.setItem('pannello.preview.device', d);
    setMode(d);
  };

  // the real page: the frame is as wide as a phone or a computer, scaled to fit
  const inner = mode === 'phone' ? PHONE : DESK;
  const border = mode === 'phone' ? 16 : 0;
  const scale = Math.min(1, (box.w - 32 - border) / inner);
  const height = Math.max(200, box.h - 32 - border);

  return (
    <div class={`pvframe pvframe--${mode}${big ? ' pvframe--big' : ''}`}>
      <div class="pvframe__bar">
        <strong>Anteprima</strong>
        <span class="pvframe__grow">
          {kind === 'drawn'
            ? pub.draft
              ? 'disegno: la pagina non è ancora sul sito'
              : 'disegno: la pagina pubblicata non si è caricata'
            : kind === 'loading'
              ? 'carico la pagina del sito…'
              : 'la pagina del sito, aggiornata mentre scrivi'}
        </span>
        <span class="pe-seg" role="group" aria-label="Schermo">
          <button type="button" aria-pressed={mode === 'phone'} title="Telefono" onClick={() => pick('phone')}>
            <Icon n="phone" />
          </button>
          <button type="button" aria-pressed={mode === 'desktop'} title="Computer" onClick={() => pick('desktop')}>
            <Icon n="desktop" />
          </button>
        </span>
        <button type="button" class="pe-iconbtn" title={big ? 'Chiudi (Esc)' : 'A schermo intero'} aria-label={big ? 'Chiudi lo schermo intero' : 'A schermo intero'} onClick={() => setBig(!big)}>
          <Icon n={big ? 'x' : 'expand'} />
        </button>
      </div>
      <div class={`pvframe__stage${kind === 'drawn' ? '' : ' pvframe__stage--real'}`} ref={stage}>
        {kind === 'drawn' ? (
          <div class="pvframe__device" ref={dev} style={mode === 'desktop' ? { width: `${DESK}px`, zoom } : undefined}>
            <Page data={data} model={model} sel={sel} onSelect={onSelect} />
          </div>
        ) : (
          <div class={`pvframe__device pvframe__device--real${kind === 'loading' ? ' is-loading' : ''}`} style={{ width: `${inner * scale + border}px`, height: `${height + border}px` }}>
            <iframe
              key={src}
              ref={frame}
              src={src}
              title="Anteprima della pagina"
              tabIndex={-1}
              onLoad={onLoad}
              style={{ width: `${inner}px`, height: `${height / scale}px`, transform: `scale(${scale})` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
