/**
 * Крупный баннер зала: IndexedDB (общий origin для host.html и display.html),
 * запасной localStorage, память. На file:// у каждого файла свой origin —
 * картинку тогда передаём через postMessage / BroadcastChannel, не через IDB.
 */
(function (global) {
    var DB_NAME = 'alias-standalone-media-v1';
    var DB_VERSION = 1;
    var STORE = 'kv';
    var BANNER_KEY = 'game-banner';
    var memoryBanner = null;

    function emptyBanner() {
        return { rev: 0, src: '', name: '' };
    }

    function normalize(data) {
        if (!data || typeof data !== 'object') return emptyBanner();
        return {
            rev: data.rev || 0,
            src: typeof data.src === 'string' ? data.src : '',
            name: typeof data.name === 'string' ? data.name : ''
        };
    }

    function openDb() {
        return new Promise(function (resolve, reject) {
            if (!global.indexedDB) {
                reject(new Error('no idb'));
                return;
            }
            var req = global.indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = function () {
                var db = req.result;
                if (!db.objectStoreNames.contains(STORE)) {
                    db.createObjectStore(STORE);
                }
            };
            req.onsuccess = function () {
                resolve(req.result);
            };
            req.onerror = function () {
                reject(req.error || new Error('idb open'));
            };
        });
    }

    function idbOp(mode, fn) {
        return openDb().then(function (db) {
            return new Promise(function (resolve, reject) {
                var tx;
                try {
                    tx = db.transaction(STORE, mode);
                } catch (e) {
                    try {
                        db.close();
                    } catch (e2) {}
                    reject(e);
                    return;
                }
                var store = tx.objectStore(STORE);
                var req = fn(store);
                var result;
                if (req) {
                    req.onsuccess = function () {
                        result = req.result;
                    };
                    req.onerror = function () {
                        reject(req.error || new Error('idb req'));
                    };
                }
                tx.oncomplete = function () {
                    try {
                        db.close();
                    } catch (e3) {}
                    resolve(result);
                };
                tx.onerror = function () {
                    try {
                        db.close();
                    } catch (e4) {}
                    reject(tx.error || new Error('idb tx'));
                };
            });
        });
    }

    function getBanner() {
        if (memoryBanner && memoryBanner.src) {
            return Promise.resolve(normalize(memoryBanner));
        }
        return idbOp('readonly', function (store) {
            return store.get(BANNER_KEY);
        })
            .then(function (val) {
                var stored = normalize(val);
                if (stored.src) memoryBanner = stored;
                else if (!memoryBanner) memoryBanner = stored;
                return memoryBanner && memoryBanner.src ? normalize(memoryBanner) : stored;
            })
            .catch(function () {
                return normalize(memoryBanner);
            });
    }

    function setBanner(payload) {
        memoryBanner = normalize(payload);
        if (!memoryBanner.src) {
            return clearBanner();
        }
        return idbOp('readwrite', function (store) {
            return store.put(memoryBanner, BANNER_KEY);
        }).then(function () {
            return memoryBanner;
        });
    }

    function clearBanner() {
        var cleared = emptyBanner();
        if (memoryBanner && memoryBanner.rev) {
            cleared.rev = memoryBanner.rev;
            cleared.name = '';
        }
        memoryBanner = cleared;
        return idbOp('readwrite', function (store) {
            return store.delete(BANNER_KEY);
        })
            .then(function () {
                return memoryBanner;
            })
            .catch(function () {
                return memoryBanner;
            });
    }

    function primeMemory(payload) {
        memoryBanner = normalize(payload);
    }

    function getMemoryBanner() {
        return normalize(memoryBanner);
    }

    global.AliasMediaStore = {
        getBanner: getBanner,
        setBanner: setBanner,
        clearBanner: clearBanner,
        primeMemory: primeMemory,
        getMemoryBanner: getMemoryBanner
    };
})(window);
