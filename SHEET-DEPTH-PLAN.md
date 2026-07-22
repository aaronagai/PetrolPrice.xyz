# Plan — Scale + dim behind mobile sheets

## What changes (one line)
When a pull-up sheet opens on mobile, the page behind it **shrinks slightly and rounds its
corners** as well as dimming, so the sheet reads as physically closer rather than just lit.

## Why
Dimming alone flattens: the sheet and the page still sit on the same plane, and the page just
looks switched off. Scaling the background is what sells depth — it is the standard iOS sheet
presentation, and the reference shows the difference plainly. We already animate sheets in;
this is the missing half of the same moment.

## Where it lives
Mobile only, on the app (`app.petrolprice.xyz`). Affects every pull-up sheet:

| Sheet | Opens from |
|---|---|
| Market detail | tapping a table row |
| Settings / Garage / Fuel Log / Account | nav menu |
| Vehicle editor | My Garage |
| Country filter, Fuel picker, Region search | toolbar |

**Not** desktop: from 900px those surfaces render as full pages, not cards, so there is no
"behind" to push back. **Not** the nav menu — it is an anchored dropdown, not a modal.

### Sketch

```
      today                          proposed
┌───────────────────┐          ┌───────────────────┐
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │ dimmed   │  ░░░░░░░░░░░░░░░  │ dimmed + scaled 0.94,
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │ page,    │ ┌───────────────┐ │ corners rounded, black
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │ flat     │ │░░░░░░░░░░░░░░░│ │ showing at the edges
│ ┌───────────────┐ │          │ ├───────────────┤ │
│ │     sheet     │ │          │ │     sheet     │ │ sheet unchanged,
│ │               │ │          │ │               │ │ full size
└─┴───────────────┴─┘          └─┴───────────────┴─┘
```

Sheet geometry does not change. Only the page behind it moves.

---

## The blocker: the sheets are split across two DOM levels

Measured in `app.html`:

| Sheet | Where it lives |
|---|---|
| Market detail, Settings, Vehicle | **outside** `#app-home` (siblings) |
| Country, Fuel, Region search | **inside** `#app-home` |

`#app-home` is the obvious thing to scale — it is the whole page. But scaling it would also
scale the three sheets that live inside it, shrinking the very element meant to come forward.

There is a second, sharper edge: **`transform` creates a containing block.** Any
`position: fixed` descendant stops being positioned against the viewport and starts being
positioned against `#app-home`. The three inside sheets are fixed and full-screen, so they
would not merely shrink — their layout would be re-anchored. This is the failure that looks
fine in a screenshot of the closed state and breaks the moment you open one.

So this is not "add a transform". It is that, plus deciding what to do about three sheets.

### Options for the three inside sheets

- **(a) Move them out** to sit beside `#app-home`, like the other three already do. Cleanest
  end state and removes the inconsistency permanently. Risk: their JS and CSS may rely on the
  current ancestry (`.app-home` scopes several rules and CSS variables — see the time machine,
  which had to redeclare `--ppx-dsh-page-inset` for exactly this reason). Needs a pass over
  each one.
- **(b) Wrap the scalable content** in a new inner element that excludes the sheets, and scale
  that instead of `#app-home`. No sheet moves. Cost: a new wrapper in the middle of the
  dashboard's DOM, which several selectors and the scroll container reach through.
- **(c) Ship it for the three that are already siblings** (detail, settings, vehicle — the
  ones users hit most on mobile) and leave the toolbar sheets flat for now. Smallest and
  safest, but the effect is inconsistent between sheets, which is arguably worse than not
  having it.

**Recommendation: (a).** The split is already a latent inconsistency — this change just makes
it visible. Fixing the DOM once is better than building around it twice.

---

## What we already have

`homeSheetsSyncBodyScroll()` (`assets/app-home-core.js:1655`) already computes `anyOpen`
across every sheet, in one place, and runs on every open and close. That is the hook: it can
toggle a class on the page in the same breath as the scroll lock, so nothing new needs to
track sheet state.

The motion tokens and `prefers-reduced-motion` guards from the transitions.dev work are also
already in place, so this slots into an existing system rather than inventing one.

---

## Detail worth getting right

- **Numbers.** Scale ~0.94 with ~10–14px corner radius, easing to match the sheet's own
  entrance (`cubic-bezier(0.32, 0.72, 0, 1)`, ~250ms) so the two read as one movement.
- **What shows behind.** The scaled page reveals whatever is under it — that must be near-black
  in both themes, or the effect looks like a rendering bug rather than depth.
- **Transform origin.** Top-centre, so the page recedes towards the status bar the way iOS
  does, rather than shrinking to the middle.
- **Reduced motion.** Skip the scale entirely and keep today's dim — the guard pattern already
  exists in `assets/app.css`.
- **Text rendering.** Scaled text can blur mid-animation on some Android devices. Worth a look
  on a real handset, not just an emulator.
- **The peek state.** The market detail sheet has a `--peek` variant that deliberately does not
  block scrolling. It should probably not trigger the scale, since the page behind is still
  interactive.

---

## Phases

**Phase 1 — the mechanism, on the three sibling sheets**
Class toggle in `homeSheetsSyncBodyScroll`, CSS transform on the page, tokens, reduced-motion
guard, black underlay. Detail / Settings / Vehicle get the effect.

**Phase 2 — unify the DOM**
Move Country, Fuel and Region search out of `#app-home`, check each for ancestry assumptions,
and they inherit the effect with no further work.

## How hard

| Phase | Effort | Risk |
|---|---|---|
| 1 | ~half a day | Low — additive, one hook, easily reverted |
| 2 | ~half to one day | Medium — DOM moves; regression risk on three sheets |

Phase 1 alone is visible and shippable. Phase 2 is what stops it being inconsistent.

---

## Open questions

1. **Option (a), (b) or (c)** for the three inside sheets — recommendation above is (a).
2. **Does the nav menu get it too?** It is a dropdown rather than a modal, so my instinct is
   no, but it is the most-opened overlay in the app.
3. **How far to scale.** 0.94 is the iOS-ish default; 0.90 is more dramatic and more obviously
   "an effect". Worth trying both on a device before committing.
