/**
 * Homepage hero map — loaded after first paint so MapLibre + tiles are not render-blocking.
 * Requires: assets/config.js, assets/utils.js (defer, listed before this script in index.html).
 */
(function () {
  document.addEventListener(
    'touchstart',
    (e) => {
      if (e.target.closest('#index-hero-map') || e.target.closest('#tooltip')) return;
      document.getElementById('tooltip')?.classList.remove('show');
    },
    { passive: true },
  );

  const containerId = 'index-hero-map';

  function injectStylesheet(href) {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    document.head.appendChild(l);
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.body.appendChild(s);
    });
  }

  function bootMap() {
    const container = document.getElementById(containerId);
    if (!container || container.dataset.mapInit === '1') return;
    container.dataset.mapInit = '1';
    container.classList.add('index-hero-map--loading');

    injectStylesheet('https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.css');

    const LIVE = {
      458: { name: 'Malaysia', url: '/terminal?country=458&my_region=peninsular' },
      702: { name: 'Singapore', url: '/terminal?country=702' },
      96: { name: 'Brunei', url: '/terminal?country=96' },
      360: { name: 'Indonesia', url: '/terminal?country=360' },
      764: { name: 'Thailand', url: '/terminal?country=764' },
      608: { name: 'Philippines', url: '/terminal?country=608' },
      116: { name: 'Cambodia', url: '/terminal?country=116' },
      418: { name: 'Laos', url: '/terminal?country=418' },
      104: { name: 'Myanmar', url: '/terminal?country=104' },
      704: { name: 'Vietnam', url: '/terminal?country=704&vn_area=area_1' },
      356: { name: 'India', url: '/dashboard?country=356' },
      496: { name: 'Mongolia', url: '/dashboard?country=496' },
      586: { name: 'Pakistan', url: '/dashboard?country=586' },
      50: { name: 'Bangladesh', url: '/dashboard?country=50' },
      144: { name: 'Sri Lanka', url: '/dashboard?country=144' },
      524: { name: 'Nepal', url: '/dashboard?country=524' },
      64: { name: 'Bhutan', url: '/dashboard?country=64' },
      462: { name: 'Maldives', url: '/dashboard?country=462' },
      4: { name: 'Afghanistan', url: '/dashboard?country=4' },
      398: { name: 'Kazakhstan', url: '/dashboard?country=398' },
      860: { name: 'Uzbekistan', url: '/dashboard?country=860' },
      417: { name: 'Kyrgyzstan', url: '/dashboard?country=417' },
      762: { name: 'Tajikistan', url: '/dashboard?country=762' },
      795: { name: 'Turkmenistan', url: '/dashboard?country=795' },
      784: { name: 'United Arab Emirates', url: '/dashboard?country=784' },
      682: { name: 'Saudi Arabia', url: '/dashboard?country=682' },
      634: { name: 'Qatar', url: '/dashboard?country=634' },
      414: { name: 'Kuwait', url: '/dashboard?country=414' },
      48: { name: 'Bahrain', url: '/dashboard?country=48' },
      512: { name: 'Oman', url: '/dashboard?country=512' },
      626: { name: 'Timor-Leste', url: '/dashboard?country=626' },
      376: { name: 'Israel', url: '/dashboard?country=376' },
      400: { name: 'Jordan', url: '/dashboard?country=400' },
      422: { name: 'Lebanon', url: '/dashboard?country=422' },
      368: { name: 'Iraq', url: '/dashboard?country=368' },
      364: { name: 'Iran', url: '/dashboard?country=364' },
      887: { name: 'Yemen', url: '/dashboard?country=887' },
      840: { name: 'United States', url: '/dashboard?country=840' },
      124: { name: 'Canada', url: '/dashboard?country=124' },
      484: { name: 'Mexico', url: '/dashboard?country=484' },
      320: { name: 'Guatemala', url: '/dashboard?country=320' },
      188: { name: 'Costa Rica', url: '/dashboard?country=188' },
      591: { name: 'Panama', url: '/dashboard?country=591' },
      801: { name: 'Australia', url: '/dashboard?country=36' },
      826: { name: 'United Kingdom', url: '/dashboard?country=826' },
      372: { name: 'Ireland', url: '/dashboard?country=372' },
      250: { name: 'France', url: '/dashboard?country=250' },
      276: { name: 'Germany', url: '/dashboard?country=276' },
      528: { name: 'Netherlands', url: '/dashboard?country=528' },
      56: { name: 'Belgium', url: '/dashboard?country=56' },
      756: { name: 'Switzerland', url: '/dashboard?country=756' },
      40: { name: 'Austria', url: '/dashboard?country=40' },
      380: { name: 'Italy', url: '/dashboard?country=380' },
      724: { name: 'Spain', url: '/dashboard?country=724' },
      620: { name: 'Portugal', url: '/dashboard?country=620' },
      554: { name: 'New Zealand', url: '/dashboard?country=554' },
      242: { name: 'Fiji', url: '/dashboard?country=242' },
      882: { name: 'Samoa', url: '/dashboard?country=882' },
      776: { name: 'Tonga', url: '/dashboard?country=776' },
      208: { name: 'Denmark', url: '/dashboard?country=208' },
      578: { name: 'Norway', url: '/dashboard?country=578' },
      752: { name: 'Sweden', url: '/dashboard?country=752' },
      246: { name: 'Finland', url: '/dashboard?country=246' },
      616: { name: 'Poland', url: '/dashboard?country=616' },
      203: { name: 'Czechia', url: '/dashboard?country=203' },
      348: { name: 'Hungary', url: '/dashboard?country=348' },
    };

    const NAMES = {
      36: 'Australia', 4: 'Afghanistan', 48: 'Bahrain', 50: 'Bangladesh', 64: 'Bhutan', 96: 'Brunei', 104: 'Myanmar',
      116: 'Cambodia', 144: 'Sri Lanka', 156: 'China', 158: 'Taiwan',
      364: 'Iran', 368: 'Iraq', 376: 'Israel', 398: 'Kazakhstan', 400: 'Jordan', 417: 'Kyrgyzstan', 422: 'Lebanon',
      462: 'Maldives', 512: 'Oman', 626: 'Timor-Leste', 634: 'Qatar', 682: 'Saudi Arabia', 762: 'Tajikistan',
      784: 'United Arab Emirates', 795: 'Turkmenistan', 860: 'Uzbekistan', 887: 'Yemen',
      414: 'Kuwait', 840: 'United States', 124: 'Canada', 484: 'Mexico',
      320: 'Guatemala', 188: 'Costa Rica', 591: 'Panama',
      801: 'Australia', 826: 'United Kingdom', 372: 'Ireland', 250: 'France', 276: 'Germany',
      528: 'Netherlands', 56: 'Belgium', 756: 'Switzerland', 40: 'Austria', 380: 'Italy',
      724: 'Spain', 620: 'Portugal',
      208: 'Denmark', 578: 'Norway', 752: 'Sweden', 246: 'Finland', 616: 'Poland', 203: 'Czechia', 348: 'Hungary',
      554: 'New Zealand', 242: 'Fiji', 882: 'Samoa', 776: 'Tonga',
      356: 'India', 360: 'Indonesia', 392: 'Japan', 410: 'South Korea',
      418: 'Laos', 458: 'Malaysia', 496: 'Mongolia', 524: 'Nepal', 586: 'Pakistan', 598: 'Papua New Guinea', 608: 'Philippines',
      702: 'Singapore', 704: 'Vietnam', 764: 'Thailand',
    };

    const SEA_IDS = Array.from(typeof SEA !== 'undefined' ? SEA : []);
    const mobile = window.matchMedia('(max-width: 640px)').matches;

    const tooltip = document.getElementById('tooltip');
    const ttCountry = document.getElementById('tt-country');
    const ttStatus = document.getElementById('tt-status');

    function showTip(clientX, clientY, id) {
      if (!tooltip || !ttCountry || !ttStatus) return;
      const name = NAMES[id];
      if (!name) return;
      const live = !!LIVE[id];
      ttCountry.textContent = name;
      ttStatus.textContent = live ? '● Live data' : '○ Coming soon';
      ttStatus.className = 'tt-status ' + (live ? 'live' : 'soon');
      tooltip.classList.add('show');
      moveTip(clientX, clientY);
    }

    function moveTip(cx, cy) {
      if (!tooltip) return;
      let x = cx + 14;
      let y = cy - 46;
      if (x + 170 > window.innerWidth) x = cx - 170;
      if (y < 8) y = cy + 14;
      tooltip.style.left = x + 'px';
      tooltip.style.top = y + 'px';
    }

    function hideTip() {
      tooltip?.classList.remove('show');
    }

    const styleUrl =
      typeof getOpenFreeMapStyleUrl === 'function'
        ? getOpenFreeMapStyleUrl()
        : typeof OPENFREEMAP_STYLE_URL === 'string'
          ? OPENFREEMAP_STYLE_URL
          : 'https://tiles.openfreemap.org/styles/positron';

    loadScript('https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.min.js')
      .then(() => loadScript('https://cdn.jsdelivr.net/npm/topojson-client@3/dist/topojson-client.min.js'))
      .then(() => {
        if (!window.maplibregl || !window.topojson) {
          throw new Error('MapLibre or TopoJSON global missing');
        }
        return Promise.all([
          fetch('./assets/countries-110m.json').then((r) => r.json()),
          fetch('./assets/singapore-geo.json').then((r) => r.json()).catch(() => null),
        ]);
      })
      .then(([world, sgFeat]) => {
        const countries = window.topojson.feature(world, world.objects.countries);
        const features = countries.features.map((f) => ({
          type: 'Feature',
          id: +f.id,
          properties: { ...(f.properties || {}), nid: +f.id },
          geometry: f.geometry,
        }));
        if (sgFeat && sgFeat.type === 'Feature' && sgFeat.geometry) {
          features.push({
            type: 'Feature',
            id: 702,
            properties: { ...(sgFeat.properties || {}), nid: 702 },
            geometry: sgFeat.geometry,
          });
        }

        const z0 = mobile ? 3.35 : 3.65;

        const map = new maplibregl.Map({
          container: containerId,
          style: styleUrl,
          center: [115, mobile ? 6 : 9],
          zoom: z0,
          minZoom: z0,
          maxZoom: z0,
          maxPitch: 0,
          dragPan: false,
          scrollZoom: false,
          boxZoom: false,
          doubleClickZoom: false,
          dragRotate: false,
          pitchWithRotate: false,
          keyboard: false,
          touchZoomRotate: false,
          touchPitch: false,
          cooperativeGestures: false,
          attributionControl: false,
        });

        /** Hero map stays fixed: post-load locks (style init can re-enable handlers). */
        function lockHeroMapNavigation() {
          try {
            map.dragPan.disable();
            map.scrollZoom.disable();
            map.boxZoom.disable();
            map.doubleClickZoom.disable();
            map.dragRotate.disable();
            map.keyboard.disable();
            if (map.touchZoomRotate) map.touchZoomRotate.disable();
            if (map.touchPitch) map.touchPitch.disable();
            if (map.cooperativeGestures) map.cooperativeGestures.disable();
          } catch (_) {}
        }

        lockHeroMapNavigation();

        function featNid(feat) {
          if (!feat) return null;
          const p = feat.properties || {};
          let v = p.nid;
          if (v == null && feat.id != null) v = feat.id;
          if (v == null) return null;
          const n = +v;
          return Number.isFinite(n) ? n : null;
        }

        function pickCountryId(e) {
          if (!map.getLayer('countries-hit')) return null;
          const feats = map.queryRenderedFeatures(e.point, { layers: ['countries-hit'] });
          if (!feats.length) return null;
          // Topmost feature may be a non-live neighbour (e.g. China over Vietnam); prefer first live country in the stack.
          for (let i = 0; i < feats.length; i++) {
            const nid = featNid(feats[i]);
            if (nid == null || NAMES[nid] == null) continue;
            if (LIVE[nid]) return nid;
          }
          const top = featNid(feats[0]);
          return NAMES[top] != null ? top : null;
        }

        map.on('load', () => {
          lockHeroMapNavigation();
          container.classList.remove('index-hero-map--loading');
          suppressOpenFreeMapTextLabels(map, { hideCountryRegionLabels: true });
          includeOpenFreeMapMaritimeBoundaries(map);
          applyOpenFreeMapOrangeLand(map);
          map.addSource('countries', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features },
          });

          map.addLayer({
            id: 'countries-hit',
            type: 'fill',
            source: 'countries',
            layout: {
              'fill-sort-key': [
                'match',
                ['to-number', ['get', 'nid']],
                704, 1000,
                702, 900,
                458, 800,
                360, 700,
                104, 650,
                418, 600,
                116, 550,
                96, 500,
                764, 500,
                608, 500,
                0,
              ],
            },
            paint: { 'fill-opacity': 0 },
          });
        });

        map.once('idle', () => {
          lockHeroMapNavigation();
        });

        map.on('mousemove', (e) => {
          const nid = pickCountryId(e);
          const canvas = map.getCanvas();
          if (nid == null) {
            hideTip();
            canvas.style.cursor = '';
            return;
          }
          canvas.style.cursor = '';
          showTip(e.originalEvent.clientX, e.originalEvent.clientY, nid);
        });

        map.on('mouseout', () => {
          hideTip();
          map.getCanvas().style.cursor = '';
        });

        const sgHit = document.createElement('button');
        sgHit.type = 'button';
        sgHit.className = 'index-map-sg-hit';
        sgHit.setAttribute('aria-label', 'Singapore — fuel price data');
        new maplibregl.Marker({ element: sgHit, anchor: 'center' })
          .setLngLat([103.82, 1.35])
          .addTo(map);

        sgHit.addEventListener('mousemove', (ev) => showTip(ev.clientX, ev.clientY, 702));
        sgHit.addEventListener('mouseleave', hideTip);

        const vnHit = document.createElement('button');
        vnHit.type = 'button';
        vnHit.className = 'index-map-vn-hit';
        vnHit.setAttribute('aria-label', 'Vietnam — fuel price data');
        new maplibregl.Marker({ element: vnHit, anchor: 'center' })
          .setLngLat([108.25, 14.4])
          .addTo(map);

        vnHit.addEventListener('mousemove', (ev) => showTip(ev.clientX, ev.clientY, 704));
        vnHit.addEventListener('mouseleave', hideTip);

        const wrap = document.getElementById('map-wrap');
        if (wrap && typeof ResizeObserver !== 'undefined') {
          const ro = new ResizeObserver(() => {
            try {
              map.resize();
            } catch (_) {}
          });
          ro.observe(wrap);
        }
        window.addEventListener('resize', () => {
          try {
            map.resize();
          } catch (_) {}
        });
      })
      .catch((err) => {
        console.error('Index map failed to load', err);
        container.classList.remove('index-hero-map--loading');
      });
  }

  function scheduleBoot() {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if ('requestIdleCallback' in window) {
          requestIdleCallback(() => bootMap(), { timeout: 1400 });
        } else {
          setTimeout(bootMap, 120);
        }
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleBoot);
  } else {
    scheduleBoot();
  }
})();
