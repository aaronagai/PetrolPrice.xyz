/**
 * Web Worker: parse all home-bundle CSV tabs off the main thread.
 * Loaded via importScripts(config + utils) — same parse path as ensureSheetRows.
 */
importScripts(
  'config.min.js?v=home-worker-1',
  'utils.min.js?v=home-worker-1',
);

var parseSheet = self.__ppxParseSheetCsvFromText;
var parseMy = self.__ppxParseMalaysiaFuelJsonToRows;

self.onmessage = function (ev) {
  var msg = ev.data || {};
  if (msg.type !== 'parse') return;
  var jobs = msg.jobs || [];
  var out = {};
  for (var i = 0; i < jobs.length; i++) {
    var job = jobs[i];
    if (!job || !job.key) continue;
    try {
      if (job.key === 'myRows') {
        var myJson = null;
        if (typeof job.myText === 'string' && job.myText) {
          try {
            myJson = JSON.parse(job.myText);
          } catch (_) {
            myJson = null;
          }
        }
        out.myRows = typeof parseMy === 'function' && myJson != null ? parseMy(myJson) : [];
      } else if (typeof parseSheet === 'function') {
        out[job.key] = parseSheet(job.url || '', job.text || '');
      } else {
        out[job.key] = [];
      }
    } catch (_) {
      out[job.key] = [];
    }
  }
  self.postMessage({ type: 'done', id: msg.id, caches: out });
};
