import { fetchDashboardBundlePayload } from './_lib/bundle-fetch.js';

export const config = {
  runtime: 'edge',
};

/** Must mirror the tab list in home-bundle.js. */
const SHEETS = [
  'Singapore', 'China', 'Taiwan', 'Japan', 'South Korea', 'Hong Kong',
  'Brunei', 'Thailand', 'Philippines', 'Cambodia', 'Laos', 'Myanmar',
  'Vietnam', 'Indonesia', 'India', 'Mongolia', 'Pakistan', 'Bangladesh',
  'Sri Lanka', 'Nepal', 'Bhutan', 'Maldives', 'Afghanistan', 'Kazakhstan',
  'Uzbekistan', 'Kyrgyzstan', 'Tajikistan', 'Turkmenistan',
  'UAE', 'Saudi Arabia', 'Qatar', 'Kuwait', 'Bahrain', 'Oman',
  'Timor-Leste', 'Israel', 'Jordan', 'Lebanon', 'Iraq', 'Iran', 'Yemen',
  'USA', 'Canada', 'Mexico',
  'Guatemala', 'Costa Rica', 'Panama',
  'Australia',
  'UK', 'Ireland', 'France', 'Germany', 'Netherlands', 'Belgium', 'Switzerland',
  'Austria', 'Italy', 'Spain', 'Portugal',
  'New Zealand', 'Fiji', 'Samoa', 'Tonga',
  'Denmark', 'Norway', 'Sweden', 'Finland', 'Poland', 'Czechia', 'Hungary',
  'Albania', 'Algeria', 'Andorra', 'Angola', 'Antigua and Barbuda', 'Argentina', 'Armenia', 'Azerbaijan', 'Bahamas', 'Barbados', 'Belarus', 'Belize', 'Benin', 'Bolivia', 'Bosnia and Herzegovina', 'Botswana', 'Brazil', 'Bulgaria', 'Burkina Faso', 'Burundi', 'Cabo Verde', 'Cameroon', 'Central African Republic', 'Chad', 'Chile', 'Colombia', 'Comoros', 'Croatia', "Côte d'Ivoire", 'Cuba', 'Cyprus', 'Democratic Republic of the Congo', 'Djibouti', 'Dominica', 'Dominican Republic', 'Ecuador', 'Egypt', 'El Salvador', 'Equatorial Guinea', 'Eritrea', 'Estonia', 'Eswatini', 'Ethiopia', 'Gabon', 'Gambia', 'Georgia', 'Ghana', 'Greece', 'Grenada', 'Guinea', 'Guinea-Bissau', 'Guyana', 'Haiti', 'Honduras', 'Iceland', 'Jamaica', 'Kenya', 'Kiribati', 'Latvia', 'Lesotho', 'Liberia', 'Libya', 'Liechtenstein', 'Lithuania', 'Luxembourg', 'Macau', 'Madagascar', 'Malawi', 'Mali', 'Malta', 'Marshall Islands', 'Mauritania', 'Mauritius', 'Micronesia', 'Moldova', 'Monaco', 'Montenegro', 'Morocco', 'Mozambique', 'Namibia', 'Nauru', 'Nicaragua', 'Niger', 'Nigeria', 'North Macedonia', 'Palau', 'Papua New Guinea', 'Paraguay', 'Peru', 'Republic of the Congo', 'Romania', 'Russia', 'Rwanda', 'Saint Kitts and Nevis', 'Saint Lucia', 'Saint Vincent and the Grenadines', 'San Marino', 'Sao Tome and Principe', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leone', 'Slovakia', 'Slovenia', 'Solomon Islands', 'Somalia', 'South Africa', 'South Sudan', 'Sudan', 'Suriname', 'Syria', 'Tanzania', 'Togo', 'Trinidad and Tobago', 'Tunisia', 'Turkey', 'Tuvalu', 'Uganda', 'Ukraine', 'Uruguay', 'Vanuatu', 'Vatican', 'Venezuela', 'Zambia', 'Zimbabwe',
  'overview',
];

const PRELOAD_LINK = '<link rel="preload" href="/api/home-bundle" as="fetch" type="application/json" crossorigin fetchpriority="high" />';

export default async function handler(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response(null, { status: 405 });
  }

  const origin = new URL(req.url).origin;

  // Fetch static HTML and price data in parallel.
  // fetchDashboardBundlePayload calls Google Sheets directly — same path
  // home-bundle.js uses, no subrequest overhead.
  const [htmlRes, bundleResult] = await Promise.all([
    fetch(`${origin}/home-src`),
    fetchDashboardBundlePayload(SHEETS).catch(() => null),
  ]);

  if (!htmlRes.ok) {
    return new Response('Not found', { status: 404 });
  }

  let html = await htmlRes.text();

  const bundle = bundleResult && !bundleResult.error ? bundleResult : null;

  if (bundle) {
    const safe = JSON.stringify(bundle).replace(/<\/script>/gi, '<\\/script>');
    const injection =
      `<script>window.__ppxHomeBundleJson=${safe};` +
      `window.__ppxHomeBundleFetch=Promise.resolve(window.__ppxHomeBundleJson);` +
      `window.__ppxDashboardBundleFetch=window.__ppxHomeBundleFetch;</script>\n  `;
    html = html.replace(PRELOAD_LINK, injection);
  }

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Vary': 'Accept-Encoding',
      'X-PPX-Bundle-Injected': bundle ? 'yes' : 'no',
    },
  });
}
