/**
 * Per-market share cards for the in-app share link (1200×630 PNG).
 *
 * Deliberately price-free. These are the images link scrapers unfurl, and
 * WhatsApp, Facebook and friends cache an og:image for days — a price baked in
 * here would still be on screen long after it moved. The live number travels in
 * the message text instead, which the sharer's device writes fresh every time.
 * That also sidesteps a problem the attached-PNG card had: the server has no way
 * to know the sharer's currency or L/gal preference, so any figure it rendered
 * could disagree with what they were looking at.
 *
 * Distinct from og-card.mjs, which is the *page* card for /fuel-prices/<market>
 * and does show the number — those are rebuilt on every deploy and cache-busted
 * by the price date, so staleness is bounded there in a way it isn't here.
 *
 * Light canvas with the mascot, matching the in-app card the share sheet used to
 * attach. Rendered at build time (satori → resvg): no runtime image service, and
 * the PNG works everywhere og:image reaches.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..');
const FONT_DIR = path.join(ROOT, 'assets', 'fonts');
const MASCOT = path.join(ROOT, 'assets', 'pphello.png');

const INK = '#202124';
const GREY = '#9aa0a6';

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

/* Read and encode once: this string is reused across all 196 renders, so the
   file is not re-read per market. */
let _mascot = null;
function mascotDataUri() {
  if (_mascot === null) {
    _mascot = `data:image/png;base64,${fs.readFileSync(MASCOT).toString('base64')}`;
  }
  return _mascot;
}

function el(style, children) {
  return { type: 'div', props: { style: { display: 'flex', ...style }, children } };
}
function txt(style, s) {
  return { type: 'div', props: { style: { display: 'flex', ...style }, children: String(s) } };
}

/** Satori tree for a market's share card. Pure apart from reading the mascot. */
export function shareCardTree(marketName) {
  const name = String(marketName || '').trim();
  /* Long names get a smaller headline rather than a wrapped one that would
     collide with the mascot — "Democratic Republic of the Congo" is 31 chars. */
  const size = name.length > 26 ? 58 : name.length > 18 ? 70 : 82;

  return el(
    {
      width: '1200px',
      height: '630px',
      backgroundColor: '#ffffff',
      alignItems: 'center',
      fontFamily: 'DM Sans',
    },
    [
      el(
        { flexDirection: 'column', width: '640px', paddingLeft: '88px', gap: '20px' },
        [
          txt({ color: GREY, fontSize: `${size}px`, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.1 }, 'Track fuel prices in'),
          txt({ color: INK, fontSize: `${size}px`, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.1 }, name),
          txt({ color: GREY, fontSize: '30px', fontWeight: 400, paddingTop: '14px' }, 'PetrolPrice.xyz'),
        ]
      ),
      { type: 'img', props: { src: mascotDataUri(), width: 470, height: 470 } },
    ]
  );
}

/** Render a market's share card to a PNG Buffer. */
export async function renderShareCardPng(marketName) {
  const svg = await satori(shareCardTree(marketName), { width: 1200, height: 630, fonts: fonts() });
  return new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
}
