# Static freeze (GitHub Pages)

petrolprice.xyz moved off Vercel on 24 Dec 2026 and is now a frozen static site on the
`gh-pages` branch. These scripts built it from the live production site:

    python3 freeze.py <repo> <out>         # copy site files, pull live HTML + /api/ JSON
    python3 finish.py <out> frozen-api.js  # sheet CSVs, fetch shim, URL rewrites, redirects
    python3 links.py <out>                 # report broken internal links

They need the old Vercel deployment to still be live, so they can't rebuild a newer snapshot now.
