# PetrolPrice.xyz

A live fuel price tracker for 196 markets worldwide — real-time data sourced from official open government portals.

[![MIT License](https://img.shields.io/badge/license-MIT-00d4ff?style=flat-square&labelColor=0a0a0a)](LICENSE)
[![Open Source](https://img.shields.io/badge/open%20source-%E2%9D%A4-00ff64?style=flat-square&labelColor=0a0a0a)](https://github.com/aaronagai/PetrolPrice.xyz)

**Live site →** https://petrolprice.xyz

---

## Features

- **196 markets** — live data from open government sources, with price history reaching back a decade in most markets
- **Week-on-week price change** — colour-coded ▲/▼ indicator with diff
- **3-month price history chart** per fuel type (Chart.js)
- **Interactive SEA map** — click countries to view live prices (D3 + TopoJSON)
- **PWA-ready** — installable on mobile (manifest + icons)
- **Auto dark/light mode** — follows system preference
- **Auto-refresh** with animated live indicator
- **Zero frameworks** — plain HTML, CSS, JavaScript

## Views

| Page | Description |
|------|-------------|
| `home.html` | Primary app — global price comparison table, search, charts, PWA (served at `/home`; `/` redirects here) |

## Running Locally

No build step required — it's a static site.

```bash
git clone https://github.com/aaronagai/PetrolPrice.xyz.git
cd PetrolPrice.xyz

# Serve locally (any static file server works)
npx serve .
# or
python3 -m http.server 8080
# then open http://localhost:8080
```

## Deployment

The public site is deployed on **Vercel** (API routes under `api/` are serverless functions). A plain static host (e.g. **GitHub Pages**) will not run those proxies — use Vercel or a similar host for `/api/home-bundle`, sheet proxies, and cron refresh. Legacy clients may still call `/api/dashboard-bundle` (same handler as `api/dashboard-bundle.js` re-exporting `home-bundle.js`).

## Project Structure

```
PetrolPrice.xyz/
├── home.html               # Primary app — global comparison, dark/light mode
├── vercel.json             # `/home` → home.html; legacy `/dashboard`, `/app` → `/home`
├── logo.svg                # Site logo
├── manifest.webmanifest    # PWA manifest
├── assets/
│   ├── countries-110m.json # World map TopoJSON (D3)
│   ├── singapore-geo.json  # Singapore district boundaries
│   └── icons/
│       └── applogo.png     # App icon (PWA + touch icon)
├── LICENSE
└── README.md
```

## License

[MIT](LICENSE) — free to use, modify, and distribute.

---

> Real-time fuel prices, free & open source forever.
