#!/usr/bin/env node
/**
 * Lead store for the BD agent (see .claude/skills/bd/SKILL.md).
 *
 * One JSON file, deduped by domain, with a state machine per lead. Deliberately
 * dependency-free and deliberately NOT in the repo: leads hold third parties'
 * names and business emails, and anything committed to git is undeletable in
 * practice. If someone asks to be removed, `bd-store.mjs forget` must actually
 * remove them. Default location:
 *
 *   ~/Library/Application Support/PetrolPrice/bd/leads.json
 *
 * (Same home as the pp-refresh pipeline's state — not iCloud, which is
 * TCC-blocked for background jobs.) Override with PPX_BD_STORE.
 *
 * Usage:
 *   node scripts/bd-store.mjs add --json '[{...}]'      # or: … add < leads.json
 *   node scripts/bd-store.mjs list [--state new] [--segment research] [--min-score 6] [--json]
 *   node scripts/bd-store.mjs show <id>
 *   node scripts/bd-store.mjs set <id> --state drafted --note "…" [--draft-id …] [--next 2026-08-11]
 *   node scripts/bd-store.mjs due          # leads whose follow-up date has arrived
 *   node scripts/bd-store.mjs stats        # funnel counts
 *   node scripts/bd-store.mjs export [--out ~/Desktop/leads.csv] [--min-score 6]
 *   node scripts/bd-store.mjs forget <id>  # hard-delete a lead (opt-out requests)
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const STORE = process.env.PPX_BD_STORE
  || path.join(homedir(), 'Library', 'Application Support', 'PetrolPrice', 'bd', 'leads.json');

/**
 * Lead lifecycle. `sent` is only ever set by a human confirming they sent it —
 * the agent drafts, it does not send, so it must never move a lead past
 * `drafted` on its own.
 */
const STATES = ['new', 'researched', 'drafted', 'sent', 'replied', 'won', 'lost', 'dead'];
const SEGMENTS = ['research', 'media', 'logistics', 'fintech', 'dev', 'energy', 'gov', 'other'];
const TIERS = ['starter', 'pro', 'enterprise', 'reserve', 'unknown'];

const today = () => new Date().toISOString().slice(0, 10);

function arg(flag, fallback = null) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')
    ? process.argv[i + 1]
    : fallback;
}

function load() {
  if (!existsSync(STORE)) return { version: 1, updated_at: null, leads: [] };
  try {
    const data = JSON.parse(readFileSync(STORE, 'utf8'));
    if (!Array.isArray(data.leads)) throw new Error('leads is not an array');
    return data;
  } catch (err) {
    throw new Error(`Lead store at ${STORE} is unreadable (${err.message}). Not overwriting it — fix or move the file by hand.`);
  }
}

