# Animations found in the theme export

Every animation in `reference/shopify-theme/` that the `ea-*` sections or the
Horizon header use, and how it maps to the three kinds allowed by the spec:
**scroll reveal**, **page transition**, **hero entrance**.

Shopify-only motion (cart drawer, quick add, fly-to-cart, predictive search,
product media, slideshow, marquee) is not listed: those features do not exist
on the new site.

| # | Where | What it does | Maps to | Status |
|---|-------|--------------|---------|--------|
| 1 | `assets/ea-racconto.css` `.ea-rivela` + script in `sections/ea-atmosfera.liquid` | Section content fades in and rises 26 px, 0.9 s, `cubic-bezier(.2,.7,.3,1)`, once per page view | Scroll reveal | Built. Rise set to 16 px and children staggered by 60 ms, as the spec asks; duration and easing kept (motion tokens). |
| 2 | `layout/theme.liquid` `@view-transition` (`page_transition_enabled: true`) | Cross-fade between pages (native cross-document view transitions) | Page transition | Built the same way (native `@view-transition`, no JavaScript). Header and altimeter have their own transition names, so they stay still while the page cross-fades. |
| 3 | — | The theme has no entrance animation on the opening | Hero entrance | New, as the spec asks: kicker, title, intro in sequence, 700 ms in total. The title only moves (no fade) so it never delays LCP. |
| 4 | `ea-racconto.css` `.ea-altimetro .marker` `transition: top .18s` | Altimeter marker glides | Altimeter (its own spec section) | Built with `transform` instead of `top` and eased in JavaScript; no easing with reduced motion. |
| 5 | `ea-racconto.css` `.ea-btn:hover`, `.ea-card:hover`, `.ea-servizio:hover` | Buttons and cards lift 2–4 px and gain a shadow on hover | none (hover feedback) | Built: short hover transitions on transform and shadow, disabled with reduced motion. Not one of the three page animations; flagged here for review. |
| 6 | `snippets/header-drawer.liquid` `menu-drawer-nav-open` | Mobile menu drawer slides in | none | **Not built.** The drawer opens at once (native `<details>`, works without JavaScript). Can be added as a transform-only slide if wanted. |
| 7 | `ea-racconto.css` `@keyframes ea-deriva` | The three mountain ridges drift sideways forever (52–120 s loops, animates `background-position`) | Ambient (added at the owner's request, 2026-09-30) | **Built.** Ridges fixed to the bottom of the screen, animated with `transform` only, at the theme's speeds; stops with reduced motion. At the owner's request the profiles are ranges of pointed peaks at random positions (seeded) instead of soft waves, on tiles twice as wide so they repeat less. The nearest ridge sits in front of the page, so content rises from behind it. |
| 8 | `ea-racconto.css` `@keyframes ea-galleggia` | Watercolour motifs float and rotate slightly forever (55–90 s) | Ambient (added at the owner's request, 2026-09-30) | **Built.** Same offsets, rotation, speeds and staggered delays; transform only; stops with reduced motion. |
| 9 | `ea-racconto.css` `@keyframes ea-pulsa` | The line before "Si sale da 500 a 1950 m" pulses forever | Ambient (added at the owner's request, 2026-09-30) | **Built.** Same 3.2 s scaleX pulse; stops with reduced motion. |

Rows 7–9 add a fourth kind of motion ("ambient") to the three in the spec,
at the owner's request.

## Micro-interactions (owner's request, 2026-12-12)

A fifth kind: short feedback on what the visitor does, in `src/styles/motion.css`
("micro-interactions") with the tokens `easing-out`, `duration-press` (140 ms),
`duration-ui` (220 ms) and `duration-exit` (150 ms) in `theme.yaml`. One detail
each; closing is always faster than opening; transform and opacity, a little
blur at most. With reduced motion nothing travels: fades and colour only.

| Where | What it does |
|-------|--------------|
| Buttons, call button, phone menu button | Shrink to 0.97 while pressed (140 ms). Hover lifts only with a mouse and without reduced motion. |
| Desktop sub-menus | Grow from their item in 220 ms, leave in 150 ms. |
| Phone menu (row 6 above) | Opens from the menu button in 220 ms; where the browser can animate a closing `<details>` (`::details-content`) it fades out in 150 ms, elsewhere it closes at once. |
| Answers (FAQ) and the phone menu's sections | The height grows to the content (`interpolate-size`, where supported; elsewhere they open at once), the answer fades in. |
| Gallery viewer | The photo arrives from 0.96; the viewer fades out in 150 ms on close, Escape included. |
| Contact form | The button's label changes through a 4 px blur; an invalid field shakes (each shake smaller); the answer slides in; a sent message gets a check that draws itself; an error is announced (`role="alert"`). |
| Cookie banner | Arrives in 400 ms, leaves in 150 ms. |
| Opening figures (500 m, 1950 m) | Characters come into focus one after another, as part of the opening's entrance; the whole value is read by screen readers. |
| Photos | Lazy photos still loading come into focus when they arrive (`src/scripts/images.ts`); cached ones appear as they are. |
