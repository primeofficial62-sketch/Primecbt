(function () {
    var DB_NAME = 'prime-cbt-offline', STORE = 'pdfs';
    var channel = ('BroadcastChannel' in window) ? new BroadcastChannel('prime-downloads') : null;
    var listeners = [], dbPromise = null;

    function openDb() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise(function (resolve, reject) {
        if (!window.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
        var req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function () { req.result.createObjectStore(STORE, { keyPath: 'id' }); };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { dbPromise = null; reject(req.error); };
      });
      return dbPromise;
    }
    function run(mode, fn) {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE, mode), out;
          try { out = fn(tx.objectStore(STORE)); } catch (e) { reject(e); return; }
          tx.oncomplete = function () { resolve(out && 'result' in out ? out.result : undefined); };
          tx.onerror = function () { reject(tx.error); };
          tx.onabort = function () { reject(tx.error || new Error('Transaction aborted')); };
        });
      });
    }
    function notify() {
      listeners.forEach(function (fn) { try { fn(); } catch (_) {} });
      if (channel) channel.postMessage({ type: 'changed' });
    }
    if (channel) channel.onmessage = function () { listeners.forEach(function (fn) { try { fn(); } catch (_) {} }); };

    function has(id) { return run('readonly', function (s) { return s.count(id); }).then(function (n) { return n > 0; }); }
    function get(id) { return run('readonly', function (s) { return s.get(String(id)); }).then(function (record) { return record || null; }); }

    function fetchBlob(url, onProgress) {
      return fetch(url).then(function (res) {
        if (!res.ok) throw new Error('Download failed (' + res.status + ')');
        var total = Number(res.headers.get('content-length')) || 0;
        if (!res.body || !onProgress || !total) return res.blob();
        var reader = res.body.getReader(), chunks = [], got = 0;
        return (function pump() {
          return reader.read().then(function (r) {
            if (r.done) return new Blob(chunks, { type: 'application/pdf' });
            chunks.push(r.value); got += r.value.length;
            onProgress(Math.min(1, got / total));
            return pump();
          });
        })();
      });
    }
    function save(item, opts) {
      opts = opts || {};
      if (!item || !item.id || !item.url) return Promise.reject(new Error('id and url are required'));
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      return fetchBlob(item.url, opts.onProgress).then(function (blob) {
        var record = { id: String(item.id), title: item.title || 'Untitled PDF', course: item.course || '',
                       size: blob.size, downloadedAt: Date.now(), blob: blob };
        return run('readwrite', function (s) { s.put(record); }).then(function () { notify(); return record; });
      });
    }
    window.PrimeDownloads = { has: has, get: get, save: save, onChange: function (fn) { listeners.push(fn); } };
  })();