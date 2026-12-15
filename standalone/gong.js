/**
 * Гонг окончания хода: WebAudio, без сети и без внешних файлов.
 * Работает с file:// и офлайн после жеста пользователя (разблокировка AudioContext).
 */
(function (global) {
    var ctx = null;
    var unlocked = false;
    var unlockBound = false;
    var lastPlayAt = 0;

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

    function notify() {
        try {
            var ev = new CustomEvent('alias-gong-unlock', { detail: { unlocked: unlocked } });
            global.dispatchEvent(ev);
        } catch (e) {}
    }

    function unlock() {
        var c = getCtx();
        if (!c) return Promise.resolve(false);
        var p = Promise.resolve();
        if (c.state === 'suspended' && typeof c.resume === 'function') {
            try {
                p = c.resume();
            } catch (e) {
                p = Promise.resolve();
            }
        }
        return Promise.resolve(p)
            .then(function () {
                unlocked = !!(c && c.state === 'running');
                if (unlocked) notify();
                return unlocked;
            })
            .catch(function () {
                return false;
            });
    }

    function attachUnlock(target) {
        if (unlockBound) {
            unlock();
            return;
        }
        unlockBound = true;
        var el = target || global;
        var once = function () {
            unlock();
        };
        try {
            el.addEventListener('pointerdown', once, { capture: true });
            el.addEventListener('keydown', once, { capture: true });
            el.addEventListener('touchstart', once, { capture: true });
            el.addEventListener('click', once, { capture: true });
        } catch (e) {
            el.addEventListener('pointerdown', once, true);
            el.addEventListener('keydown', once, true);
        }
        unlock();
    }

    function startTone(c, now, freq, gain, duration, type) {
        var osc = c.createOscillator();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, now);
        try {
            osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.94), now + duration);
        } catch (e) {}
        var g = c.createGain();
        g.gain.setValueAtTime(Math.max(0.0001, gain), now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(g);
        return { osc: osc, gain: g };
    }

    function playStrike(c, now, master) {
        var len = Math.max(1, Math.floor(c.sampleRate * 0.09));
        var buf = c.createBuffer(1, len, c.sampleRate);
        var data = buf.getChannelData(0);
        for (var i = 0; i < len; i++) {
            data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        }
        var src = c.createBufferSource();
        src.buffer = buf;
        var bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(720, now);
        bp.Q.setValueAtTime(0.7, now);
        var g = c.createGain();
        g.gain.setValueAtTime(0.28, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
        src.connect(bp);
        bp.connect(g);
        g.connect(master);
        src.start(now);
        src.stop(now + 0.12);
    }

    function playInternal() {
        var c = getCtx();
        if (!c) return Promise.resolve(false);
        return unlock().then(function (ok) {
            if (!ok && c.state !== 'running') return false;
            var now = c.currentTime;
            if (now - lastPlayAt < 0.35) return true;
            lastPlayAt = now;
            var duration = 2.15;
            var master = c.createGain();
            master.gain.setValueAtTime(0.0001, now);
            master.gain.exponentialRampToValueAtTime(0.85, now + 0.018);
            master.gain.exponentialRampToValueAtTime(0.0001, now + duration);
            master.connect(c.destination);

            var partials = [
                { f: 196, g: 0.42, d: 2.05 },
                { f: 247, g: 0.2, d: 1.7 },
                { f: 311, g: 0.16, d: 1.45 },
                { f: 392, g: 0.12, d: 1.2 },
                { f: 523, g: 0.08, d: 0.9 },
                { f: 784, g: 0.05, d: 0.6 },
                { f: 1174, g: 0.03, d: 0.4 }
            ];
            var nodes = [];
            for (var i = 0; i < partials.length; i++) {
                var p = partials[i];
                var tone = startTone(c, now, p.f, p.g, p.d, 'sine');
                tone.gain.connect(master);
                tone.osc.start(now);
                tone.osc.stop(now + p.d + 0.05);
                nodes.push(tone);
            }
            try {
                playStrike(c, now, master);
            } catch (e2) {}
            unlocked = true;
            notify();
            return true;
        });
    }

    global.AliasGong = {
        unlock: unlock,
        attachUnlock: attachUnlock,
        isUnlocked: function () {
            return unlocked && ctx && ctx.state === 'running';
        },
        play: function () {
            return playInternal().catch(function () {
                return false;
            });
        }
    };
})(typeof window !== 'undefined' ? window : this);
