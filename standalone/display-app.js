(function () {
    var CHANNEL = 'alias-standalone-v1';
    var bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null;

    var flashEl = document.getElementById('display-flash');
    var idleEl = document.getElementById('display-idle');
    var idleBgEl = document.getElementById('display-idle-bg');
    var idleBgPool = [];
    var idleBgEnabled = false;
    var prepEl = document.getElementById('display-prep');
    var prepLabelEl = document.getElementById('display-prep-label');
    var prepNameEl = document.getElementById('display-prep-name');
    var prepCountEl = document.getElementById('display-prep-count');
    var pairSwapEl = document.getElementById('display-pair-swap');
    var pairSwapPlayerEl = document.getElementById('display-pair-swap-player');
    var pairSwapHintEl = document.getElementById('display-pair-swap-hint');
    var pairSwapScoreNumEl = document.getElementById('display-pair-swap-score-num');
    var pairSwapCorrectNEl = document.getElementById('display-pair-swap-correct-n');
    var pairSwapSkippedNEl = document.getElementById('display-pair-swap-skipped-n');
    var pairSwapCorrectEl = document.getElementById('display-pair-swap-correct');
    var pairSwapSkippedEl = document.getElementById('display-pair-swap-skipped');
    var themeBannerEl = document.getElementById('display-theme-banner');
    var pairBannerEl = document.getElementById('display-pair-banner');
    var themePickerEl = document.getElementById('display-theme-picker');
    var themePickerTitleEl = document.getElementById('display-theme-picker-title');
    var themePickerLeadEl = document.getElementById('display-theme-picker-lead');
    var themePickerListEl = document.getElementById('display-theme-picker-list');
    var gameEl = document.getElementById('display-game');
    var gameThemeBgEl = document.getElementById('display-game-theme-bg');
    var pausedEl = document.getElementById('display-paused');
    var pausedThemeBgEl = document.getElementById('display-paused-theme-bg');
    var wordEl = document.getElementById('display-word');
    var lastThemeCoverApplied = '';
    var cachedThemeCoverSrc = '';
    var timerEl = document.getElementById('display-timer');
    var timerRow = document.querySelector('.display-timer-row');
    var progressFill = document.getElementById('display-progress-fill');
    var metaEl = document.getElementById('display-meta');
    var hallDock = document.getElementById('display-hall-scoreboard');
    var gameBannerEl = document.getElementById('display-game-banner');
    var gameBannerImg = document.getElementById('display-game-banner-img');

    var resultsEl = document.getElementById('display-results');
    var resultsTitle = document.getElementById('display-results-title');
    var resultsRound = document.getElementById('display-results-round');
    var resultsGeneric = document.getElementById('display-results-generic');
    var drFinal = document.getElementById('dr-final');
    var drCorrectN = document.getElementById('dr-correct-n');
    var drSkippedN = document.getElementById('dr-skipped-n');
    var resultsMeta = document.getElementById('display-results-meta');
    var drCorrect = document.getElementById('dr-correct');
    var drSkipped = document.getElementById('dr-skipped');
    var resultsBody = document.getElementById('display-results-body');

    var displayTournamentWait = document.getElementById('display-tournament-wait');
    var displayTwMatch = document.getElementById('display-tw-match');
    var displayTwPlayer = document.getElementById('display-tw-player');
    var displayFtWinnerWrap = document.getElementById('display-ft-winner-wrap');
    var displayFtWinnerInner = document.getElementById('display-ft-winner-inner');
    var displayFtWinnerBg = document.getElementById('display-ft-winner-bg');
    var displayFtConfetti = document.getElementById('display-ft-confetti');

    var flashTimer = null;
    var idleBgLoadSeq = 0;
    var lastIdleBgState = null;
    var HALL_BG_STORAGE_KEY = 'alias-standalone-bg-files-v1';
    var HALL_BG_CHOICE_KEY = 'alias-standalone-bg-choice-v1';
    var idleBgShownFile = '';
    var idleBgAppliedKey = '';
    var cachedGameBannerRev = 0;
    var cachedGameBannerSrc = '';
    var cachedGameBannerName = '';
    var lastGameBannerPanel = null;
    var lastGameBannerSrcApplied = '';
    var cachedHallBannerHeightPx = 0;

    function applyFtDensity(el, count) {
        if (!el) return;
        var n = Number(count) || 0;
        el.dataset.count = String(n);
        el.classList.toggle('ft-density-few', n > 0 && n <= 4);
        el.classList.toggle('ft-density-dense', n >= 9);
        el.classList.toggle('ft-density-lots', n >= 17);
    }

    function clearFtDensity(el) {
        if (!el) return;
        el.classList.remove('ft-density-few', 'ft-density-dense', 'ft-density-lots');
        delete el.dataset.count;
    }

    function normalizeBgManifest(data) {
        if (!data) return [];
        var raw = Array.isArray(data) ? data : data.images || data.files || [];
        return raw
            .map(function (f) {
                return String(f).trim();
            })
            .filter(function (name) {
                if (!name || name === 'manifest.json') return false;
                var base = name.replace(/\\/g, '/').split('/').pop();
                return base && base.indexOf('..') < 0;
            })
            .map(function (name) {
                return name.replace(/\\/g, '/').split('/').pop();
            });
    }

    function idleBgAssetUrl(fileName) {
        return 'bg/' + encodeURIComponent(fileName);
    }

    function showIdleBgFile(file) {
        if (!idleBgEl || !file) return;
        idleBgEl.style.backgroundImage = "url('" + idleBgAssetUrl(file) + "')";
        idleBgEl.hidden = false;
        idleBgShownFile = file;
    }

    function pickRandomIdleBg() {
        if (!idleBgEnabled || !idleBgPool.length || !idleBgEl) return;
        var file = idleBgPool[Math.floor(Math.random() * idleBgPool.length)];
        showIdleBgFile(file);
    }

    function normalizeIdleBgChoice(choice, list) {
        var name = String(choice || '').trim();
        if (name === 'none') return 'none';
        if (!name || name === 'random') return 'random';
        var base = name.replace(/\\/g, '/').split('/').pop();
        if (!base || !list || list.indexOf(base) < 0) return 'random';
        return base;
    }

    function readIdleBgChoice(state, list) {
        var choice = state && state.idleBgChoice;
        if (!choice) {
            try {
                choice = localStorage.getItem(HALL_BG_CHOICE_KEY);
            } catch (e) {}
        }
        return normalizeIdleBgChoice(choice, list);
    }

    function hideIdleBgVisual() {
        idleBgShownFile = '';
        if (idleEl) idleEl.classList.remove('display-idle--has-bg');
        if (idleBgEl) {
            idleBgEl.style.backgroundImage = '';
            idleBgEl.hidden = true;
        }
    }

    function applyIdleBgSelection(list, choice) {
        var wanted = normalizeIdleBgChoice(choice, list);
        var key = wanted + '\n' + (list || []).join('\n');
        if (wanted === 'none') {
            idleBgEnabled = false;
            hideIdleBgVisual();
            idleBgAppliedKey = key;
            return;
        }
        idleBgEnabled = true;
        if (idleEl) idleEl.classList.add('display-idle--has-bg');
        if (wanted !== 'random') {
            if (idleBgShownFile === wanted) {
                idleBgAppliedKey = key;
                showIdleBgFile(wanted);
                return;
            }
            showIdleBgFile(wanted);
            idleBgAppliedKey = key;
            return;
        }
        if (idleBgAppliedKey === key && idleBgShownFile && list.indexOf(idleBgShownFile) >= 0) return;
        pickRandomIdleBg();
        idleBgAppliedKey = key;
    }

    function disableIdleBgMode() {
        idleBgPool = [];
        idleBgEnabled = false;
        idleBgAppliedKey = '';
        hideIdleBgVisual();
    }

    function enableIdleBgMode(list, choice) {
        idleBgPool = list.slice();
        applyIdleBgSelection(idleBgPool, choice);
    }

    function parseBgDirectoryListing(html) {
        var seen = {};
        var out = [];
        var extRe = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;
        try {
            var doc = new DOMParser().parseFromString(html, 'text/html');
            doc.querySelectorAll('a[href]').forEach(function (a) {
                var href = (a.getAttribute('href') || '').trim();
                if (!href || href === '../' || href === './' || href.charAt(0) === '?') return;
                var name = href.replace(/\\/g, '/').split('/').pop();
                if (!name || name === '..' || name === '.' || name === 'manifest.json') return;
                if (!extRe.test(name)) return;
                if (seen[name]) return;
                seen[name] = true;
                out.push(name);
            });
        } catch (e) {}
        return out.sort(function (a, b) {
            return a.localeCompare(b, 'ru');
        });
    }

    function fetchBgListFromDirectory() {
        if (typeof fetch !== 'function') {
            return Promise.reject(new Error('no fetch'));
        }
        return fetch('bg/?_=' + Date.now(), { cache: 'no-store' })
            .then(function (r) {
                if (!r.ok) throw new Error('no dir');
                return r.text();
            })
            .then(function (html) {
                var list = parseBgDirectoryListing(html);
                if (!list.length) throw new Error('empty dir');
                return list;
            });
    }

    function collectBgImageList(state) {
        var seen = {};
        var out = [];
        function add(name) {
            var base = String(name || '')
                .trim()
                .replace(/\\/g, '/')
                .split('/')
                .pop();
            if (!base || base === 'manifest.json' || base === 'manifest.js' || seen[base]) return;
            seen[base] = true;
            out.push(base);
        }
        if (state && Array.isArray(state.idleBgFiles)) {
            state.idleBgFiles.forEach(add);
            return out;
        }
        try {
            var raw = localStorage.getItem(HALL_BG_STORAGE_KEY);
            if (raw) {
                JSON.parse(raw).forEach(add);
                return out;
            }
        } catch (e) {}
        normalizeBgManifest(window.ALIAS_BG_MANIFEST).forEach(add);
        return out;
    }

    function loadEmbeddedBgManifest() {
        return new Promise(function (resolve) {
            var prev = document.getElementById('alias-bg-manifest-loader');
            if (prev) prev.remove();
            var s = document.createElement('script');
            s.id = 'alias-bg-manifest-loader';
            s.src = 'bg/manifest.js?_=' + Date.now();
            s.onload = function () {
                resolve(normalizeBgManifest(window.ALIAS_BG_MANIFEST));
            };
            s.onerror = function () {
                resolve(normalizeBgManifest(window.ALIAS_BG_MANIFEST));
            };
            document.head.appendChild(s);
        });
    }

    function fetchBgImageList(state) {
        if (state && Array.isArray(state.idleBgFiles)) {
            return Promise.resolve(collectBgImageList(state));
        }
        var local = collectBgImageList(state);
        if (local.length) {
            return Promise.resolve(local);
        }
        return loadEmbeddedBgManifest().then(function (embedded) {
            if (embedded.length) return embedded;
            if (typeof fetch !== 'function') {
                return [];
            }
            return fetch('bg/manifest.json?_=' + Date.now(), { cache: 'no-store' })
                .then(function (r) {
                    if (!r.ok) throw new Error('no manifest');
                    return r.json();
                })
                .then(function (data) {
                    var list = normalizeBgManifest(data);
                    if (list.length) return list;
                    return fetchBgListFromDirectory();
                })
                .catch(function () {
                    return fetchBgListFromDirectory().catch(function () {
                        return [];
                    });
                });
        });
    }

    function verifyBgImageList(list) {
        if (!list || !list.length) return Promise.resolve([]);
        return Promise.all(
            list.map(function (name) {
                return new Promise(function (resolve) {
                    var probe = new Image();
                    var done = false;
                    function finish(ok) {
                        if (done) return;
                        done = true;
                        resolve(ok ? name : '');
                    }
                    probe.onload = function () {
                        finish(true);
                    };
                    probe.onerror = function () {
                        finish(false);
                    };
                    setTimeout(function () {
                        finish(false);
                    }, 2500);
                    probe.src = idleBgAssetUrl(name);
                });
            })
        ).then(function (names) {
            return names.filter(Boolean);
        });
    }

    function loadIdleBackgrounds(onDone, state) {
        var seq = ++idleBgLoadSeq;
        var source = state || lastIdleBgState;
        fetchBgImageList(source)
            .then(function (list) {
                return verifyBgImageList(list);
            })
            .then(function (list) {
                if (seq !== idleBgLoadSeq) return;
                var wanted = readIdleBgChoice(source, list);
                if (wanted === 'none') {
                    idleBgPool = list.slice();
                    applyIdleBgSelection(list, 'none');
                    return;
                }
                if (!list.length) {
                    disableIdleBgMode();
                    return;
                }
                enableIdleBgMode(list, wanted);
            })
            .catch(function () {
                if (seq !== idleBgLoadSeq) return;
                disableIdleBgMode();
            })
            .finally(function () {
                if (seq !== idleBgLoadSeq) return;
                if (typeof onDone === 'function') onDone();
            });
    }

    function showIdleScreen() {
        idleEl.classList.remove('hidden');
        loadIdleBackgrounds(null, lastIdleBgState);
    }

    var bannerStoreLoadRev = -1;

    function persistBannerToStore() {
        var store = window.AliasMediaStore;
        if (!store) return;
        if (cachedGameBannerSrc) {
            Promise.resolve(
                store.setBanner({
                    rev: cachedGameBannerRev,
                    src: cachedGameBannerSrc,
                    name: cachedGameBannerName || ''
                })
            ).catch(function () {});
            return;
        }
        if (!cachedGameBannerRev || !store.clearBanner) return;
        Promise.resolve(store.clearBanner()).catch(function () {});
    }

    function applyCachedBannerIfVisible() {
        if (lastGameBannerPanel === 'game' || lastGameBannerPanel === 'pause') {
            lastGameBannerSrcApplied = '';
            applyGameBannerToDom(lastGameBannerPanel);
        }
    }

    function loadBannerFromStoreOrRequest(rev) {
        if (!rev) {
            cachedGameBannerSrc = '';
            persistBannerToStore();
            applyCachedBannerIfVisible();
            return;
        }
        if (cachedGameBannerSrc && cachedGameBannerRev === rev) return;
        if (bannerStoreLoadRev === rev) {
            requestFullSync();
            return;
        }
        bannerStoreLoadRev = rev;
        var store = window.AliasMediaStore;
        if (!store || typeof store.getBanner !== 'function') {
            requestFullSync();
            return;
        }
        store
            .getBanner()
            .then(function (payload) {
                if (payload && payload.src && (payload.rev || 0) === rev) {
                    cachedGameBannerSrc = payload.src;
                    cachedGameBannerRev = payload.rev || rev;
                    applyCachedBannerIfVisible();
                    return;
                }
                requestFullSync();
            })
            .catch(function () {
                requestFullSync();
            });
    }

    function applyBannerPayload(d) {
        if (!d) return;
        if (
            !d.src &&
            cachedGameBannerSrc &&
            d.rev &&
            d.rev === cachedGameBannerRev
        ) {
            return;
        }
        if (!d.src && !cachedGameBannerSrc && d.rev) {
            cachedGameBannerRev = d.rev || 0;
            loadBannerFromStoreOrRequest(d.rev);
            return;
        }
        cachedGameBannerRev = d.rev || 0;
        cachedGameBannerSrc = d.src || '';
        if (d.name) cachedGameBannerName = d.name;
        persistBannerToStore();
        applyCachedBannerIfVisible();
    }

    function syncGameBannerFromState(state) {
        if (!state) return;
        if (state.gameBannerSrc !== undefined) {
            if (
                !state.gameBannerSrc &&
                cachedGameBannerSrc &&
                state.gameBannerRev &&
                state.gameBannerRev === cachedGameBannerRev
            ) {
                return;
            }
            cachedGameBannerSrc = state.gameBannerSrc || '';
            cachedGameBannerRev = state.gameBannerRev || 0;
            if (state.gameBannerName) cachedGameBannerName = state.gameBannerName;
            persistBannerToStore();
            return;
        }
        if (state.gameBannerRev === undefined) return;
        if (state.gameBannerRev === cachedGameBannerRev && (cachedGameBannerSrc || !state.gameBannerRev)) {
            return;
        }
        cachedGameBannerRev = state.gameBannerRev || 0;
        loadBannerFromStoreOrRequest(cachedGameBannerRev);
    }

    function updateHallBannerHeight() {
        var root = document.getElementById('display-root');
        if (!gameBannerImg || !root || !gameBannerEl || gameBannerEl.classList.contains('hidden')) {
            return;
        }
        requestAnimationFrame(function () {
            var h = Math.round(gameBannerImg.getBoundingClientRect().height);
            if (h <= 0 || h === cachedHallBannerHeightPx) return;
            cachedHallBannerHeightPx = h;
            root.style.setProperty('--hall-banner-height', h + 'px');
        });
    }

    var lastFullSyncRequestAt = 0;
    function requestFullSync() {
        var now = Date.now();
        if (now - lastFullSyncRequestAt < 800) return;
        lastFullSyncRequestAt = now;
        var msg = { type: 'REQUEST_FULL', v: 1, _ts: now };
        if (bc) {
            try {
                bc.postMessage(msg);
            } catch (e) {}
        }
        if (window.opener && !window.opener.closed) {
            try {
                window.opener.postMessage(msg, '*');
            } catch (e2) {}
        }
    }

    function resolveThemeCoverFromState(state) {
        if (!state) return cachedThemeCoverSrc;
        if (state.themeCover !== undefined) {
            cachedThemeCoverSrc =
                state.themeCover && String(state.themeCover).indexOf('data:') === 0
                    ? String(state.themeCover)
                    : '';
            return cachedThemeCoverSrc;
        }
        if (state.themeCoverKeep) {
            /* После перезагрузки зала в LS часто только keep без data: — просим полный sync */
            if (!cachedThemeCoverSrc && (state.themeName || state.phase === 'playing' || state.phase === 'paused')) {
                requestFullSync();
            }
            return cachedThemeCoverSrc;
        }
        return cachedThemeCoverSrc;
    }

    function applyThemeCoverBg(coverSrc, targets) {
        var src = coverSrc && String(coverSrc).indexOf('data:') === 0 ? String(coverSrc) : '';
        var list = Array.isArray(targets) ? targets : [targets];
        var url = src ? "url('" + src.replace(/'/g, '%27') + "')" : '';
        list.forEach(function (el) {
            if (!el) return;
            if (!src) {
                el.classList.add('hidden');
                el.style.backgroundImage = '';
                el.setAttribute('aria-hidden', 'true');
                return;
            }
            el.classList.remove('hidden');
            el.setAttribute('aria-hidden', 'false');
            /* Всегда выставляем url — иначе после clear/hidden фон может не вернуться */
            el.style.backgroundImage = url;
        });
        if (gameEl) gameEl.classList.toggle('display-game--theme-cover', !!src);
        if (pausedEl) pausedEl.classList.toggle('display-paused--theme-cover', !!src);
        var root = document.getElementById('display-root');
        if (root) root.classList.toggle('display-root--theme-cover', !!src);
        lastThemeCoverApplied = src;
    }

    function clearThemeCoverBg() {
        applyThemeCoverBg('', [gameThemeBgEl, pausedThemeBgEl]);
    }

    function applyGameBannerToDom(activePanel) {
        if (!gameBannerEl || !gameBannerImg) return;
        var root = document.getElementById('display-root');
        var has = !!(cachedGameBannerSrc && cachedGameBannerRev);
        var show = has && (activePanel === 'game' || activePanel === 'pause');

        if (!show) {
            if (lastGameBannerPanel === null) return;
            lastGameBannerPanel = null;
            lastGameBannerSrcApplied = '';
            cachedHallBannerHeightPx = 0;
            if (root) {
                root.classList.remove('display-root--hall-banner');
                root.style.removeProperty('--hall-banner-height');
            }
            if (gameEl) gameEl.classList.remove('display-game--has-banner');
            gameBannerEl.classList.add('hidden');
            gameBannerEl.setAttribute('aria-hidden', 'true');
            gameBannerImg.onload = null;
            gameBannerImg.removeAttribute('src');
            return;
        }

        var panelChanged = lastGameBannerPanel !== activePanel;
        var srcChanged = lastGameBannerSrcApplied !== cachedGameBannerSrc;
        var wasHidden = gameBannerEl.classList.contains('hidden');

        if (!panelChanged && !srcChanged && !wasHidden) {
            if (gameEl) gameEl.classList.toggle('display-game--has-banner', activePanel === 'game');
            return;
        }

        lastGameBannerPanel = activePanel;
        lastGameBannerSrcApplied = cachedGameBannerSrc;

        if (root) root.classList.add('display-root--hall-banner');
        if (gameEl) gameEl.classList.toggle('display-game--has-banner', activePanel === 'game');

        gameBannerEl.classList.remove('hidden');
        gameBannerEl.setAttribute('aria-hidden', 'false');

        gameBannerImg.onload = updateHallBannerHeight;
        if (srcChanged || wasHidden || gameBannerImg.getAttribute('src') !== cachedGameBannerSrc) {
            if (srcChanged || wasHidden) cachedHallBannerHeightPx = 0;
            gameBannerImg.src = cachedGameBannerSrc;
        } else {
            updateHallBannerHeight();
        }
    }

    function clearFlashClass() {
        if (!flashEl) return;
        flashEl.classList.remove('flash-correct', 'flash-skip');
    }

    function triggerFlash(kind) {
        if (!flashEl) return;
        clearTimeout(flashTimer);
        clearFlashClass();
        if (kind !== 'correct' && kind !== 'skip') return;
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                if (!flashEl) return;
                if (kind === 'correct') flashEl.classList.add('flash-correct');
                else flashEl.classList.add('flash-skip');
                flashTimer = setTimeout(function () {
                    clearFlashClass();
                }, 480);
            });
        });
    }

    function fillWordTags(container, words, tagClass) {
        if (!container) return;
        container.textContent = '';
        container.classList.remove('display-word-tags--pair');
        (words || []).forEach(function (w) {
            var s = document.createElement('span');
            s.className = 'tag' + (tagClass ? ' ' + tagClass : '');
            s.textContent = w;
            container.appendChild(s);
        });
    }

    function fillPairWordTags(container, legs, listKey, tagClass) {
        if (!container) return;
        container.textContent = '';
        container.classList.add('display-word-tags--pair');
        var list = Array.isArray(legs) ? legs : [];
        if (!list.length) {
            var empty = document.createElement('span');
            empty.className = 'display-pair-words-empty';
            empty.textContent = 'нет';
            container.appendChild(empty);
            return;
        }
        list.forEach(function (leg, idx) {
            var block = document.createElement('div');
            block.className = 'display-pair-words-leg';
            var label = document.createElement('div');
            label.className = 'display-pair-words-label';
            label.textContent = (leg && leg.label) || (idx === 0 ? 'Первый Игрок' : 'Второй Игрок');
            block.appendChild(label);
            var tags = document.createElement('div');
            tags.className = 'display-pair-words-tags';
            var words = leg && Array.isArray(leg[listKey]) ? leg[listKey] : [];
            if (!words.length) {
                var none = document.createElement('span');
                none.className = 'display-pair-words-empty';
                none.textContent = 'нет';
                tags.appendChild(none);
            } else {
                words.forEach(function (w) {
                    var s = document.createElement('span');
                    s.className = 'tag' + (tagClass ? ' ' + tagClass : '');
                    s.textContent = w;
                    tags.appendChild(s);
                });
            }
            block.appendChild(tags);
            container.appendChild(block);
        });
    }

    function fillDftWordTags(container, words, tagClass) {
        if (!container) return;
        container.textContent = '';
        if (!words || !words.length) {
            var empty = document.createElement('span');
            empty.className = 'dft-no-words';
            empty.textContent = tagClass === 'skipped' ? 'Нет неугаданных слов' : 'Нет отгаданных слов';
            container.appendChild(empty);
            return;
        }
        (words || []).forEach(function (w) {
            var s = document.createElement('span');
            s.className = 'dft-tag' + (tagClass ? ' dft-tag--' + tagClass : '');
            s.textContent = w;
            container.appendChild(s);
        });
    }

    function renderFlexibleTurnResults(r) {
        var root = document.getElementById('display-results-flexible-turn');
        if (!root) return;
        root.classList.remove('hidden');
        var pn = document.getElementById('dft-player-name');
        var tn = document.getElementById('dft-team-name');
        var ps = document.getElementById('dft-player-score');
        var ts = document.getElementById('dft-team-score');
        var cc = document.getElementById('dft-correct-count');
        var sc = document.getElementById('dft-skipped-count');
        if (pn) pn.textContent = r.playerName || '—';
        if (tn) tn.textContent = r.teamName || '—';
        if (ps) ps.textContent = r.playerScore != null && r.playerScore !== '' ? String(r.playerScore) : '0';
        if (ts) ts.textContent = r.teamScore != null && r.teamScore !== '' ? String(r.teamScore) : '0';
        var correctN =
            r.correctCount != null && r.correctCount !== ''
                ? String(r.correctCount)
                : String((r.correctWords || []).length);
        var skippedN =
            r.skippedCount != null && r.skippedCount !== ''
                ? String(r.skippedCount)
                : String((r.skippedWords || []).length);
        if (cc) cc.textContent = correctN;
        if (sc) sc.textContent = skippedN;
        fillDftWordTags(document.getElementById('dft-correct-words'), r.correctWords || [], 'correct');
        fillDftWordTags(document.getElementById('dft-skipped-words'), r.skippedWords || [], 'skipped');
    }

    function renderMatchResults(r) {
        var drm = document.getElementById('display-results-match');
        if (!drm) return;
        drm.classList.remove('hidden');
        var t1n = document.getElementById('drm-t1n');
        var t1s = document.getElementById('drm-t1s');
        var t2n = document.getElementById('drm-t2n');
        var t2s = document.getElementById('drm-t2s');
        if (t1n) t1n.textContent = r.team1Name || '';
        if (t1s) t1s.textContent = r.team1Score != null && r.team1Score !== '' ? String(r.team1Score) : '';
        if (t2n) t2n.textContent = r.team2Name || '';
        if (t2s) t2s.textContent = r.team2Score != null && r.team2Score !== '' ? String(r.team2Score) : '';
        var winEl = document.getElementById('drm-winner');
        if (winEl) winEl.textContent = r.winnerLine || '';
        var nw = document.getElementById('drm-next-wrap');
        var nt = document.getElementById('drm-next');
        if (nw && nt) {
            if (r.nextMatchText) {
                nt.textContent = r.nextMatchText;
                nw.classList.remove('hidden');
            } else {
                nw.classList.add('hidden');
            }
        }
        var bd = document.getElementById('drm-breakdown');
        if (!bd) return;
        bd.textContent = '';
        (r.breakdown || []).forEach(function (sec) {
            var secEl = document.createElement('section');
            secEl.className = 'drm-sec';
            var h = document.createElement('h3');
            h.className = 'drm-sec-title';
            h.textContent = sec.teamName || '';
            secEl.appendChild(h);
            (sec.players || []).forEach(function (pl) {
                var card = document.createElement('div');
                card.className = 'drm-player';
                var hd = document.createElement('div');
                hd.className = 'drm-player-h';
                hd.textContent = pl.header || '';
                card.appendChild(hd);
                function addSub(title, words, cls) {
                    var sub = document.createElement('div');
                    sub.className = 'drm-sub';
                    var lt = document.createElement('div');
                    lt.className = 'drm-sub-t';
                    lt.textContent = title + ' (' + (words || []).length + ')';
                    sub.appendChild(lt);
                    var tgc = document.createElement('div');
                    tgc.className = 'display-word-tags drm-tags';
                    sub.appendChild(tgc);
                    fillWordTags(tgc, words || [], cls);
                    card.appendChild(sub);
                }
                addSub('Отгаданные', pl.correctWords, '');
                addSub('Пропущенные', pl.skippedWords, 'skipped');
                secEl.appendChild(card);
            });
            bd.appendChild(secEl);
        });
    }

    function renderCompetitiveResults(r) {
        var root = document.getElementById('display-results-competitive');
        if (!root) return;
        root.classList.remove('hidden');
        var sub = document.getElementById('drc-subtitle');
        if (sub) sub.textContent = r.subtitle || 'Соревновательный режим';
        var list = document.getElementById('drc-list');
        if (!list) return;
        list.textContent = '';
        (r.rows || []).forEach(function (row, idx) {
            var rank = idx + 1;
            var wrap = document.createElement('div');
            var cls = 'drc-row';
            if (rank === 1) cls += ' drc-row-first';
            else if (rank === 2) cls += ' drc-row-second';
            else if (rank === 3) cls += ' drc-row-third';
            wrap.className = cls;

            var rk = document.createElement('div');
            rk.className = 'drc-rank';
            rk.textContent = String(rank);
            if (rank === 1) rk.classList.add('drc-rank-gold');
            else if (rank === 2) rk.classList.add('drc-rank-silver');
            else if (rank === 3) rk.classList.add('drc-rank-bronze');
            else rk.classList.add('drc-rank-num');

            var info = document.createElement('div');
            info.className = 'drc-info';
            var nm = document.createElement('div');
            nm.className = 'drc-name';
            nm.textContent = row.name || '';
            info.appendChild(nm);

            var sc = document.createElement('div');
            sc.className = 'drc-score';
            sc.textContent = row.score != null && row.score !== '' ? String(row.score) : '0';

            wrap.appendChild(rk);
            wrap.appendChild(info);
            wrap.appendChild(sc);
            list.appendChild(wrap);
        });
    }

    function coerceFlexibleSkipCount(value) {
        var n = Math.round(Number(value));
        return Number.isFinite(n) && n > 0 ? n : 0;
    }

    function formatFlexiblePointsSkipped(score, skipped) {
        return Math.round(Number(score) || 0) + ' / ' + coerceFlexibleSkipCount(skipped);
    }

    function appendFlexiblePointsSkipped(parent, score, skipped) {
        var sc = Math.round(Number(score) || 0);
        var sk = coerceFlexibleSkipCount(skipped);
        var wrap = document.createElement('span');
        wrap.className = 'ft-pts-skip';
        wrap.setAttribute('aria-label', sc + ' очки, ' + sk + ' пропущено');
        var pts = document.createElement('span');
        pts.className = 'ft-pts';
        pts.textContent = String(sc);
        var sep = document.createElement('span');
        sep.className = 'ft-pts-sep';
        sep.textContent = ' / ';
        var skEl = document.createElement('span');
        skEl.className = 'ft-sk';
        skEl.textContent = String(sk);
        wrap.appendChild(pts);
        wrap.appendChild(sep);
        wrap.appendChild(skEl);
        parent.appendChild(wrap);
        return wrap;
    }

    function fillFlexiblePointsSkippedLabel(el, tie) {
        if (!el) return el;
        el.textContent = '';
        el.classList.add('ft-stat-lbl-split');
        var pts = document.createElement('span');
        pts.className = 'ft-pts-lbl';
        pts.textContent = tie ? 'очков' : 'очки';
        var sep = document.createElement('span');
        sep.className = 'ft-pts-sep';
        sep.textContent = ' / ';
        var sk = document.createElement('span');
        sk.className = 'ft-sk-lbl';
        sk.textContent = tie ? 'пропусков' : 'пропущено';
        el.appendChild(pts);
        el.appendChild(sep);
        el.appendChild(sk);
        if (tie) {
            var rest = document.createElement('span');
            rest.className = 'ft-sk-lbl-rest';
            rest.textContent = ' у каждого';
            el.appendChild(rest);
        }
        return el;
    }

    function appendPointsSkippedLabel(parent, extraClass, tie) {
        var lbl = document.createElement('span');
        lbl.className = extraClass || 'display-ft-stat-lbl';
        fillFlexiblePointsSkippedLabel(lbl, tie);
        parent.appendChild(lbl);
        return lbl;
    }

    function coerceFlexiblePlace(group) {
        if (!group) return null;
        var names = group.names;
        if (typeof names === 'string' && names) names = [names];
        if (!Array.isArray(names) || !names.length) return null;
        return {
            names: names.map(String),
            score: Math.round(Number(group.score) || 0),
            skipped: coerceFlexibleSkipCount(group.skipped != null ? group.skipped : group.skips)
        };
    }

    function compareFlexibleRoundStanding(a, b) {
        if (b.score !== a.score) return b.score - a.score;
        if (a.skipped !== b.skipped) return a.skipped - b.skipped;
        return a.name.localeCompare(b.name, 'ru');
    }

    function sameFlexibleRoundPlace(a, b) {
        return a.score === b.score && a.skipped === b.skipped;
    }

    function buildPodiumFromScoreRows(rows) {
        var list = (rows || []).map(function (r) {
            var name =
                r && (r.name != null ? r.name : r.team) != null
                    ? String(r.name != null ? r.name : r.team)
                    : '—';
            var raw =
                r && r.score != null
                    ? r.score
                    : r && r.roundTotal != null
                      ? r.roundTotal
                      : 0;
            return {
                name: name,
                score: Math.round(Number(raw) || 0),
                skipped: coerceFlexibleSkipCount(r && (r.skipped != null ? r.skipped : r.skips))
            };
        });
        list.sort(compareFlexibleRoundStanding);
        var groups = [];
        list.forEach(function (r) {
            var last = groups[groups.length - 1];
            if (last && sameFlexibleRoundPlace(last, r)) last.names.push(r.name);
            else groups.push({ score: r.score, skipped: r.skipped, names: [r.name] });
        });
        var first = groups[0] || { names: [], score: 0, skipped: 0 };
        return {
            winners: first.names.slice(),
            winnerScore: first.score,
            winnerSkipped: first.skipped,
            tie: first.names.length > 1,
            second: groups[1]
                ? { names: groups[1].names.slice(), score: groups[1].score, skipped: groups[1].skipped }
                : null,
            third: groups[2]
                ? { names: groups[2].names.slice(), score: groups[2].score, skipped: groups[2].skipped }
                : null,
            teamCount: list.length,
            standings: list
        };
    }

    function normalizeFlexiblePodium(src) {
        if (!src) return null;
        if (Array.isArray(src.winners) && src.winners.length) {
            var standings = Array.isArray(src.standings)
                ? src.standings.map(function (r) {
                      return {
                          name: r && r.name != null ? String(r.name) : '—',
                          score: Math.round(Number(r && r.score) || 0),
                          skipped: coerceFlexibleSkipCount(r && r.skipped)
                      };
                  })
                : [];
            return {
                winners: src.winners.map(String),
                winnerScore: Math.round(Number(src.winnerScore) || 0),
                winnerSkipped: coerceFlexibleSkipCount(src.winnerSkipped),
                tie: src.tie === true || src.winners.length > 1,
                second: coerceFlexiblePlace(src.second),
                third: coerceFlexiblePlace(src.third),
                teamCount: src.teamCount || src.winners.length,
                standings: standings
            };
        }
        if (src.podium) return normalizeFlexiblePodium(src.podium);
        if (src.matchScores && src.matchScores.length) return buildPodiumFromScoreRows(src.matchScores);
        if (src.rows && src.rows.length) return buildPodiumFromScoreRows(src.rows);
        return null;
    }

    function winnerSizeClass(n) {
        if (n <= 1) return 'display-ft-winner--solo';
        if (n <= 4) return 'display-ft-winner--few';
        if (n <= 12) return 'display-ft-winner--many';
        return 'display-ft-winner--lots';
    }

    function applyWinnerBackground() {
        if (!displayFtWinnerWrap || !displayFtWinnerBg) return;
        function paint() {
            if (idleBgEnabled && idleBgShownFile) {
                displayFtWinnerBg.style.backgroundImage =
                    "url('" + idleBgAssetUrl(idleBgShownFile) + "')";
                displayFtWinnerBg.hidden = false;
                displayFtWinnerWrap.classList.add('display-ft-winner-wrap--has-bg');
            } else {
                displayFtWinnerBg.style.backgroundImage = '';
                displayFtWinnerBg.hidden = true;
                displayFtWinnerWrap.classList.remove('display-ft-winner-wrap--has-bg');
            }
        }
        paint();
        loadIdleBackgrounds(paint, lastIdleBgState);
    }

    function ensureHallConfetti() {
        if (!displayFtConfetti || displayFtConfetti.childElementCount) return;
        var colors = [
            '#fde047',
            '#86efac',
            '#f9a8d4',
            '#a5b4fc',
            '#ffffff',
            '#fdba74',
            '#67e8f9',
            '#fca5a5'
        ];
        var i;
        for (i = 0; i < 56; i++) {
            var s = document.createElement('i');
            s.style.left = Math.random() * 100 + '%';
            s.style.background = colors[i % colors.length];
            s.style.animationDelay = (Math.random() * 2.6).toFixed(2) + 's';
            s.style.animationDuration = (2.8 + Math.random() * 2.6).toFixed(2) + 's';
            s.style.setProperty('--dx', (Math.random() * 42 - 21).toFixed(1) + 'vw');
            s.style.setProperty('--rot', (420 + Math.random() * 500).toFixed(0) + 'deg');
            s.style.width = 6 + Math.round(Math.random() * 8) + 'px';
            s.style.height = 8 + Math.round(Math.random() * 12) + 'px';
            if (i % 5 === 0) s.style.borderRadius = '50%';
            displayFtConfetti.appendChild(s);
        }
    }

    function appendPlaceCard(parent, place, group) {
        if (!group || !group.names || !group.names.length) return;
        var card = document.createElement('div');
        card.className = 'display-ft-place display-ft-place--' + place;
        if (group.names.length >= 5) card.classList.add('display-ft-place--crowd');
        var rank = document.createElement('span');
        rank.className = 'display-ft-place-rank';
        rank.textContent = String(place);
        var body = document.createElement('div');
        body.className = 'display-ft-place-body';
        var names = document.createElement('div');
        names.className = 'display-ft-place-names';
        group.names.forEach(function (nm) {
            var n = document.createElement('span');
            n.className = 'display-ft-place-name';
            n.textContent = nm;
            names.appendChild(n);
        });
        var sc = document.createElement('div');
        sc.className = 'display-ft-place-score';
        appendFlexiblePointsSkipped(sc, group.score, group.skipped);
        var sl = document.createElement('div');
        sl.className = 'display-ft-place-stat-lbl';
        fillFlexiblePointsSkippedLabel(sl);
        body.appendChild(names);
        body.appendChild(sc);
        body.appendChild(sl);
        card.appendChild(rank);
        card.appendChild(body);
        parent.appendChild(card);
    }

    function showHallWinnerSlide(src) {
        if (!displayFtWinnerWrap || !displayFtWinnerInner) return;
        var podium = normalizeFlexiblePodium(src);
        if (!podium || !podium.winners.length) {
            displayFtWinnerWrap.classList.add('hidden');
            return;
        }
        displayFtWinnerWrap.classList.remove('hidden');
        displayFtWinnerWrap.dataset.winnerCount = String(podium.winners.length);
        displayFtWinnerWrap.dataset.teamCount = String(podium.teamCount || podium.winners.length);
        displayFtWinnerWrap.classList.toggle('display-ft-winner-wrap--tie', !!podium.tie);
        applyWinnerBackground();
        ensureHallConfetti();

        displayFtWinnerInner.textContent = '';
        var root = document.createElement('div');
        root.className = 'display-ft-winner ' + winnerSizeClass(podium.winners.length);
        if (podium.tie) root.classList.add('display-ft-winner--tie');

        var kicker = document.createElement('p');
        kicker.className = 'display-ft-winner-kicker';
        kicker.textContent = podium.tie ? 'Ничья' : 'Победитель';
        root.appendChild(kicker);

        var names = document.createElement('div');
        names.className = 'display-ft-winner-names';
        podium.winners.forEach(function (nm) {
            var n = document.createElement('div');
            n.className = 'display-ft-winner-name';
            n.textContent = nm;
            names.appendChild(n);
        });
        root.appendChild(names);

        var score = document.createElement('div');
        score.className = 'display-ft-winner-score';
        appendFlexiblePointsSkipped(score, podium.winnerScore, podium.winnerSkipped);
        root.appendChild(score);

        var lbl = document.createElement('p');
        lbl.className = 'display-ft-winner-score-lbl';
        fillFlexiblePointsSkippedLabel(lbl, !!podium.tie);
        root.appendChild(lbl);

        if (podium.second || podium.third) {
            var podiumEl = document.createElement('div');
            podiumEl.className = 'display-ft-podium';
            appendPlaceCard(podiumEl, 2, podium.second);
            appendPlaceCard(podiumEl, 3, podium.third);
            root.appendChild(podiumEl);
        }

        var standingRows = podium.standings && podium.standings.length
            ? podium.standings
            : null;
        if (standingRows && standingRows.length) {
            var standWrap = document.createElement('div');
            standWrap.className = 'display-ft-round-standings';
            applyFtDensity(standWrap, standingRows.length);
            var standLbl = document.createElement('p');
            standLbl.className = 'display-ft-round-standings-lbl';
            standLbl.textContent = 'Счёт раунда';
            var standGrid = document.createElement('div');
            standGrid.className = 'display-ft-round-standings-grid';
            applyFtDensity(standGrid, standingRows.length);
            standingRows.forEach(function (row) {
                var card = document.createElement('div');
                card.className = 'display-ft-score-pill';
                var nm = document.createElement('span');
                nm.className = 'display-ft-score-name';
                nm.textContent = row.name || '';
                var scn = document.createElement('strong');
                scn.className = 'display-ft-score-num';
                appendFlexiblePointsSkipped(scn, row.score, row.skipped);
                card.appendChild(nm);
                card.appendChild(scn);
                appendPointsSkippedLabel(card, 'display-ft-stat-lbl');
                standGrid.appendChild(card);
            });
            standWrap.appendChild(standLbl);
            standWrap.appendChild(standGrid);
            root.appendChild(standWrap);
        }

        displayFtWinnerInner.appendChild(root);
    }

    function renderTournamentHall(twBoard) {
        var kickerEl = displayTournamentWait ? displayTournamentWait.querySelector('.display-tournament-kicker') : null;
        if (kickerEl) {
            var hideKicker =
                twBoard.hallMode === 'flexible-match' || twBoard.hallMode === 'flexible-call';
            kickerEl.classList.toggle('hidden', hideKicker);
            if (!hideKicker) kickerEl.textContent = twBoard.boardTitle || 'Турнир';
        }

        var classicWrap = document.getElementById('display-tw-classic');
        var ftCallWrap = document.getElementById('display-ft-call-wrap');
        var ftMatchWrap = document.getElementById('display-ft-match-wrap');

        if (twBoard.hallMode === 'flexible-call' && twBoard.callTeams && twBoard.callTeams.length) {
            if (classicWrap) classicWrap.classList.add('hidden');
            if (ftMatchWrap) ftMatchWrap.classList.add('hidden');
            if (ftCallWrap) {
                ftCallWrap.classList.remove('hidden');
                var tEl = document.getElementById('display-ft-call-title');
                var sEl = document.getElementById('display-ft-call-sub');
                if (tEl) tEl.textContent = twBoard.roundTitle || 'Раунд';
                if (sEl) sEl.textContent = twBoard.roundSubtitle || '';
                var cards = document.getElementById('display-ft-cards');
                applyFtDensity(ftCallWrap, twBoard.callTeams.length);
                if (cards) {
                    cards.textContent = '';
                    applyFtDensity(cards, twBoard.callTeams.length);
                    twBoard.callTeams.forEach(function (t) {
                        var card = document.createElement('div');
                        card.className = 'display-ft-card';
                        var h = document.createElement('h3');
                        h.className = 'display-ft-card-name';
                        h.textContent = t.name || '';
                        var p = document.createElement('p');
                        p.className = 'display-ft-card-players';
                        p.textContent = t.players || '';
                        card.appendChild(h);
                        card.appendChild(p);
                        cards.appendChild(card);
                    });
                }
            }
            return;
        }

        if (twBoard.hallMode === 'flexible-match') {
            if (classicWrap) classicWrap.classList.add('hidden');
            if (ftCallWrap) ftCallWrap.classList.add('hidden');
            if (twBoard.flexibleRoundComplete) {
                if (ftMatchWrap) ftMatchWrap.classList.add('hidden');
                showHallWinnerSlide(twBoard.podium || { matchScores: twBoard.matchScores });
                return;
            }
            if (ftMatchWrap) {
                ftMatchWrap.classList.remove('hidden');
                var scoresEl = document.getElementById('display-ft-match-scores');
                var matchRows = twBoard.matchScores || [];
                applyFtDensity(ftMatchWrap, matchRows.length);
                if (scoresEl) {
                    scoresEl.textContent = '';
                    applyFtDensity(scoresEl, matchRows.length);
                    matchRows.forEach(function (row, idx) {
                        var pill = document.createElement('div');
                        var isActive =
                            !twBoard.flexibleRoundComplete &&
                            ((typeof twBoard.flexibleNextTeamSlot === 'number' &&
                                twBoard.flexibleNextTeamSlot >= 0 &&
                                idx === twBoard.flexibleNextTeamSlot) ||
                                (twBoard.flexibleNextTeam &&
                                    row.name &&
                                    row.name === twBoard.flexibleNextTeam));
                        pill.className =
                            'display-ft-score-pill' + (isActive ? ' display-ft-score-pill--active' : '');
                        var nm = document.createElement('span');
                        nm.className = 'display-ft-score-name';
                        nm.textContent = row.name || '';
                        var sc = document.createElement('strong');
                        sc.className = 'display-ft-score-num';
                        appendFlexiblePointsSkipped(sc, row.score, row.skipped);
                        pill.appendChild(nm);
                        pill.appendChild(sc);
                        appendPointsSkippedLabel(pill, 'display-ft-stat-lbl');
                        scoresEl.appendChild(pill);
                    });
                }
                var nextEl = document.getElementById('display-ft-match-next');
                if (nextEl) {
                    nextEl.textContent = '';
                    var tn = twBoard.flexibleNextTeam || '';
                    var pn = twBoard.flexibleNextPlayer || '';
                    if (tn || pn) {
                        var stack = document.createElement('div');
                        stack.className = 'display-ft-next-stack';
                        var lead = document.createElement('div');
                        lead.className = 'display-ft-next-lead';
                        lead.textContent = 'Следующий ход';
                        var l1 = document.createElement('div');
                        l1.className = 'display-ft-next-line';
                        l1.textContent = 'Команда: ' + tn;
                        var l2 = document.createElement('div');
                        l2.className = 'display-ft-next-line';
                        l2.textContent = 'Объясняет: ' + pn;
                        stack.appendChild(lead);
                        stack.appendChild(l1);
                        stack.appendChild(l2);
                        nextEl.appendChild(stack);
                    }
                }
            }
            return;
        }

        if (ftCallWrap) ftCallWrap.classList.add('hidden');
        if (ftMatchWrap) ftMatchWrap.classList.add('hidden');
        if (classicWrap) classicWrap.classList.remove('hidden');
        if (displayTwMatch) displayTwMatch.textContent = twBoard.matchInfo || '';
        if (displayTwPlayer) displayTwPlayer.textContent = twBoard.playerInfo || '';
    }

    var lastGongSeqHandled = 0;
    var gongBootstrapped = false;
    var lastPrepSoundSeqHandled = 0;
    var prepSoundBootstrapped = false;

    function postGongAck(seq, played) {
        var msg = { type: 'GONG_ACK', v: 1, seq: Number(seq) || 0, played: !!played, _ts: Date.now() };
        if (bc) {
            try {
                bc.postMessage(msg);
            } catch (e) {}
        }
        if (window.opener && !window.opener.closed) {
            try {
                window.opener.postMessage(msg, '*');
            } catch (e2) {}
        }
    }

    function maybePlayGongFromState(state) {
        if (!state) return;
        var seq = Number(state.gongSeq) || 0;
        if (!gongBootstrapped) {
            gongBootstrapped = true;
            lastGongSeqHandled = seq;
            return;
        }
        if (seq < 1 || seq === lastGongSeqHandled) return;
        lastGongSeqHandled = seq;
        if (state.gongEnabled === false) {
            postGongAck(seq, false);
            return;
        }
        if (!window.AliasGong) {
            postGongAck(seq, false);
            return;
        }
        if (!AliasGong.tryClaim(seq)) {
            postGongAck(seq, true);
            return;
        }
        if (!AliasGong.isUnlocked()) AliasGong.unlock();
        var ok = AliasGong.isUnlocked() && AliasGong.play();
        if (!ok && typeof AliasGong.releaseClaim === 'function') AliasGong.releaseClaim(seq);
        postGongAck(seq, ok);
    }

    function postPrepSoundAck(seq, played) {
        var msg = { type: 'PREP_SOUND_ACK', v: 1, seq: Number(seq) || 0, played: !!played, _ts: Date.now() };
        if (bc) {
            try {
                bc.postMessage(msg);
            } catch (e) {}
        }
        if (window.opener && !window.opener.closed) {
            try {
                window.opener.postMessage(msg, '*');
            } catch (e2) {}
        }
    }

    function maybePlayPrepSoundFromState(state) {
        if (!state) return;
        var seq = Number(state.prepSoundSeq) || 0;
        if (!prepSoundBootstrapped) {
            prepSoundBootstrapped = true;
            lastPrepSoundSeqHandled = seq;
            return;
        }
        if (seq < 1 || seq === lastPrepSoundSeqHandled) return;
        lastPrepSoundSeqHandled = seq;
        if (state.gongEnabled === false) {
            postPrepSoundAck(seq, false);
            return;
        }
        if (!window.AliasGong || typeof AliasGong.playPrepCue !== 'function' || typeof AliasGong.tryClaimPrep !== 'function') {
            postPrepSoundAck(seq, false);
            return;
        }
        if (!AliasGong.tryClaimPrep(seq)) {
            postPrepSoundAck(seq, true);
            return;
        }
        if (!AliasGong.isUnlocked()) AliasGong.unlock();
        var ok = AliasGong.isUnlocked() && AliasGong.playPrepCue(state.prepSoundKind);
        if (!ok && typeof AliasGong.releasePrepClaim === 'function') AliasGong.releasePrepClaim(seq);
        postPrepSoundAck(seq, ok);
    }

    function setViews(state) {
        lastIdleBgState = state || null;
        if (state && state.idleBgChoice) {
            try {
                localStorage.setItem(HALL_BG_CHOICE_KEY, String(state.idleBgChoice));
            } catch (e) {}
            if (String(state.idleBgChoice) === 'none') {
                idleBgEnabled = false;
                hideIdleBgVisual();
            }
        }
        syncGameBannerFromState(state);
        maybePlayPrepSoundFromState(state);
        maybePlayGongFromState(state);
        var phase = state.phase || 'idle';
        var screenId = state.screenId || '';

        idleEl.classList.add('hidden');
        prepEl.classList.add('hidden');
        if (pairSwapEl) pairSwapEl.classList.add('hidden');
        if (themePickerEl) themePickerEl.classList.add('hidden');
        gameEl.classList.add('hidden');
        pausedEl.classList.add('hidden');
        if (resultsEl) resultsEl.classList.add('hidden');
        if (displayTournamentWait) displayTournamentWait.classList.add('hidden');
        if (displayFtWinnerWrap) displayFtWinnerWrap.classList.add('hidden');

        if (phase === 'theme-picker') {
            clearThemeCoverBg();
            if (hallDock) {
                hallDock.classList.remove('display-hall-scoreboard--flex-cards');
                hallDock.classList.add('hidden');
                hallDock.textContent = '';
            }
            if (themePickerEl) {
                themePickerEl.classList.remove('hidden');
                var tp = state.themePicker || {};
                if (themePickerTitleEl) themePickerTitleEl.textContent = tp.title || 'Выберите тему';
                if (themePickerLeadEl) {
                    themePickerLeadEl.textContent = tp.lead || 'Ведущий выбирает тему на своём экране';
                }
                if (themePickerListEl) {
                    var themes = Array.isArray(tp.themes) ? tp.themes : [];
                    if (!themes.length) {
                        themePickerListEl.innerHTML =
                            '<p class="display-theme-picker-empty">Темы ещё не загружены</p>';
                    } else {
                        themePickerListEl.innerHTML = themes
                            .map(function (t) {
                                var rem = t && t.remaining != null ? t.remaining : 0;
                                var cover = t && t.cover ? String(t.cover) : '';
                                var hasCover = cover.indexOf('data:') === 0;
                                var style = hasCover
                                    ? ' style="background-image:url(\'' + cover.replace(/'/g, '%27') + '\')"'
                                    : '';
                                var cls =
                                    'display-theme-card' +
                                    (hasCover ? ' display-theme-card--has-cover' : '') +
                                    (rem <= 0 ? ' display-theme-card--depleted' : '');
                                return (
                                    '<div class="' +
                                    cls +
                                    '"' +
                                    style +
                                    '>' +
                                    '<span class="display-theme-card-shade" aria-hidden="true"></span>' +
                                    '<span class="display-theme-card-body">' +
                                    '<span class="display-theme-card-name"></span>' +
                                    '</span></div>'
                                );
                            })
                            .join('');
                        var cards = themePickerListEl.querySelectorAll('.display-theme-card');
                        themes.forEach(function (t, i) {
                            var card = cards[i];
                            if (!card) return;
                            var nameEl = card.querySelector('.display-theme-card-name');
                            if (nameEl) nameEl.textContent = t && t.name ? String(t.name) : 'Тема';
                        });
                    }
                }
            }
            applyGameBannerToDom(null);
            return;
        }

        if (phase === 'prep') {
            clearThemeCoverBg();
            if (hallDock) {
                hallDock.classList.remove('display-hall-scoreboard--flex-cards');
                hallDock.classList.add('hidden');
                hallDock.textContent = '';
            }
            prepEl.classList.remove('hidden');
            if (prepLabelEl) prepLabelEl.textContent = state.prepTitle || 'Подготовка';
            var prepNameText = state.prepName || '';
            if (state.themeName) {
                prepNameText = prepNameText
                    ? prepNameText + ' · Тема: ' + state.themeName
                    : 'Тема: ' + state.themeName;
            }
            prepNameEl.textContent = prepNameText;
            var countText = state.prepCountdown || '';
            prepCountEl.textContent = countText;
            prepCountEl.classList.toggle(
                'display-prep-count--phrase',
                !!countText && !/^\d{1,3}$/.test(String(countText))
            );
            applyGameBannerToDom(null);
            return;
        }

        if (phase === 'pair-swap') {
            clearThemeCoverBg();
            if (hallDock) {
                hallDock.classList.remove('display-hall-scoreboard--flex-cards');
                hallDock.classList.add('hidden');
                hallDock.textContent = '';
            }
            if (pairSwapEl) {
                pairSwapEl.classList.remove('hidden');
                var ps = state.pairSwap || {};
                if (pairSwapPlayerEl) {
                    pairSwapPlayerEl.textContent = ps.nextPlayerLabel || 'Следующий игрок';
                }
                var scoreLbl = document.getElementById('display-pair-swap-score-lbl');
                if (scoreLbl) {
                    scoreLbl.textContent = ps.finishedLabel
                        ? 'Счёт · ' + ps.finishedLabel
                        : 'Счёт игрока';
                }
                if (pairSwapHintEl) {
                    var waitWho = ps.nextPlayerLabel || 'следующего игрока';
                    pairSwapHintEl.textContent = state.themeName
                        ? 'Тема: ' + state.themeName + ' · ожидание готовности: ' + waitWho
                        : 'Ожидание готовности: ' + waitWho;
                }
                var correct = ps.leg1Correct != null ? ps.leg1Correct : 0;
                var skipped = ps.leg1Skipped != null ? ps.leg1Skipped : 0;
                var score = ps.leg1Score != null ? ps.leg1Score : 0;
                if (pairSwapScoreNumEl) pairSwapScoreNumEl.textContent = String(score);
                if (pairSwapCorrectNEl) pairSwapCorrectNEl.textContent = String(correct);
                if (pairSwapSkippedNEl) pairSwapSkippedNEl.textContent = String(skipped);
                fillWordTags(pairSwapCorrectEl, ps.correctWords || [], '');
                fillWordTags(pairSwapSkippedEl, ps.skippedWords || [], 'skipped');
            }
            applyGameBannerToDom(null);
            return;
        }

        var twBoard = state.tournamentBoard;
        var canClassic = twBoard && (twBoard.matchInfo || twBoard.playerInfo);
        var canFtCall = twBoard && twBoard.hallMode === 'flexible-call' && twBoard.callTeams && twBoard.callTeams.length;
        var canFtMatch = twBoard && twBoard.hallMode === 'flexible-match';
        var showTournament =
            displayTournamentWait &&
            twBoard &&
            (phase === 'tournament-wait' ||
                phase === 'flexible-call' ||
                screenId === 'tournament-match' ||
                screenId === 'flexible-tournament-call' ||
                screenId === 'flexible-tournament-match') &&
            (canClassic || canFtCall || canFtMatch);

        var showFtWinnerFromMatch =
            displayFtWinnerWrap &&
            twBoard &&
            twBoard.hallMode === 'flexible-match' &&
            twBoard.flexibleRoundComplete &&
            (phase === 'tournament-wait' || screenId === 'flexible-tournament-match');
        if (showFtWinnerFromMatch) {
            clearThemeCoverBg();
            if (hallDock) {
                hallDock.classList.remove('display-hall-scoreboard--flex-cards');
                hallDock.classList.add('hidden');
                hallDock.textContent = '';
            }
            showHallWinnerSlide(twBoard.podium || { matchScores: twBoard.matchScores });
            applyGameBannerToDom(null);
            return;
        }

        if (showTournament) {
            clearThemeCoverBg();
            if (hallDock) {
                hallDock.classList.remove('display-hall-scoreboard--flex-cards');
                hallDock.classList.add('hidden');
                hallDock.textContent = '';
            }
            displayTournamentWait.classList.remove('hidden');
            renderTournamentHall(twBoard);
            applyGameBannerToDom(null);
            return;
        }

        if (phase === 'paused' || screenId === 'pause-screen') {
            if (hallDock) {
                hallDock.classList.remove('display-hall-scoreboard--flex-cards');
                hallDock.classList.add('hidden');
                hallDock.textContent = '';
            }
            var pausedTextEl = document.getElementById('display-paused-text');
            if (pausedTextEl) {
                pausedTextEl.textContent =
                    state.awaitingCustomWordPack
                        ? 'Пауза · на экране ведущего загрузите новый пакет слов'
                        : 'Пауза';
            }
            pausedEl.classList.remove('hidden');
            applyThemeCoverBg(resolveThemeCoverFromState(state), [pausedThemeBgEl, gameThemeBgEl]);
            applyGameBannerToDom('pause');
            return;
        }

        if (phase === 'playing' || phase === 'lobby' || phase === 'final-word') {
            gameEl.classList.remove('hidden');
            applyThemeCoverBg(resolveThemeCoverFromState(state), [gameThemeBgEl, pausedThemeBgEl]);
            applyGameBannerToDom('game');
            gameEl.classList.toggle('display-game--final-word', phase === 'final-word');
            if (state.word) {
                wordEl.textContent = state.word;
            } else if (phase === 'lobby') {
                wordEl.textContent = '—';
            } else {
                wordEl.textContent = '';
            }
            timerEl.textContent = String(state.timeRemaining != null ? state.timeRemaining : '');
            var p = typeof state.progress === 'number' ? state.progress : 100;
            if (progressFill) {
                progressFill.style.width = Math.max(0, Math.min(100, p)) + '%';
                progressFill.style.removeProperty('background');
            }
            var warn =
                phase === 'final-word' ||
                (state.timeRemaining != null && state.timeRemaining <= 10);
            timerEl.classList.toggle('warn', warn);
            if (timerRow) timerRow.classList.toggle('warn', warn);
            var compBn = document.getElementById('display-comp-banner');
            if (compBn) {
                var ch = state.competitiveHall;
                if (ch && ch.players && ch.players.length) {
                    compBn.classList.remove('hidden');
                    var nm = ch.currentPlayerName || '';
                    var lines = [];
                    if (phase === 'lobby') {
                        lines.push(nm ? 'Сейчас очередь: ' + nm : 'Соревновательный режим');
                    } else {
                        lines.push(nm ? 'Играет: ' + nm : 'Соревновательный раунд');
                    }
                    var scoreLine = ch.players
                        .map(function (pl) {
                            return (pl.name || '') + ' — ' + (pl.score != null ? pl.score : '0');
                        })
                        .join('     ');
                    if (scoreLine) {
                        lines.push(scoreLine);
                    }
                    compBn.textContent = lines.join('\n');
                } else {
                    compBn.classList.add('hidden');
                }
            }
            var flexBn = document.getElementById('display-flexible-banner');
            if (flexBn) {
                var fex = state.flexibleExplainer;
                if (fex && fex.teamName && fex.playerName) {
                    flexBn.classList.remove('hidden');
                    flexBn.textContent = fex.playerName + ' объясняет · команда «' + fex.teamName + '»';
                } else {
                    flexBn.classList.add('hidden');
                    flexBn.textContent = '';
                }
            }
            if (themeBannerEl) {
                if (state.themeName) {
                    themeBannerEl.classList.remove('hidden');
                    themeBannerEl.textContent = 'Тема: ' + state.themeName;
                } else {
                    themeBannerEl.classList.add('hidden');
                    themeBannerEl.textContent = '';
                }
            }
            if (pairBannerEl) {
                pairBannerEl.classList.add('hidden');
                pairBannerEl.textContent = '';
            }
            if (phase === 'lobby') {
                metaEl.className = 'display-meta';
                metaEl.textContent = 'Ожидание начала раунда';
            } else {
                var hsbPlay = state.hallScoreboard;
                var flexHall = hsbPlay && hsbPlay.mode === 'flexible';
                var scVal = state.score != null ? state.score : 0;
                var scStr = String(Math.round(scVal));
                var skipInner = '';
                if (state.skipsRemaining != null && state.maxSkipsAllowed != null) {
                    var rem = state.skipsRemaining;
                    var maxSk = state.maxSkipsAllowed;
                    var usedSk = Math.max(0, maxSk - rem);
                    var skipsDepleted = maxSk > 0 && rem <= 0;
                    skipInner =
                        '<div class="display-meta-chip display-meta-chip--skips' +
                        (skipsDepleted ? ' display-meta-chip--skips-depleted' : '') +
                        '" role="status">' +
                        '<span class="display-meta-chip-lbl">Пропуски</span>' +
                        '<span class="display-meta-chip-val">' +
                        String(usedSk) +
                        '<span class="display-meta-chip-max">/' +
                        String(maxSk) +
                        '</span></span></div>';
                }
                var scoreChip =
                    '<div class="display-meta-chip display-meta-chip--score" role="status">' +
                    '<span class="display-meta-chip-lbl">Очки</span>' +
                    '<span class="display-meta-chip-val">' +
                    scStr +
                    '</span></div>';
                if (flexHall) {
                    metaEl.className = 'display-meta display-meta--hud';
                    metaEl.innerHTML =
                        '<div class="display-meta-bar">' + scoreChip + skipInner + '</div>';
                } else {
                    var correctN = state.correctCount != null ? state.correctCount : 0;
                    var skippedN = state.skippedCount != null ? state.skippedCount : 0;
                    var pgHud = state.pairGame;
                    var playerChip = '';
                    if (pgHud && (pgHud.leg || pgHud.playerLabel)) {
                        var playerNum =
                            pgHud.leg != null
                                ? String(pgHud.leg)
                                : /второй/i.test(String(pgHud.playerLabel || ''))
                                  ? '2'
                                  : '1';
                        playerChip =
                            '<div class="display-meta-chip display-meta-chip--player" role="status">' +
                            '<span class="display-meta-chip-lbl">Игрок</span>' +
                            '<span class="display-meta-chip-val">' +
                            playerNum +
                            '</span></div>';
                    }
                    var correctChip =
                        '<div class="display-meta-chip display-meta-chip--correct" role="status">' +
                        '<span class="display-meta-chip-lbl">Угадано</span>' +
                        '<span class="display-meta-chip-val">' +
                        String(correctN) +
                        '</span></div>';
                    var skippedVal = String(skippedN);
                    var skippedDepleted = false;
                    if (pgHud && state.maxSkipsAllowed != null && state.maxSkipsAllowed > 0) {
                        var maxSkPair = state.maxSkipsAllowed;
                        var usedPair =
                            state.skipsRemaining != null
                                ? Math.max(0, maxSkPair - state.skipsRemaining)
                                : skippedN;
                        skippedVal =
                            String(usedPair) +
                            '<span class="display-meta-chip-max">/' +
                            String(maxSkPair) +
                            '</span>';
                        skippedDepleted = state.skipsRemaining != null && state.skipsRemaining <= 0;
                    }
                    var skippedChip =
                        '<div class="display-meta-chip display-meta-chip--skipped' +
                        (skippedDepleted ? ' display-meta-chip--skips-depleted' : '') +
                        '" role="status">' +
                        '<span class="display-meta-chip-lbl">Пропущено</span>' +
                        '<span class="display-meta-chip-val">' +
                        skippedVal +
                        '</span></div>';
                    metaEl.className = 'display-meta display-meta--hud';
                    metaEl.innerHTML =
                        '<div class="display-meta-bar">' +
                        playerChip +
                        correctChip +
                        skippedChip +
                        '</div>';
                }
            }
            if (hallDock) {
                var hsb = state.hallScoreboard;
                if (hsb && hsb.rows && hsb.rows.length) {
                    hallDock.classList.remove('hidden');
                    hallDock.textContent = '';
                    if (hsb.mode === 'flexible') {
                        hallDock.classList.add('display-hall-scoreboard--flex-cards');
                        applyFtDensity(hallDock, hsb.rows.length);
                        if (gameEl) applyFtDensity(gameEl, hsb.rows.length);
                    } else {
                        hallDock.classList.remove('display-hall-scoreboard--flex-cards');
                        clearFtDensity(hallDock);
                        if (gameEl) clearFtDensity(gameEl);
                    }
                    hsb.rows.forEach(function (row, idx) {
                        var pill;
                        if (hsb.mode === 'flexible') {
                            pill = document.createElement('div');
                            pill.className = 'display-hall-ft-card';
                            var nm = document.createElement('span');
                            nm.className = 'display-hall-ft-card-name';
                            nm.textContent = row.name || '';
                            var sc = document.createElement('strong');
                            sc.className = 'display-hall-ft-card-score';
                            appendFlexiblePointsSkipped(sc, row.score, row.skipped);
                            pill.appendChild(nm);
                            pill.appendChild(sc);
                            appendPointsSkippedLabel(pill, 'display-hall-ft-card-stat-lbl');
                        } else {
                            pill = document.createElement('span');
                            pill.className = 'display-hall-pill';
                            var nm = document.createElement('span');
                            nm.className = 'display-hall-pill-name';
                            nm.textContent = row.name || '';
                            var sc = document.createElement('strong');
                            sc.className = 'display-hall-pill-score';
                            sc.textContent = row.score != null ? String(row.score) : '0';
                            pill.appendChild(nm);
                            pill.appendChild(document.createTextNode(' '));
                            pill.appendChild(sc);
                        }
                        hallDock.appendChild(pill);
                        if (hsb.mode === 'tournament' && idx === 0 && hsb.rows.length > 1) {
                            var vs = document.createElement('span');
                            vs.className = 'display-hall-vs';
                            vs.textContent = '—';
                            hallDock.appendChild(vs);
                        }
                    });
                } else {
                    hallDock.classList.remove('display-hall-scoreboard--flex-cards');
                    hallDock.classList.add('hidden');
                    hallDock.textContent = '';
                    clearFtDensity(hallDock);
                    if (gameEl) clearFtDensity(gameEl);
                }
            }
            return;
        }

        if (phase === 'results' && state.results && (resultsEl || displayFtWinnerWrap)) {
            if (hallDock) {
                hallDock.classList.remove('display-hall-scoreboard--flex-cards');
                hallDock.classList.add('hidden');
                hallDock.textContent = '';
            }
            var r = state.results;
            if (r.variant === 'flexible-round') {
                if (resultsEl) {
                    resultsEl.classList.add('hidden');
                    resultsEl.classList.remove('display-results--flexible-round');
                }
                showHallWinnerSlide(r);
                clearThemeCoverBg();
                applyGameBannerToDom(null);
                return;
            }
            if (!resultsEl) {
                showIdleScreen();
                applyGameBannerToDom(null);
                return;
            }
            resultsEl.classList.remove('hidden');
            resultsEl.classList.remove('display-results--flexible-round');
            resultsEl.classList.toggle('display-results--flexible-turn', r.variant === 'flexible-turn');
            resultsTitle.textContent = r.title || 'Результаты';

            var drmEl = document.getElementById('display-results-match');
            if (drmEl) drmEl.classList.add('hidden');
            var drcEl = document.getElementById('display-results-competitive');
            if (drcEl) drcEl.classList.add('hidden');
            var dftEl = document.getElementById('display-results-flexible-turn');
            if (dftEl) dftEl.classList.add('hidden');
            resultsRound.classList.add('hidden');
            resultsGeneric.classList.add('hidden');

            if (r.variant === 'round' || r.variant === 'pair-round') {
                resultsRound.classList.remove('hidden');
                var cardsClassic = document.getElementById('display-results-cards-classic');
                var cardsPair = document.getElementById('display-results-cards-pair');
                if (r.variant === 'pair-round') {
                    if (cardsClassic) cardsClassic.classList.add('hidden');
                    if (cardsPair) cardsPair.classList.remove('hidden');
                    var legs = Array.isArray(r.pairLegs) ? r.pairLegs : [];
                    var p1 = legs[0] || {};
                    var p2 = legs[1] || {};
                    var p1Num = document.getElementById('dr-pair-p1');
                    var p2Num = document.getElementById('dr-pair-p2');
                    var p1Lbl = document.getElementById('dr-pair-p1-lbl');
                    var p2Lbl = document.getElementById('dr-pair-p2-lbl');
                    var totalNum = document.getElementById('dr-pair-total');
                    if (p1Num) p1Num.textContent = String(p1.score != null ? p1.score : 0);
                    if (p2Num) p2Num.textContent = String(p2.score != null ? p2.score : 0);
                    if (p1Lbl) p1Lbl.textContent = p1.label || 'Первый Игрок';
                    if (p2Lbl) p2Lbl.textContent = p2.label || 'Второй Игрок';
                    if (totalNum) {
                        totalNum.textContent =
                            r.finalScore != null
                                ? String(r.finalScore)
                                : String((Number(p1.score) || 0) + (Number(p2.score) || 0));
                    }
                    var pairMetaParts = [];
                    if (r.category) pairMetaParts.push('Категория: ' + r.category);
                    resultsMeta.textContent = pairMetaParts.join(' · ');
                } else {
                    if (cardsClassic) cardsClassic.classList.remove('hidden');
                    if (cardsPair) cardsPair.classList.add('hidden');
                    drFinal.textContent = r.finalScore != null ? String(r.finalScore) : '0';
                    drCorrectN.textContent = r.correct != null ? String(r.correct) : '0';
                    drSkippedN.textContent = r.skipped != null ? String(r.skipped) : '0';
                    var metaParts = [];
                    if (r.duration) metaParts.push('Время: ' + r.duration);
                    if (r.category) metaParts.push('Категория: ' + r.category);
                    resultsMeta.textContent = metaParts.join(' · ');
                }
                if (r.variant === 'pair-round' && r.pairLegs && r.pairLegs.length) {
                    fillPairWordTags(drCorrect, r.pairLegs, 'correctWords', '');
                    fillPairWordTags(drSkipped, r.pairLegs, 'skippedWords', 'skipped');
                } else {
                    fillWordTags(drCorrect, r.correctWords, '');
                    fillWordTags(drSkipped, r.skippedWords, 'skipped');
                }
            } else if (r.variant === 'match') {
                renderMatchResults(r);
            } else if (r.variant === 'competitive') {
                renderCompetitiveResults(r);
            } else if (r.variant === 'flexible-turn') {
                renderFlexibleTurnResults(r);
            } else {
                resultsGeneric.classList.remove('hidden');
                resultsBody.textContent = r.body || '';
            }
            clearThemeCoverBg();
            applyGameBannerToDom(null);
            return;
        }

        if (hallDock) {
            hallDock.classList.remove('display-hall-scoreboard--flex-cards');
            hallDock.classList.add('hidden');
            hallDock.textContent = '';
        }

        clearThemeCoverBg();
        showIdleScreen();
        applyGameBannerToDom(null);
    }

    var LS_KEY = 'alias-standalone-sync-v1';
    var lastSeq = 0;
    var lastAppliedTs = 0;
    var lastSession = 0;

    function applyIncoming(d) {
        if (d && d.type === 'BANNER') {
            applyBannerPayload(d);
            return;
        }
        if (!d || d.type !== 'STATE' || !d.state) return;
        if (typeof d._session === 'number') {
            if (lastSession && d._session < lastSession) return;
            if (d._session !== lastSession) {
                lastSession = d._session;
                lastSeq = 0;
                lastAppliedTs = 0;
                gongBootstrapped = false;
                prepSoundBootstrapped = false;
            }
        } else if (lastSession) {
            return;
        }
        if (typeof d._seq === 'number') {
            if (d._seq <= lastSeq) return;
            lastSeq = d._seq;
        } else {
            var ts = typeof d._ts === 'number' ? d._ts : 0;
            if (ts && ts <= lastAppliedTs) return;
            if (ts) lastAppliedTs = ts;
            else lastAppliedTs++;
        }
        if (d.flash) triggerFlash(d.flash);
        try {
            setViews(d.state);
        } catch (e) {
            try {
                showIdleScreen();
            } catch (e2) {}
        }
    }

    if (bc) {
        bc.addEventListener('message', function (ev) {
            applyIncoming(ev.data);
        });
    }

    window.addEventListener('storage', function (ev) {
        if (ev.key !== LS_KEY || !ev.newValue) return;
        try {
            applyIncoming(JSON.parse(ev.newValue));
        } catch (e) {}
    });

    window.addEventListener('message', function (ev) {
        if (!ev.data) return;
        if (window.opener && ev.source && ev.source !== window.opener) return;
        if (ev.data.type === 'BANNER' || ev.data.type === 'STATE') applyIncoming(ev.data);
    });

    setInterval(function () {
        try {
            var raw = localStorage.getItem(LS_KEY);
            if (!raw) return;
            var d = JSON.parse(raw);
            applyIncoming(d);
        } catch (e) {}
    }, 200);

    try {
        var raw0 = localStorage.getItem(LS_KEY);
        if (raw0) applyIncoming(JSON.parse(raw0));
    } catch (e) {}

    /* На старте всегда просим полный кадр (обложка темы не ужимается в LS keep) */
    requestFullSync();
    setTimeout(requestFullSync, 300);

    loadIdleBackgrounds();
    if (window.AliasMediaStore && typeof window.AliasMediaStore.getBanner === 'function') {
        window.AliasMediaStore.getBanner()
            .then(function (payload) {
                if (!payload || !payload.src) return;
                if (cachedGameBannerSrc) return;
                cachedGameBannerSrc = payload.src;
                cachedGameBannerRev = payload.rev || 0;
                applyCachedBannerIfVisible();
            })
            .catch(function () {});
    }

    if (window.AliasGong && typeof AliasGong.bindUnlockOnGesture === 'function') {
        AliasGong.bindUnlockOnGesture(document);
    }

    window.addEventListener('beforeunload', function () {
        if (bc) try { bc.close(); } catch (e) {}
    });
})();
