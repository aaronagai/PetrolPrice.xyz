#!/usr/bin/env node
/**
 * Read the API shadow-mode counters and say whether key enforcement is safe to
 * turn on. Front end for GET /api/admin/shadow (see api/admin/shadow.js).
 *
 * While PPX_API_KEYS_ENFORCED is off, every /api/v1/* request that *would* have
 * been rejected is counted by day, reason, and client family. This prints them
 * and gives a verdict.
 *
 * Requires CRON_SECRET (same value as Vercel production env).
 *
 * Usage:
 *   CRON_SECRET=… node scripts/shadow-report.mjs
 *   CRON_SECRET=… node scripts/shadow-report.mjs --days 14
 *   CRON_SECRET=… node scripts/shadow-report.mjs --base https://staging.petrolprice.xyz
 */
function arg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const base = arg('--base', 'https://petrolprice.xyz').replace(/\/$/, '');
const days = Number.parseInt(arg('--days', '7'), 10) || 7;

const secret = process.env.CRON_SECRET || process.env.PPX_CRON_SECRET || '';
if (!secret) {
  console.error('shadow-report: set CRON_SECRET (Vercel production value).');
  process.exit(1);
}

function table(title, obj) {
  const entries = Object.entries(obj || {}).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return;
  console.log(`\n${title}`);
  const width = Math.max(...entries.map(([k]) => k.length));
  for (const [k, v] of entries) console.log(`  ${k.padEnd(width)}  ${v}`);
}

async function main() {
  const url = `${base}/api/admin/shadow?days=${days}`;
  let res;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${secret}` }, redirect: 'follow' });
  } catch (err) {
    console.error('shadow-report: request failed:', err?.message || err);
    process.exit(1);
  }

  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    console.error(`shadow-report: HTTP ${res.status}, unparseable body:`, text.slice(0, 300));
    process.exit(1);
  }

  if (!res.ok) {
    console.error(`shadow-report: HTTP ${res.status}`, body);
    process.exit(1);
  }

  console.log(`Shadow report — ${base}`);
  console.log(`Window: last ${body.days} day(s), to ${body.generatedAt}`);
  console.log(`Enforcement currently: ${body.enforcementEnabled ? 'ON' : 'OFF (shadow mode)'}`);
  console.log(`\nWould-reject events: ${body.total}  (non-bot: ${body.nonBotTotal})`);

  table('By reason', body.byReason);
  table('By client', body.byClient);
  table('By endpoint', body.byPath);

  if (Array.isArray(body.daily) && body.daily.length) {
    console.log('\nBy day');
    for (const d of body.daily) {
      const clients = Object.entries(d.byClient || {})
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => `${k}:${v}`)
        .join(' ');
      console.log(`  ${d.date}  ${String(d.total).padStart(5)}  ${clients}`);
    }
  }

  console.log(`\n${body.note}`);

  // A verdict, not just numbers: bots would not notice a 401, real callers would.
  const nonBot = Number(body.nonBotTotal) || 0;
  if (body.enforcementEnabled) {
    console.log('\nVerdict: enforcement is already on — this is a record of what it turned away.');
  } else if (nonBot === 0) {
    console.log('\nVerdict: SAFE TO ENFORCE — no non-bot anonymous traffic in the window.');
  } else {
    console.log(
      `\nVerdict: HOLD — ${nonBot} non-bot anonymous request(s) would have been rejected. ` +
        'Identify the caller before flipping PPX_API_KEYS_ENFORCED.',
    );
  }
}

main();
