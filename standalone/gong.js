/**
 * Офлайн-звуки раунда Alias (Web Audio, без внешних файлов):
 * отсчёты подготовки 3 → 2 → 1, стартовый сигнал и гонг окончания времени.
 * Работает с http:// и file:// после жеста пользователя.
 */
(function (global) {
    var ctx = null;
    var unlocked = false;
    var CLAIM_KEY = 'alias-standalone-gong-claim-v1';
    var PREP_CLAIM_KEY = 'alias-standalone-prep-claim-v1';
    var PREP_COUNT_FREQUENCIES = {
        '3': 523.25,
        '2': 659.25,
        '1': 783.99
    };

    function getCtx() {
        if (ctx) return ctx;
        var AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return null;
        try {
            ctx = new AC();
        } catch (e) {
            ctx = null;
        }
        return ctx;
    }

    function unlock() {
        var c = getCtx();
        if (!c) return false;
        var done = function () {
            unlocked = c.state === 'running';
        };
        if (c.state === 'suspended') {
            try {
                var p = c.resume();
                if (p && typeof p.then === 'function') p.then(done).catch(done);
                else done();
            } catch (e) {
                done();
            }
        } else {
            done();
        }
        // Тихий «щелчок», чтобы браузер принял жест как разблокировку звука
        try {
            var osc = c.createOscillator();
            var gain = c.createGain();
            gain.gain.value = 0.00001;
            osc.connect(gain);
            gain.connect(c.destination);
            osc.start();
            osc.stop(c.currentTime + 0.01);
        } catch (e2) {}
        return unlocked || c.state === 'running';
    }

    function isUnlocked() {
        var c = getCtx();
        return !!(unlocked && c && c.state === 'running');
    }

    function play() {
        var c = getCtx();
        if (!c) return false;
        if (c.state === 'suspended') {
            try {
                c.resume();
            } catch (e) {}
        }
        if (c.state !== 'running') return false;
        try {
            var now = c.currentTime;
            var master = c.createGain();
            master.gain.setValueAtTime(0.0001, now);
            master.gain.exponentialRampToValueAtTime(0.7, now + 0.015);
            master.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);
            master.connect(c.destination);

            var partials = [
                { f: 98, type: 'sine', amp: 0.55, decay: 2.6 },
                { f: 196, type: 'sine', amp: 0.4, decay: 2.2 },
                { f: 294, type: 'triangle', amp: 0.22, decay: 1.8 },
                { f: 392, type: 'sine', amp: 0.18, decay: 1.5 },
                { f: 490, type: 'triangle', amp: 0.1, decay: 1.1 }
            ];
            for (var i = 0; i < partials.length; i++) {
                var p = partials[i];
                var osc = c.createOscillator();
                var g = c.createGain();
                osc.type = p.type;
                osc.frequency.setValueAtTime(p.f, now);
                osc.frequency.exponentialRampToValueAtTime(p.f * 0.97, now + p.decay);
                g.gain.setValueAtTime(0.0001, now);
                g.gain.exponentialRampToValueAtTime(p.amp, now + 0.02);
                g.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);
                osc.connect(g);
                g.connect(master);
                osc.start(now);
                osc.stop(now + p.decay + 0.05);
            }
            unlocked = true;
            return true;
        } catch (err) {
            return false;
        }
    }

    /** Короткий тон с мягкой атакой и затуханием для звуковых отсчётов подготовки. */
    function scheduleBeep(c, start, frequency, type, amplitude, attack, duration) {
        var osc = c.createOscillator();
        var gain = c.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(amplitude, start + attack);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(start);
        osc.stop(start + duration + 0.04);
    }

    /**
     * Сигнал подготовки: '3', '2', '1' — восходящие отсчёты,
     * 'go' — более длинный стартовый аккорд в момент начала раунда.
     */
    function playPrepCue(cue) {
        var c = getCtx();
        if (!c) return false;
        if (c.state === 'suspended') {
            try {
                c.resume();
            } catch (e) {}
        }
        if (c.state !== 'running') return false;
        try {
            var now = c.currentTime + 0.006;
            var key = String(cue == null ? '' : cue);
            if (key === 'go' || key === 'start') {
                scheduleBeep(c, now, 1046.5, 'sine', 0.21, 0.008, 0.5);
                scheduleBeep(c, now + 0.012, 1318.51, 'sine', 0.08, 0.008, 0.44);
                scheduleBeep(c, now + 0.024, 1567.98, 'sine', 0.045, 0.008, 0.38);
            } else {
                var frequency = PREP_COUNT_FREQUENCIES[key] || 659.25;
                scheduleBeep(c, now, frequency, 'triangle', 0.17, 0.006, 0.2);
                scheduleBeep(c, now, frequency * 2, 'sine', 0.055, 0.005, 0.25);
            }
            unlocked = true;
            return true;
        } catch (err) {
            return false;
        }
    }

    function tryClaimWithKey(key, seq) {
        var n = Number(seq) || 0;
        if (n < 1) return false;
        try {
            var now = Date.now();
            var existing = localStorage.getItem(key);
            if (existing) {
                var prev = JSON.parse(existing);
                // Прежняя метка того же сигнала не должна глушить звук после перезагрузки ведущего.
                if (prev && Number(prev.seq) === n && now - Number(prev.at || 0) < 3000) return false;
            }
            var token = String(now) + '-' + Math.random().toString(36).slice(2);
            localStorage.setItem(key, JSON.stringify({ seq: n, token: token, at: now }));
            var check = JSON.parse(localStorage.getItem(key) || '{}');
            return check && check.token === token;
        } catch (e) {
            return true;
        }
    }

    function releaseClaimWithKey(key, seq) {
        var n = Number(seq) || 0;
        if (n < 1) return;
        try {
            var existing = localStorage.getItem(key);
            if (!existing) return;
            var prev = JSON.parse(existing);
            if (prev && Number(prev.seq) === n) localStorage.removeItem(key);
        } catch (e) {}
    }

    function tryClaim(seq) {
        return tryClaimWithKey(CLAIM_KEY, seq);
    }

    function tryClaimPrep(seq) {
        return tryClaimWithKey(PREP_CLAIM_KEY, seq);
    }

    function releaseClaim(seq) {
        releaseClaimWithKey(CLAIM_KEY, seq);
    }

    function releasePrepClaim(seq) {
        releaseClaimWithKey(PREP_CLAIM_KEY, seq);
    }

    function bindUnlockOnGesture(target) {
        var el = target || global.document;
        if (!el || typeof el.addEventListener !== 'function') return;
        var once = function () {
            unlock();
            el.removeEventListener('pointerdown', once, true);
            el.removeEventListener('keydown', once, true);
            el.removeEventListener('touchstart', once, true);
        };
        el.addEventListener('pointerdown', once, true);
        el.addEventListener('keydown', once, true);
        el.addEventListener('touchstart', once, true);
    }

    global.AliasGong = {
        unlock: unlock,
        isUnlocked: isUnlocked,
        play: play,
        playPrepCue: playPrepCue,
        tryClaim: tryClaim,
        tryClaimPrep: tryClaimPrep,
        releaseClaim: releaseClaim,
        releasePrepClaim: releasePrepClaim,
        bindUnlockOnGesture: bindUnlockOnGesture
    };
})(typeof window !== 'undefined' ? window : this);