/** Write via temp + rename so an interrupted run can't truncate the store. */
function save(data) {
  data.updated_at = new Date().toISOString();
  mkdirSync(path.dirname(STORE), { recursive: true });
  const tmp = `${STORE}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  renameSync(tmp, STORE);
}

/** Domains are the identity key: one company, one lead, however it was found. */
function normDomain(input = '') {
  return String(input)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '');
}

function slugify(s = '') {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
}

function readStdin() {
  try {
    return readFileSync(0, 'utf8').trim();
  } catch {
    return '';
  }
}

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

// ── add ──────────────────────────────────────────────────────────────────────
function cmdAdd() {
  const raw = arg('--json') || readStdin();
  if (!raw) fail('add needs --json \'[…]\' or JSON on stdin');

  let incoming;
  try {
    incoming = JSON.parse(raw);
  } catch (err) {
    fail(`could not parse JSON: ${err.message}`);
  }
  if (!Array.isArray(incoming)) incoming = [incoming];

  const data = load();
  const byDomain = new Map(data.leads.map((l) => [l.domain, l]));
  let added = 0;
  let merged = 0;

  for (const item of incoming) {
    const domain = normDomain(item.domain || item.url || '');
    if (!domain) {
      console.warn(`  ! skipped (no domain): ${item.company || JSON.stringify(item).slice(0, 60)}`);
      continue;
    }
    if (item.segment && !SEGMENTS.includes(item.segment)) {
      fail(`unknown segment "${item.segment}" (allowed: ${SEGMENTS.join(', ')})`);
    }
    if (item.tier_fit && !TIERS.includes(item.tier_fit)) {
      fail(`unknown tier_fit "${item.tier_fit}" (allowed: ${TIERS.join(', ')})`);
    }

    const existing = byDomain.get(domain);
    if (existing) {
      // Re-sourcing a known company adds evidence rather than making a duplicate.
      const seen = new Set((existing.evidence || []).map((e) => e.url));
      const fresh = (item.evidence || []).filter((e) => e.url && !seen.has(e.url));
      if (fresh.length) {
        existing.evidence.push(...fresh);
        existing.history.push({ at: today(), event: 'evidence', note: `+${fresh.length} source(s)` });
        merged += 1;
      }
      if (typeof item.score === 'number' && item.score > (existing.score ?? 0)) existing.score = item.score;
      continue;
    }

    const id = slugify(item.id || item.company || domain) || slugify(domain);
    const lead = {
      id: data.leads.some((l) => l.id === id) ? `${id}-${domain.split('.')[0]}` : id,
      company: item.company || domain,
      domain,
      segment: item.segment || 'other',
      score: typeof item.score === 'number' ? item.score : null,
      tier_fit: item.tier_fit || 'unknown',
      angle: item.angle || '',
      evidence: Array.isArray(item.evidence) ? item.evidence : [],
      contact: {
        name: item.contact?.name || '',
        role: item.contact?.role || '',
        email: item.contact?.email || '',
        source: item.contact?.source || '',
      },
      state: STATES.includes(item.state) ? item.state : 'new',
      draft_id: '',
      next_action_at: item.next_action_at || null,
      created_at: today(),
      history: [{ at: today(), event: 'sourced', note: item.evidence?.[0]?.kind || '' }],
    };
    data.leads.push(lead);
    byDomain.set(domain, lead);
    added += 1;
  }

  save(data);
  console.log(`✓ ${added} new, ${merged} enriched — ${data.leads.length} leads total`);
  console.log(`  ${STORE}`);
}

// ── list ─────────────────────────────────────────────────────────────────────
function cmdList() {
  const { leads } = load();
  const state = arg('--state');
  const segment = arg('--segment');
  const minScore = Number.parseInt(arg('--min-score', ''), 10);

  let rows = leads;
  if (state) rows = rows.filter((l) => l.state === state);
  if (segment) rows = rows.filter((l) => l.segment === segment);
  if (Number.isFinite(minScore)) rows = rows.filter((l) => (l.score ?? 0) >= minScore);
  rows = rows.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(rows, null, 2));
    return;
  }
  if (!rows.length) {
    console.log('No leads match.');
    return;
  }
  console.log(`${rows.length} lead(s)\n`);
  for (const l of rows) {
    const score = l.score == null ? ' — ' : String(l.score).padStart(2, ' ');
    console.log(`  [${score}] ${l.state.padEnd(10)} ${l.company}`);
    console.log(`         ${l.domain} · ${l.segment} · fit:${l.tier_fit}${l.contact.email ? ` · ${l.contact.email}` : ''}`);
    if (l.angle) console.log(`         ↳ ${l.angle}`);
  }
}

// ── show ─────────────────────────────────────────────────────────────────────
function cmdShow() {
  const id = process.argv[3];
  if (!id) fail('show needs a lead id');
  const lead = load().leads.find((l) => l.id === id || l.domain === normDomain(id));
  if (!lead) fail(`no lead "${id}"`);
  console.log(JSON.stringify(lead, null, 2));
}

// ── set ──────────────────────────────────────────────────────────────────────
function cmdSet() {
  const id = process.argv[3];
  if (!id) fail('set needs a lead id');
  const data = load();
  const lead = data.leads.find((l) => l.id === id || l.domain === normDomain(id));
  if (!lead) fail(`no lead "${id}"`);

  const state = arg('--state');
  const note = arg('--note', '');
  const draftId = arg('--draft-id');
  const next = arg('--next');
  const score = arg('--score');
  const email = arg('--email');

  if (state) {
    if (!STATES.includes(state)) fail(`unknown state "${state}" (allowed: ${STATES.join(', ')})`);
    lead.state = state;
  }
  if (draftId) lead.draft_id = draftId;
  if (next) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) fail('--next wants YYYY-MM-DD');
    lead.next_action_at = next;
  }
  if (score) lead.score = Number.parseInt(score, 10);
  if (email) lead.contact.email = email;

  lead.history.push({ at: today(), event: state || 'note', note });
  save(data);
  console.log(`✓ ${lead.company} → ${lead.state}${lead.next_action_at ? ` (next: ${lead.next_action_at})` : ''}`);
}

// ── due ──────────────────────────────────────────────────────────────────────
function cmdDue() {
  const { leads } = load();
  const now = today();
  const due = leads
    .filter((l) => l.next_action_at && l.next_action_at <= now && !['won', 'lost', 'dead'].includes(l.state))
    .sort((a, b) => a.next_action_at.localeCompare(b.next_action_at));

  if (!due.length) {
    console.log('Nothing due today.');
    return;
  }
  console.log(`${due.length} lead(s) due:\n`);
  for (const l of due) {
    const waited = Math.round((Date.parse(now) - Date.parse(l.next_action_at)) / 86400000);
    console.log(`  ${l.next_action_at} ${waited > 0 ? `(+${waited}d) ` : ''}${l.company} — ${l.state}`);
    console.log(`         ${l.contact.email || l.domain}`);
  }
}

// ── stats ────────────────────────────────────────────────────────────────────
function cmdStats() {
  const { leads, updated_at: updated } = load();
  if (!leads.length) {
    console.log(`Empty store: ${STORE}`);
    return;
  }
  const by = (key) => leads.reduce((acc, l) => {
    acc[l[key] || '—'] = (acc[l[key] || '—'] || 0) + 1;
    return acc;
  }, {});

  const states = by('state');
  const sent = (states.sent || 0) + (states.replied || 0) + (states.won || 0) + (states.lost || 0);
  const replied = (states.replied || 0) + (states.won || 0) + (states.lost || 0);

  console.log(`${leads.length} leads · updated ${updated ? updated.slice(0, 10) : 'never'}\n`);
  console.log('  Funnel');
  for (const s of STATES) if (states[s]) console.log(`    ${s.padEnd(11)} ${states[s]}`);
  if (sent) console.log(`\n  Reply rate   ${Math.round((replied / sent) * 100)}% (${replied}/${sent} sent)`);
  console.log('\n  Segment');
  for (const [k, v] of Object.entries(by('segment')).sort((a, b) => b[1] - a[1])) {
    console.log(`    ${k.padEnd(11)} ${v}`);
  }
}

// ── export ───────────────────────────────────────────────────────────────────
/** CSV for eyeballing in Numbers/Excel. `verified` is the column that matters:
 *  "no" means the evidence is a category guess, not something anyone opened. */
function cmdExport() {
  const { leads } = load();
  const out = arg('--out', path.join(homedir(), 'Desktop', 'petrolprice-leads.csv'));
  const minScore = Number.parseInt(arg('--min-score', ''), 10);

  let rows = leads;
  if (Number.isFinite(minScore)) rows = rows.filter((l) => (l.score ?? 0) >= minScore);
  rows = rows.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  const esc = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const isVerified = (l) => (l.evidence || []).some((e) => !/UNVERIFIED/i.test(e.note || ''));

  const header = ['score', 'verified', 'state', 'company', 'domain', 'segment', 'tier_fit',
    'contact_email', 'contact_name', 'angle', 'evidence_urls', 'evidence_notes', 'next_action_at'];
  const lines = [header.join(',')];

  for (const l of rows) {
    lines.push([
      l.score ?? '', isVerified(l) ? 'yes' : 'no', l.state, l.company, l.domain, l.segment,
      l.tier_fit, l.contact?.email || '', l.contact?.name || '', l.angle,
      (l.evidence || []).map((e) => e.url).join(' | '),
      (l.evidence || []).map((e) => e.note).join(' | '),
      l.next_action_at || '',
    ].map(esc).join(','));
  }

  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, `${lines.join('\n')}\n`);
  const verified = rows.filter(isVerified).length;
  console.log(`✓ ${rows.length} leads → ${out}`);
  console.log(`  ${verified} verified · ${rows.length - verified} unverified (category guesses)`);
}

// ── forget ───────────────────────────────────────────────────────────────────
function cmdForget() {
  const id = process.argv[3];
  if (!id) fail('forget needs a lead id');
  const data = load();
  const before = data.leads.length;
  data.leads = data.leads.filter((l) => l.id !== id && l.domain !== normDomain(id));
  if (data.leads.length === before) fail(`no lead "${id}"`);
  save(data);
  console.log(`✓ removed "${id}" — ${data.leads.length} leads remain`);
}

const commands = { add: cmdAdd, list: cmdList, show: cmdShow, set: cmdSet, due: cmdDue, stats: cmdStats, export: cmdExport, forget: cmdForget };
const cmd = process.argv[2];

if (!cmd || cmd === '--help' || cmd === '-h' || !commands[cmd]) {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0].split('/**')[1].replace(/^\s*\* ?/gm, '').trim());
  process.exit(cmd && !commands[cmd] ? 1 : 0);
}
commands[cmd]();
