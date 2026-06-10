/**
 * KV storage for the ~900 KB dashboard bundle, gzip+base64-encoded.
 *
 * Why compression: `kv-rest.js` posts Redis commands as a JSON array, so a raw
 * bundle is JSON-escaped twice (the CSV payloads are full of quotes/newlines)
 * and the request body balloons past Upstash's 1 MB REST limit — the SET fails
 * silently and KV stays empty forever. Gzipped the value is ~150-250 KB, which
 * also makes every KV read on the hot path cheaper.
 *
 * Uses only Web APIs (Blob, CompressionStream, atob/btoa) so the same module
 * runs on both the Edge runtime (home-bundle, v1) and Node (cron).
 */

import { kvGet, kvSet } from './kv-rest.js';

const GZ_PREFIX = 'gzb64:';

function bytesToBase64(bytes) {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function gzipString(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzipToString(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).text();
}

/** Read a bundle written by `kvSetBundle`; tolerates legacy uncompressed values. */
export async function kvGetBundle(key) {
  const raw = await kvGet(key);
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  if (typeof raw === 'string' && raw.startsWith(GZ_PREFIX)) {
    try {
      const json = await gunzipToString(base64ToBytes(raw.slice(GZ_PREFIX.length)));
      return JSON.parse(json);
    } catch (_) {
      return null;
    }
  }
  return null;
}

export async function kvSetBundle(key, bundle, opts = {}) {
  const encoded = GZ_PREFIX + bytesToBase64(await gzipString(JSON.stringify(bundle)));
  await kvSet(key, encoded, opts);
  return encoded.length;
}
