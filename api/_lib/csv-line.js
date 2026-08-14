/**
 * One CSV line → its fields, respecting quoted fields and `""` escapes.
 *
 * Lifted out of `v1-common.js` unchanged so a second workbook can be parsed
 * with exactly these quoting rules without importing the whole v1 layer (the
 * country registry, the fuel-column remap, the gallon conversion) into an edge
 * function that needs none of it. `v1-common` re-exports it, so nothing that
 * imported it from there has to change.
 *
 * (Subset of `assets/utils.js#splitCSVLine`.)
 */
export function splitCSVLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; continue; }
        inQ = false; continue;
      }
      cur += c; continue;
    }
    if (c === '"') { inQ = true; continue; }
    if (c === ',') { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out.map((c) => c.replace(/^"|"$/g, '').trim());
}
