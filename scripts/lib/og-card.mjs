/**
 * Per-market Open Graph share cards (1200×630 PNG).
 *
 * Every market page used to share one generic brand image. These cards show the
 * market's actual headline price, its 30-day move, and the as-of date — so a
 * shared link previews the number, not a logo. Rendered at build time (satori →
 * resvg) so there is no runtime image service and the PNG works on every platform
 * that og:image reaches (X, Facebook, Slack, WhatsApp, iMessage).
 *
 * The look follows DESIGN.md: monochrome canvas, one orange accent, typography
 * carries the hierarchy. Delta colour reads from the driver's side — a price that
 * fell is green — matching the app.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import {
  GRADE_LABELS,
  US_GALLON_LITERS,
  formatDateLong,
  formatLocal,
} from './market-data.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FONT_DIR = path.join(HERE, '..', '..', 'assets', 'fonts');

let _fonts = null;
function fonts() {
  if (!_fonts) {
    _fonts = [
      { name: 'DM Sans', weight: 400, style: 'normal', data: fs.readFileSync(path.join(FONT_DIR, 'DMSans-Regular.woff')) },
      { name: 'DM Sans', weight: 700, style: 'normal', data: fs.readFileSync(path.join(FONT_DIR, 'DMSans-Bold.woff')) },
    ];
  }
  return _fonts;
}

/** Satori element helper — a div is flex by default (satori requires it explicit). */
function el(style, children) {
  return { type: 'div', props: { style: { display: 'flex', ...style }, children } };
}
function txt(style, s) {
  return { type: 'div', props: { style: { display: 'flex', ...style }, children: String(s) } };
}

const isGal = (m) => m.unit === 'gal';
const dispVal = (m, v) => (v == null ? null : isGal(m) ? v * US_GALLON_LITERS : v);
const unitSuffix = (m) => (isGal(m) ? '/gal' : '/L');
const gradeName = (m, g) => (m.gradeNames && m.gradeNames[g]) || GRADE_LABELS[g] || g;

const ORANGE = '#ff6a00';
const CANVAS = '#0c0c0c';
const TEXT = '#ececec';
const MUTED = '#8b8b8b';
const UP = '#f87171'; /* price rose — bad for the driver */
const DOWN = '#4ade80'; /* price fell — good */

/** The satori element tree for a market's card. Pure — no I/O, easy to eyeball. */
export function ogCardTree(market) {
  const hg = market.headlineGrade;
  const petrol = market.latest.prices[hg];
  const priceStr =
    petrol != null
      ? `${market.currency} ${formatLocal(dispVal(market, petrol))}${unitSuffix(market)}`
      : 'Live prices';

  const ch = market.changes && market.changes[hg] && market.changes[hg].d30;
  let deltaNode = null;
  if (ch && Number.isFinite(ch.pct) && Math.abs(ch.pct) >= 0.05) {
    const down = ch.pct < 0;
    const color = down ? DOWN : UP;
    /* Inline SVG triangle — the ▼/▲ glyphs aren't in the DM Sans subset, and
       satori draws a border-triangle as a filled box. */
    const tri = {
      type: 'svg',
      props: {
        width: 30,
        height: 26,
        viewBox: '0 0 30 26',
        children: {
          type: 'path',
          props: { d: down ? 'M15 26 0 0h30z' : 'M15 0 30 26H0z', fill: color },
        },
      },
    };
    deltaNode = el(
      { alignItems: 'center', gap: '12px', color, fontSize: '34px', fontWeight: 700 },
      [tri, txt({}, `${Math.abs(ch.pct).toFixed(1)}% in 30 days`)]
    );
  }

  return el(
    {
      width: '1200px',
      height: '630px',
      flexDirection: 'column',
      justifyContent: 'space-between',
      backgroundColor: CANVAS,
      padding: '72px 80px',
      fontFamily: 'DM Sans',
    },
    [
      /* Wordmark */
      el({ alignItems: 'center', gap: '16px' }, [
        el({ width: '30px', height: '30px', borderRadius: '8px', backgroundColor: ORANGE }, []),
        txt({ color: TEXT, fontSize: '30px', fontWeight: 700, letterSpacing: '-0.01em' }, 'petrolprice.xyz'),
      ]),

      /* Headline */
      el({ flexDirection: 'column', gap: '18px' }, [
        txt({ color: MUTED, fontSize: '38px', fontWeight: 700, letterSpacing: '0.02em' }, market.name),
        txt(
          { color: TEXT, fontSize: '128px', fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1 },
          priceStr
        ),
        el({ alignItems: 'center', gap: '24px' }, [
          txt({ color: MUTED, fontSize: '34px', fontWeight: 400 }, gradeName(market, hg)),
          ...(deltaNode ? [deltaNode] : []),
        ]),
      ]),

      /* Footer */
      el({ justifyContent: 'space-between', alignItems: 'flex-end' }, [
        txt({ color: MUTED, fontSize: '28px', fontWeight: 400 }, `As of ${formatDateLong(market.latest.date)}`),
        txt({ color: ORANGE, fontSize: '28px', fontWeight: 700 }, 'Live in 196 markets'),
      ]),
    ]
  );
}

/** Render a market's card to a PNG Buffer. */
export async function renderOgCardPng(market) {
  const svg = await satori(ogCardTree(market), { width: 1200, height: 630, fonts: fonts() });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
  return png;
}
