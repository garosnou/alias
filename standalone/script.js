// Основная логика игры Alias

// Состояние игры
let gameState = {
    isPlaying: false,
    isPaused: false,
    currentWordIndex: 0,
    correctAnswers: 0,
    skippedWords: 0,
    totalWords: 0,
    timeLimit: 60,
    timeRemaining: 60,
    words: [],
    category: 'general',
    startTime: null,
    timerInterval: null,
    score: 0,
    correctWords: [], // Список отгаданных слов
    skippedWordsList: [], // Список пропущенных слов
    maxSkipsAllowed: 0,
    skipsRemaining: 0,
    /** Пользовательский пакет исчерпан: пауза и окно дозагрузки .txt */
    awaitingCustomWordPack: false,
    /** Раунд начался без слов (пакет пуст) — после дозагрузки нужен отсчёт/таймер как при обычном старте */
    timerNeverStarted: false,
    /** Гибкий турнир: время вышло, остаётся последнее слово без подгрузки новых (если разрешено настройкой) */
    finalWordPhase: false
};

// Настройки по умолчанию
let settings = {
    gameTime: 60,
    category: 'general',
    wordSource: 'builtin', // builtin | custom | themes
    /** Гонг при нуле таймера хода */
    gongEnabled: true,
    /** hall — зал с запасным звуком у ведущего; host — только ведущий; both — оба экрана */
    gongTarget: 'hall'
};

let gongPlayedThisTurn = false;

// Хранилище пользовательских слов (в памяти)
let CUSTOM_WORDS = null;
let CUSTOM_WORDS_META = { packs: [], fileName: null, usedCount: 0, total: 0 };
let CUSTOM_WORDS_USED = new Set(); // множество использованных слов (строки в верхнем регистре)

// Темы: каждый .txt — отдельная тема
let THEME_PACKS = [];
let THEME_USED = {};
let activeThemeId = null;
let pendingGameStart = null; // 'single' | 'pair'



// Состояние турнира
let tournamentState = {
    isTournamentMode: false,
    teams: [],
    matches: [],
    currentRound: 0,
    currentMatch: 0,
    currentTeamIndex: 0,
    currentPlayerIndex: 0,
    matchScores: [],
    tournamentScores: [],
    maxRounds: 0,
    gameMode: 'sequential', // sequential | alternate
    currentMatchPlayerResults: [], // результаты по игрокам текущего матча
    isOvertime: false, // дополнительный раунд при ничьей
    overtimePlayers: [] // игроки для дополнительного раунда
};

// Состояние соревновательного режима (каждый сам за себя)
let competitiveState = {
    isCompetitiveMode: false,
    players: [], // {id, name, score}
    currentPlayerIndex: 0,
    prepSeconds: 3,
    prepTimer: null
};

/** Обычная игра на пару: игроки чередуются, общий счёт — сумма ходов */
const PAIR_MAX_CIRCLES = 20;
let pairGameState = {
    mode: null, // null | 'pair'
    currentLeg: 0,
    legs: [],
    /** Сколько раз каждый игрок объясняет */
    circles: 1,
    /** 0 = без лимита; иначе макс. пропусков за ход одного игрока */
    maxSkipsPerPlayer: 0
};

/** Гибкий турнир: пул команд и раунды по 1–32 команды */
const FLEXIBLE_MAX_TEAMS = 32;
const FLEXIBLE_MAX_TEAMS_IN_ROUND = FLEXIBLE_MAX_TEAMS;

let flexibleTournamentState = {
    isFlexibleMode: false,
    teams: [],
    /** Индексы команд, отмеченных «Играет» для следующего раунда */
    nextRoundTeamIndices: [],
    pendingRoundTeamIndices: null,
    roundTeamIndices: [],
    /** Индекс текущего хода в раунде (0 … круги×k − 1) */
    flexibleTurnIndex: 0,
    roundScores: [],
    /** Пропуски, использованные командой за раунд (сумма по всем ходам) */
    roundSkips: [],
    roundPlayerResults: [],
    gameTime: 60,
    /** 0 = без лимита; иначе макс. пропусков за один ход объясняющего */
    maxSkipsPerTurn: 0,
    /** null / пусто = число кругов по самой большой команде; иначе явное число кругов (1…50) */
    roundCirclesOverride: null,
    /** Сколько игроков «Игрок 1…» при быстром добавлении команды */
    defaultPlayersForQuickAdd: 3,
    /** interleaved — по одному с каждой команды по кругу; byTeam — сначала все ходы первой команды, затем второй */
    turnOrder: 'interleaved',
    /** Если false — на тайм-ауте текущее слово сразу пропадает и считается неугаданным */
    allowGuessLastWord: false
};

const FLEXIBLE_STORAGE_KEY = 'alias-standalone-flexible-v1';
const HALL_BG_STORAGE_KEY = 'alias-standalone-bg-files-v1';
const HALL_BG_CHOICE_KEY = 'alias-standalone-bg-choice-v1';
const HALL_BG_LABELS = {
    'antic.jpg': 'Античный',
    'anime.jpg': 'Аниме',
    'steampunk.jpg': 'Стимпанк'
};
const GAME_BANNER_STORAGE_KEY = 'alias-standalone-game-banner-v1';
const GAME_BANNER_MAX_FILE_BYTES = 1200000;
const THEME_COVER_MAX_FILE_BYTES = 900000;
let pendingThemeCoverId = null;
let gameBannerMemory = { rev: 0, src: '', name: '' };
let gameBannerHydrated = false;

function readFlexibleStorageSnapshot() {
    try {
        const raw = localStorage.getItem(FLEXIBLE_STORAGE_KEY);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch (_) {
        return null;
    }
}

function writeFlexibleTournamentToStorage() {
    try {
        const payload = {
            teams: flexibleTournamentState.teams,
            gameTime: flexibleTournamentState.gameTime,
            maxSkipsPerTurn: flexibleTournamentState.maxSkipsPerTurn,
            roundCirclesOverride: flexibleTournamentState.roundCirclesOverride,
            defaultPlayersForQuickAdd: flexibleTournamentState.defaultPlayersForQuickAdd,
            turnOrder: flexibleTournamentState.turnOrder === 'byTeam' ? 'byTeam' : 'interleaved',
            allowGuessLastWord: !!flexibleTournamentState.allowGuessLastWord,
            nextRoundTeamIndices: Array.isArray(flexibleTournamentState.nextRoundTeamIndices)
                ? flexibleTournamentState.nextRoundTeamIndices.slice()
                : [],
            pendingRoundTeamIndices: Array.isArray(flexibleTournamentState.pendingRoundTeamIndices)
                ? flexibleTournamentState.pendingRoundTeamIndices.slice()
                : null,
            roundTeamIndices: Array.isArray(flexibleTournamentState.roundTeamIndices)
                ? flexibleTournamentState.roundTeamIndices.slice()
                : [],
            flexibleTurnIndex: flexibleTournamentState.flexibleTurnIndex || 0,
            roundScores: Array.isArray(flexibleTournamentState.roundScores)
                ? flexibleTournamentState.roundScores.slice()
                : [],
            roundSkips: Array.isArray(flexibleTournamentState.roundSkips)
                ? flexibleTournamentState.roundSkips.slice()
                : [],
            roundPlayerResults: Array.isArray(flexibleTournamentState.roundPlayerResults)
                ? flexibleTournamentState.roundPlayerResults.slice()
                : []
        };
        localStorage.setItem(FLEXIBLE_STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
}

function flexPersistedSnapshotHasData(snap) {
    if (!snap || typeof snap !== 'object') return false;
    if (Array.isArray(snap.teams) && snap.teams.length > 0) return true;
    return false;
}

function applyFlexibleSnapshotToState(snap) {
    if (!snap || typeof snap !== 'object') return;
    if (Array.isArray(snap.teams)) {
        flexibleTournamentState.teams = snap.teams.slice(0, FLEXIBLE_MAX_TEAMS);
    }
    if (typeof snap.gameTime === 'number' && snap.gameTime > 0) {
        flexibleTournamentState.gameTime = snap.gameTime;
    } else {
        const g = parseInt(snap.gameTime, 10);
        if (!Number.isNaN(g) && g > 0) flexibleTournamentState.gameTime = g;
    }
    const ms = parseInt(snap.maxSkipsPerTurn, 10);
    flexibleTournamentState.maxSkipsPerTurn = !Number.isNaN(ms) && ms > 0 ? ms : 0;
    const ro = snap.roundCirclesOverride;
    if (ro == null || ro === '') flexibleTournamentState.roundCirclesOverride = null;
    else {
        const c = parseInt(ro, 10);
        flexibleTournamentState.roundCirclesOverride = !Number.isNaN(c) && c > 0 ? c : null;
    }
    const dq = parseInt(snap.defaultPlayersForQuickAdd, 10);
    flexibleTournamentState.defaultPlayersForQuickAdd = !Number.isNaN(dq) && dq >= 1 ? Math.min(dq, 20) : 3;
    flexibleTournamentState.turnOrder = snap.turnOrder === 'byTeam' ? 'byTeam' : 'interleaved';
    flexibleTournamentState.allowGuessLastWord = snap.allowGuessLastWord === true;
    if (Array.isArray(snap.nextRoundTeamIndices)) {
        flexibleTournamentState.nextRoundTeamIndices = snap.nextRoundTeamIndices.slice();
    }
    if (Array.isArray(snap.pendingRoundTeamIndices)) {
        flexibleTournamentState.pendingRoundTeamIndices = snap.pendingRoundTeamIndices.slice();
    } else if (snap.pendingRoundTeamIndices == null) {
        flexibleTournamentState.pendingRoundTeamIndices = null;
    }
    if (Array.isArray(snap.roundTeamIndices)) {
        flexibleTournamentState.roundTeamIndices = snap.roundTeamIndices.slice();
    }
    const tix = parseInt(snap.flexibleTurnIndex, 10);
    flexibleTournamentState.flexibleTurnIndex = !Number.isNaN(tix) && tix >= 0 ? tix : 0;
    if (Array.isArray(snap.roundScores)) {
        flexibleTournamentState.roundScores = snap.roundScores.map((n) => Math.round(Number(n) || 0));
    }
    if (Array.isArray(snap.roundSkips)) {
        flexibleTournamentState.roundSkips = snap.roundSkips.map((n) => Math.max(0, Math.round(Number(n) || 0)));
    }
    if (Array.isArray(snap.roundPlayerResults)) {
        flexibleTournamentState.roundPlayerResults = snap.roundPlayerResults.slice();
    }
}

function clearFlexibleRoundProgressOnly() {
    flexibleTournamentState.roundTeamIndices = [];
    flexibleTournamentState.flexibleTurnIndex = 0;
    flexibleTournamentState.roundScores = [];
    flexibleTournamentState.roundSkips = [];
    flexibleTournamentState.roundPlayerResults = [];
    flexibleTournamentState.pendingRoundTeamIndices = null;
}

function resetFlexibleTournamentPersisted() {
    if (!confirm('Сбросить гибкий турнир? Удалятся все команды и настройки этого режима.')) return;
    flexibleTournamentState.teams = [];
    flexibleTournamentState.gameTime = 60;
    flexibleTournamentState.maxSkipsPerTurn = 0;
    flexibleTournamentState.roundCirclesOverride = null;
    flexibleTournamentState.defaultPlayersForQuickAdd = 3;
    flexibleTournamentState.turnOrder = 'interleaved';
    flexibleTournamentState.allowGuessLastWord = false;
    flexibleEditingTeamIndex = null;
    clearFlexibleRoundProgressOnly();
    try {
        localStorage.removeItem(FLEXIBLE_STORAGE_KEY);
    } catch (_) {}
    syncFlexibleTournamentFormFields();
    flexibleTournamentState.nextRoundTeamIndices = [];
    renderFlexibleTeamsList();
    showNotification('Гибкий турнир сброшен');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function syncFlexibleTournamentFormFields() {
    const tSel = document.getElementById('flexible-tournament-time');
    if (tSel) tSel.value = String(flexibleTournamentState.gameTime || 60);
    const ms = document.getElementById('flexible-max-skips');
    if (ms) ms.value = flexibleTournamentState.maxSkipsPerTurn > 0 ? String(flexibleTournamentState.maxSkipsPerTurn) : '';
    const rc = document.getElementById('flexible-round-circles');
    if (rc) rc.value = flexibleTournamentState.roundCirclesOverride != null ? String(flexibleTournamentState.roundCirclesOverride) : '';
    const dq = document.getElementById('flexible-quick-default-players');
    if (dq) dq.value = String(flexibleTournamentState.defaultPlayersForQuickAdd || 3);
    const ordByTeam = document.getElementById('flexible-turn-order-by-team');
    const ordInter = document.getElementById('flexible-turn-order-interleaved');
    if (ordByTeam && ordInter) {
        if (flexibleTournamentState.turnOrder === 'byTeam') ordByTeam.checked = true;
        else ordInter.checked = true;
    }
    const lastWord = document.getElementById('flexible-allow-last-word');
    if (lastWord) lastWord.checked = !!flexibleTournamentState.allowGuessLastWord;
}

function readFlexibleSettingsFromForm() {
    const tSel = document.getElementById('flexible-tournament-time');
    if (tSel) {
        let gt = parseInt(tSel.value, 10);
        if (Number.isNaN(gt) || gt <= 0) gt = 60;
        flexibleTournamentState.gameTime = gt;
    }
    const msEl = document.getElementById('flexible-max-skips');
    if (msEl) {
        const v = parseInt(msEl.value, 10);
        flexibleTournamentState.maxSkipsPerTurn = !Number.isNaN(v) && v > 0 ? Math.min(v, 999) : 0;
    }
    const rcEl = document.getElementById('flexible-round-circles');
    if (rcEl) {
        const raw = (rcEl.value || '').trim();
        if (!raw) flexibleTournamentState.roundCirclesOverride = null;
        else {
            const c = parseInt(raw, 10);
            flexibleTournamentState.roundCirclesOverride = !Number.isNaN(c) && c >= 1 ? Math.min(c, 50) : null;
        }
    }
    const dqEl = document.getElementById('flexible-quick-default-players');
    if (dqEl) {
        const d = parseInt(dqEl.value, 10);
        flexibleTournamentState.defaultPlayersForQuickAdd = !Number.isNaN(d) && d >= 1 ? Math.min(d, 20) : 3;
    }
    const ordEl = document.querySelector('input[name="flexible-turn-order"]:checked');
    flexibleTournamentState.turnOrder = ordEl && ordEl.value === 'byTeam' ? 'byTeam' : 'interleaved';
    const lastWordEl = document.getElementById('flexible-allow-last-word');
    flexibleTournamentState.allowGuessLastWord = !!(lastWordEl && lastWordEl.checked);
}

function setupFlexibleTournamentFormListeners() {
    ['flexible-tournament-time', 'flexible-max-skips', 'flexible-round-circles', 'flexible-quick-default-players', 'flexible-allow-last-word'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('change', () => {
            if (!flexibleTournamentState.isFlexibleMode) return;
            readFlexibleSettingsFromForm();
            writeFlexibleTournamentToStorage();
            if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
        });
    });
    document.querySelectorAll('input[name="flexible-turn-order"]').forEach(r => {
        r.addEventListener('change', () => {
            if (!flexibleTournamentState.isFlexibleMode) return;
            readFlexibleSettingsFromForm();
            writeFlexibleTournamentToStorage();
            if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
        });
    });
}

// Инициализация игры
document.addEventListener('DOMContentLoaded', function() {
    loadSettings();
    loadLastGameInfo();
    loadCustomWordsFromStorage();
    loadThemesFromStorage();
    updateWordSourceUI();
    setupKeyboardControls();
    setupCustomPackControls();
    setupThemePackControls();
    setupCustomPackDepletedOverlay();
    setupFlexibleTournamentFormListeners();
    setupGongSettingsListeners();
    setupHostGongUnlock();
    setupFlexibleTeamReorderUi();
    initFlexibleTurnResultsWordEdit();
    setupHallBackgroundControls();
    setupGameBannerControls();
    updateMainInfoBanner();
    hydrateGameBannerFromStore().then(function () {
        gameBannerHydrated = true;
        window.__aliasBannerReady = true;
        updateGameBannerStatus();
        if (typeof window.__aliasStandaloneHostPush === 'function') {
            window.__aliasBannerForceSync = true;
            window.__aliasStandaloneHostPush(null);
        }
        if (typeof window.__aliasStandaloneHostPushBanner === 'function') {
            window.__aliasStandaloneHostPushBanner();
        }
    });
});

function generateThemeId() {
    return 'theme_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
}

function themeDisplayName(fileName) {
    return String(fileName || 'theme.txt').replace(/\.txt$/i, '') || 'Тема';
}

function getThemeById(themeId) {
    if (!themeId) return null;
    return THEME_PACKS.find((t) => t.id === themeId) || null;
}

function getThemeUsedSet(themeId) {
    if (!themeId) return new Set();
    if (!THEME_USED[themeId]) THEME_USED[themeId] = new Set();
    return THEME_USED[themeId];
}

function persistThemesStorage() {
    try {
        const slim = THEME_PACKS.map((t) => ({
            id: t.id,
            name: t.name,
            words: t.words,
            cover: t.cover || ''
        }));
        localStorage.setItem('alias-theme-packs', JSON.stringify(slim));
    } catch (e) {
        showNotification('Не удалось сохранить темы (обложки слишком большие?)');
    }
    persistThemeUsedStorage();
}

function getThemesForHallPicker() {
    return THEME_PACKS.map((t) => ({
        id: t.id,
        name: t.name,
        remaining: getUnusedThemeWords(t.id).length,
        total: t.words ? t.words.length : 0,
        cover: t.cover || ''
    }));
}

function persistThemeUsedStorage() {
    try {
        const obj = {};
        Object.keys(THEME_USED).forEach((id) => {
            obj[id] = Array.from(THEME_USED[id] || []);
        });
        localStorage.setItem('alias-theme-used', JSON.stringify(obj));
    } catch (_) {}
}

function installThemePacks(themes, options) {
    const list = Array.isArray(themes)
        ? themes
              .filter((t) => t && t.words && t.words.length)
              .map((t) => ({
                  id: t.id || generateThemeId(),
                  name: t.name || 'Тема',
                  words: t.words,
                  cover: t.cover || ''
              }))
        : [];
    if (!list.length) return 0;
    const appendMode = options && options.append;
    if (appendMode) {
        THEME_PACKS = THEME_PACKS.concat(list);
    } else {
        THEME_PACKS = list;
        THEME_USED = {};
        try {
            localStorage.removeItem('alias-theme-used');
        } catch (_) {}
    }
    persistThemesStorage();
    renderThemePackList();
    updateThemePackStatus();
    updateMainInfoBanner();
    return list.length;
}

function appendWordsToTheme(themeId, words) {
    const theme = getThemeById(themeId);
    if (!theme || !words || !words.length) return 0;
    const merged = [...new Set(theme.words.concat(words))];
    const added = merged.length - theme.words.length;
    theme.words = merged;
    persistThemesStorage();
    renderThemePackList();
    updateThemePackStatus();
    updateMainInfoBanner();
    return added;
}

function getUnusedThemeWords(themeId) {
    const theme = getThemeById(themeId);
    if (!theme || !theme.words.length) return [];
    const used = getThemeUsedSet(themeId);
    return theme.words.filter((w) => !used.has(w));
}

function renderThemePackList() {
    const list = document.getElementById('themes-pack-list');
    if (!list) return;
    if (!THEME_PACKS.length) {
        list.innerHTML = '';
        list.classList.add('hidden');
        return;
    }
    list.classList.remove('hidden');
    list.innerHTML = THEME_PACKS.map((t) => {
        const remaining = getUnusedThemeWords(t.id).length;
        const hasCover = !!(t.cover && String(t.cover).indexOf('data:') === 0);
        const thumb = hasCover
            ? `<span class="theme-cover-thumb" style="background-image:url('${t.cover}')" aria-hidden="true"></span>`
            : `<span class="theme-cover-thumb theme-cover-thumb--empty" aria-hidden="true"></span>`;
        const coverBtn = hasCover
            ? `<button type="button" class="btn btn-secondary theme-pack-btn" onclick="clearThemeCover('${t.id}')">Убрать обложку</button>`
            : `<button type="button" class="btn btn-secondary theme-pack-btn" onclick="pickThemeCover('${t.id}')">Обложка</button>`;
        const resetBtn = `<button type="button" class="btn btn-secondary theme-pack-btn" onclick="resetThemeUsedWords('${t.id}')">Сбросить слова</button>`;
        return `<li class="theme-pack-item">
            ${thumb}
            <span class="theme-pack-item-main">
                <span class="custom-pack-list-name">${escapeHtmlFlexible(t.name)}</span>
                <span class="custom-pack-list-count">${remaining}/${t.words.length} сл.${hasCover ? ' · обложка' : ''}</span>
            </span>
            <span class="theme-pack-actions">${coverBtn}${resetBtn}</span>
        </li>`;
    }).join('');
}

function updateThemePackStatus() {
    const status = document.getElementById('themes-pack-status');
    if (!status) return;
    if (!THEME_PACKS.length) {
        status.textContent = 'Темы не загружены';
        renderThemePackList();
        return;
    }
    const totalWords = THEME_PACKS.reduce((sum, t) => sum + t.words.length, 0);
    const totalRemaining = THEME_PACKS.reduce((sum, t) => sum + getUnusedThemeWords(t.id).length, 0);
    status.textContent = `Тем: ${THEME_PACKS.length}. Слов: ${totalWords}. Неиспользованных: ${totalRemaining}.`;
    renderThemePackList();
}

function loadThemesFromStorage() {
    const raw = localStorage.getItem('alias-theme-packs');
    if (!raw) return;
    try {
        const parsed = JSON.parse(raw);
        THEME_PACKS = Array.isArray(parsed)
            ? parsed
                  .filter((t) => t && Array.isArray(t.words))
                  .map((t) => ({
                      id: String(t.id || generateThemeId()),
                      name: String(t.name || 'Тема'),
                      words: t.words,
                      cover: typeof t.cover === 'string' ? t.cover : ''
                  }))
            : [];
    } catch (_) {
        THEME_PACKS = [];
    }
    const usedRaw = localStorage.getItem('alias-theme-used');
    THEME_USED = {};
    if (usedRaw) {
        try {
            const parsed = JSON.parse(usedRaw);
            if (parsed && typeof parsed === 'object') {
                Object.keys(parsed).forEach((id) => {
                    THEME_USED[id] = new Set(Array.isArray(parsed[id]) ? parsed[id] : []);
                });
            }
        } catch (_) {
            THEME_USED = {};
        }
    }
    renderThemePackList();
}

async function parseThemeFiles(files) {
    const list = Array.from(files || []).filter((f) => f);
    if (!list.length) throw new Error('Не выбраны файлы');
    const themes = [];
    for (const file of list) {
        const words = await parseWordFile(file);
        themes.push({
            id: generateThemeId(),
            name: themeDisplayName(file.name),
            words,
            cover: ''
        });
    }
    return themes;
}

function pickThemeCover(themeId) {
    if (!getThemeById(themeId)) {
        showNotification('Тема не найдена');
        return;
    }
    pendingThemeCoverId = themeId;
    const input = document.getElementById('theme-cover-input');
    if (input) input.click();
}

function clearThemeCover(themeId) {
    const theme = getThemeById(themeId);
    if (!theme) return;
    theme.cover = '';
    persistThemesStorage();
    renderThemePackList();
    updateThemePackStatus();
    showNotification('Обложка убрана');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function resetThemeUsedWords(themeId) {
    const theme = getThemeById(themeId);
    if (!theme) {
        showNotification('Тема не найдена');
        return;
    }
    const used = getThemeUsedSet(themeId);
    if (!used.size) {
        showNotification('В этой теме нет использованных слов');
        return;
    }
    THEME_USED[themeId] = new Set();
    persistThemeUsedStorage();
    renderThemePackList();
    updateThemePackStatus();
    showNotification(`Сброшен прогресс темы «${theme.name}»`);
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function onThemeCoverFilePicked(ev) {
    const file = ev.target.files && ev.target.files[0];
    const themeId = pendingThemeCoverId;
    pendingThemeCoverId = null;
    ev.target.value = '';
    if (!file || !themeId) return;
    const theme = getThemeById(themeId);
    if (!theme) {
        showNotification('Тема не найдена');
        return;
    }
    if (!file.type || file.type.indexOf('image/') !== 0) {
        showNotification('Выберите файл изображения');
        return;
    }
    if (file.size > THEME_COVER_MAX_FILE_BYTES) {
        showNotification('Обложка слишком большая (макс. ~900 КБ). Сожмите изображение.');
        return;
    }
    const reader = new FileReader();
    reader.onload = function () {
        theme.cover = String(reader.result || '');
        persistThemesStorage();
        renderThemePackList();
        updateThemePackStatus();
        showNotification('Обложка для «' + theme.name + '» сохранена');
        if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
    };
    reader.onerror = function () {
        showNotification('Не удалось прочитать файл обложки');
    };
    reader.readAsDataURL(file);
}

function setupThemePackControls() {
    const sourceThemes = document.getElementById('source-themes');
    const importBtn = document.getElementById('import-themes-btn');
    const appendBtn = document.getElementById('append-themes-btn');
    const clearBtn = document.getElementById('clear-themes-btn');
    const input = document.getElementById('theme-pack-input');
    const coverInput = document.getElementById('theme-cover-input');

    if (sourceThemes) {
        sourceThemes.addEventListener('change', () => {
            settings.wordSource = 'themes';
            updateWordSourceUI();
        });
    }

    async function importThemeFiles(appendMode) {
        const files = input && input.files ? Array.from(input.files) : [];
        if (!files.length) {
            showNotification('Выберите один или несколько файлов .txt');
            return;
        }
        try {
            const themes = await parseThemeFiles(files);
            const count = installThemePacks(themes, { append: appendMode });
            showNotification(
                appendMode
                    ? `Добавлено тем: ${count} (всего ${THEME_PACKS.length})`
                    : `Загружено тем: ${count}`
            );
            if (input) input.value = '';
        } catch (e) {
            console.error(e);
            showNotification(e && e.message ? String(e.message) : 'Ошибка загрузки тем');
        }
    }

    if (importBtn) importBtn.addEventListener('click', () => importThemeFiles(false));
    if (appendBtn) appendBtn.addEventListener('click', () => importThemeFiles(true));
    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            THEME_PACKS = [];
            THEME_USED = {};
            activeThemeId = null;
            localStorage.removeItem('alias-theme-packs');
            localStorage.removeItem('alias-theme-used');
            renderThemePackList();
            updateThemePackStatus();
            updateMainInfoBanner();
            showNotification('Темы очищены');
            resetGameUI();
        });
    }
    if (coverInput) coverInput.addEventListener('change', onThemeCoverFilePicked);

    updateThemePackStatus();
    renderThemePackList();
}

function renderThemePickerList() {
    const list = document.getElementById('theme-picker-list');
    const empty = document.getElementById('theme-picker-empty');
    if (!list) return;
    if (!THEME_PACKS.length) {
        list.innerHTML = '';
        if (empty) empty.classList.remove('hidden');
        return;
    }
    if (empty) empty.classList.add('hidden');
    list.innerHTML = THEME_PACKS.map((t) => {
        const remaining = getUnusedThemeWords(t.id).length;
        const depleted = remaining === 0;
        const hasCover = !!(t.cover && String(t.cover).indexOf('data:') === 0);
        const coverStyle = hasCover ? ` style="background-image:url('${t.cover}')"` : '';
        const coverClass = hasCover ? ' theme-picker-card--has-cover' : '';
        return `<button type="button" class="theme-picker-card${coverClass}${depleted ? ' theme-picker-card--depleted' : ''}"${coverStyle} onclick="pickThemeAndStart('${t.id}')">
            <span class="theme-picker-card-shade" aria-hidden="true"></span>
            <span class="theme-picker-card-body">
                <span class="theme-picker-card-name">${escapeHtmlFlexible(t.name)}</span>
                <span class="theme-picker-card-meta">${remaining} из ${t.words.length} слов</span>
            </span>
        </button>`;
    }).join('');
}

function showThemePicker() {
    const title = document.getElementById('theme-picker-title');
    const lead = document.getElementById('theme-picker-lead');
    if (title) {
        title.textContent = pendingGameStart === 'pair' ? 'Выберите тему для игры на двоих' : 'Выберите тему';
    }
    if (lead) {
        lead.textContent =
            pendingGameStart === 'pair'
                ? 'Одна тема на всю игру. После выбора откроется подготовка первого игрока. Выбор виден и на экране зала.'
                : 'Нажмите на тему, чтобы начать игру. Выбор виден и на экране зала.';
    }
    renderThemePickerList();
    showScreen('theme-picker');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function cancelThemePicker() {
    pendingGameStart = null;
    showMainMenu();
}

function pickThemeAndStart(themeId) {
    const theme = getThemeById(themeId);
    if (!theme) {
        showNotification('Тема не найдена');
        return;
    }
    if (!getUnusedThemeWords(themeId).length) {
        showNotification('В этой теме не осталось слов');
        return;
    }
    activeThemeId = themeId;
    const action = pendingGameStart || 'single';
    pendingGameStart = null;
    if (action === 'pair') {
        showPairLobby();
        return;
    }
    if (action !== 'resume') {
        pairGameState.mode = null;
        pairGameState.currentLeg = 0;
        pairGameState.legs = [];
    }
    startGame();
}

function ensureThemeSelectedForGame(pendingAction) {
    if (settings.wordSource !== 'themes') return true;
    pendingGameStart = pendingAction;
    activeThemeId = null;
    showThemePicker();
    return false;
}

function getCategoryDisplayName(category, themeName) {
    if (category === 'theme' && themeName) return 'Тема: ' + themeName;
    return builtinCategoryName(category);
}

function resolveGameCategory() {
    if (settings.wordSource === 'builtin') return settings.category;
    if (settings.wordSource === 'themes') return 'theme';
    return 'custom';
}

function isPackWordSource() {
    return settings.wordSource === 'custom' || settings.wordSource === 'themes';
}

function customCoverFromMeta(meta) {
    const c = meta && typeof meta.cover === 'string' ? meta.cover : '';
    return c.indexOf('data:') === 0 ? c : '';
}

function normalizeCustomWordsMeta(meta) {
    const cover = customCoverFromMeta(meta);
    if (!meta || typeof meta !== 'object') {
        return { packs: [], total: 0, fileName: null, cover: '' };
    }
    if (Array.isArray(meta.packs) && meta.packs.length) {
        const packs = meta.packs.map((p) => ({
            name: String(p.name || 'custom.txt'),
            count: Number(p.count) || 0
        }));
        return {
            packs,
            total: meta.total != null ? meta.total : 0,
            fileName: meta.fileName || packs.map((p) => p.name).join(', '),
            cover
        };
    }
    if (meta.fileName) {
        const packs = [{ name: String(meta.fileName), count: Number(meta.total) || 0 }];
        return { packs, total: meta.total || 0, fileName: meta.fileName, cover };
    }
    return { packs: [], total: 0, fileName: null, cover };
}

function resolveRoundCover(themeMeta) {
    if (settings.wordSource === 'themes' && themeMeta && themeMeta.cover) return themeMeta.cover;
    if (settings.wordSource === 'custom') return customCoverFromMeta(CUSTOM_WORDS_META);
    return '';
}

function persistCustomWordsStorage() {
    if (!CUSTOM_WORDS) return;
    try {
        localStorage.setItem('alias-custom-words', JSON.stringify(CUSTOM_WORDS));
    } catch (_) {}
    try {
        localStorage.setItem('alias-custom-words-meta', JSON.stringify(CUSTOM_WORDS_META));
    } catch (_) {
        if (customCoverFromMeta(CUSTOM_WORDS_META)) {
            showNotification('Не удалось сохранить обложку (файл слишком большой?)');
        }
    }
    try {
        localStorage.setItem('alias-custom-words-used', JSON.stringify(Array.from(CUSTOM_WORDS_USED || [])));
    } catch (_) {}
}

/** packs: [{ name, count }]; resetUsed — сбросить «уже сыграно» */
function installCustomWordPacks(words, packs, options) {
    const resetUsed = !options || options.resetUsed !== false;
    CUSTOM_WORDS = words;
    const packList = Array.isArray(packs) ? packs : [];
    const cover = options && options.clearCover ? '' : customCoverFromMeta(CUSTOM_WORDS_META);
    CUSTOM_WORDS_META = {
        packs: packList,
        total: words.length,
        fileName: packList.map((p) => p.name).join(', ') || 'custom.txt',
        usedCount: 0,
        cover
    };
    if (resetUsed) {
        CUSTOM_WORDS_USED = new Set();
        try {
            localStorage.removeItem('alias-custom-words-used');
        } catch (_) {}
    }
    persistCustomWordsStorage();
    renderCustomPackList();
    updateCustomPackStatus();
    updateMainInfoBanner();
}

/** Один файл (совместимость) */
function installCustomWordPack(words, fileName) {
    installCustomWordPacks(words, [{ name: fileName || 'custom.txt', count: words.length }], { resetUsed: true });
}

function renderCustomPackList() {
    const list = document.getElementById('custom-pack-list');
    if (!list) return;
    const meta = normalizeCustomWordsMeta(CUSTOM_WORDS_META);
    if (!CUSTOM_WORDS || !meta.packs.length) {
        list.innerHTML = '';
        list.classList.add('hidden');
        updateCustomPackCoverRow();
        return;
    }
    list.classList.remove('hidden');
    list.innerHTML = meta.packs
        .map(
            (p) =>
                `<li><span class="custom-pack-list-name">${escapeHtmlFlexible(p.name)}</span> <span class="custom-pack-list-count">${p.count} сл.</span></li>`
        )
        .join('');
    updateCustomPackCoverRow();
}

function updateCustomPackCoverRow() {
    const preview = document.getElementById('custom-pack-cover-preview');
    const clearBtn = document.getElementById('custom-pack-cover-clear');
    const cover = customCoverFromMeta(CUSTOM_WORDS_META);
    if (clearBtn) clearBtn.disabled = !cover;
    if (!preview) return;
    preview.innerHTML = '';
    if (!cover) {
        preview.classList.add('hidden');
        preview.setAttribute('aria-hidden', 'true');
        return;
    }
    const img = document.createElement('img');
    img.alt = 'Обложка пакета';
    img.src = cover;
    preview.appendChild(img);
    preview.classList.remove('hidden');
    preview.setAttribute('aria-hidden', 'false');
}

function syncCustomCoverToActiveGame() {
    if (settings.wordSource !== 'custom' || !gameState) return;
    gameState.themeCover = customCoverFromMeta(CUSTOM_WORDS_META);
    gameState.themeName = null;
}

function pickCustomPackCover() {
    if (!CUSTOM_WORDS || !CUSTOM_WORDS.length) {
        showNotification('Сначала загрузите пакет со словами');
        return;
    }
    const input = document.getElementById('custom-pack-cover-input');
    if (input) input.click();
}

function clearCustomPackCover() {
    if (!CUSTOM_WORDS_META) return;
    CUSTOM_WORDS_META = normalizeCustomWordsMeta(CUSTOM_WORDS_META);
    CUSTOM_WORDS_META.cover = '';
    persistCustomWordsStorage();
    updateCustomPackCoverRow();
    syncCustomCoverToActiveGame();
    showNotification('Обложка убрана');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function onCustomPackCoverFilePicked(ev) {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    if (!CUSTOM_WORDS || !CUSTOM_WORDS.length) {
        showNotification('Сначала загрузите пакет со словами');
        return;
    }
    if (!file.type || file.type.indexOf('image/') !== 0) {
        showNotification('Выберите файл изображения');
        return;
    }
    if (file.size > THEME_COVER_MAX_FILE_BYTES) {
        showNotification('Обложка слишком большая (макс. ~900 КБ). Сожмите изображение.');
        return;
    }
    const reader = new FileReader();
    reader.onload = function () {
        CUSTOM_WORDS_META = normalizeCustomWordsMeta(CUSTOM_WORDS_META);
        CUSTOM_WORDS_META.cover = String(reader.result || '');
        persistCustomWordsStorage();
        updateCustomPackCoverRow();
        syncCustomCoverToActiveGame();
        showNotification('Обложка пакета сохранена');
        if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
    };
    reader.onerror = function () {
        showNotification('Не удалось прочитать файл обложки');
    };
    reader.readAsDataURL(file);
}

function openCustomWordPackDepletedOverlay() {
    const el = document.getElementById('custom-pack-depleted-overlay');
    if (el) el.classList.remove('hidden');
}

function closeCustomWordPackDepletedOverlay() {
    const el = document.getElementById('custom-pack-depleted-overlay');
    if (el) el.classList.add('hidden');
}

function isCustomPackDepletedOverlayOpen() {
    const el = document.getElementById('custom-pack-depleted-overlay');
    return !!(el && !el.classList.contains('hidden'));
}

function dismissCustomWordPackDepleted() {
    if (!isCustomPackDepletedOverlayOpen() && !(gameState && gameState.awaitingCustomWordPack)) return;
    endGame();
}

function pauseForCustomWordPack() {
    gameState.isPaused = true;
    gameState.awaitingCustomWordPack = true;
    const prep = document.getElementById('competitive-prep');
    if (prep) prep.style.display = 'none';
    openCustomWordPackDepletedOverlay();
    showCurrentWord();
    updateGameUI();
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function setupCustomPackDepletedOverlay() {
    const overlay = document.getElementById('custom-pack-depleted-overlay');
    const dialog = overlay && overlay.querySelector('.custom-pack-depleted-dialog');
    const closeBtn = document.getElementById('custom-pack-depleted-close');
    const importBtn = document.getElementById('custom-pack-depleted-import');
    const endBtn = document.getElementById('custom-pack-depleted-endgame');
    const fileInput = document.getElementById('custom-pack-depleted-input');
    if (closeBtn) closeBtn.addEventListener('click', dismissCustomWordPackDepleted);
    if (overlay) {
        overlay.addEventListener('click', (ev) => {
            if (ev.target === overlay) dismissCustomWordPackDepleted();
        });
    }
    if (dialog) {
        dialog.addEventListener('click', (ev) => ev.stopPropagation());
    }
    if (importBtn) {
        importBtn.addEventListener('click', async () => {
            const files = fileInput && fileInput.files ? Array.from(fileInput.files) : [];
            if (!files.length) {
                showNotification('Выберите файл .txt');
                return;
            }
            try {
                const WORDS_BATCH_SIZE = 50;
                if (settings.wordSource === 'themes' && activeThemeId) {
                    const themes = await parseThemeFiles(files);
                    let added = 0;
                    themes.forEach((t) => {
                        added += appendWordsToTheme(activeThemeId, t.words);
                    });
                    if (!added) {
                        showNotification('Новых слов в файле не найдено');
                        return;
                    }
                } else {
                    const { words, packs } = await parseWordFiles(files);
                    installCustomWordPacks(words, packs, { resetUsed: true });
                }
                const more = getWordsForCurrentSource(gameState.category, WORDS_BATCH_SIZE) || [];
                if (!more.length) {
                    showNotification('В файле нет ни одного слова');
                    return;
                }
                gameState.words.push(...more);
                gameState.awaitingCustomWordPack = false;
                gameState.isPaused = false;
                closeCustomWordPackDepletedOverlay();
                if (fileInput) fileInput.value = '';

                if (gameState.timerNeverStarted) {
                    gameState.timerNeverStarted = false;
                    if (competitiveState.isCompetitiveMode) {
                        updateGameUI();
                        startCompetitivePreparation();
                    } else {
                        const ftTurn = flexibleTournamentState.isFlexibleMode ? getFlexibleCurrentTurn() : null;
                        const prepLabel = ftTurn ? `${ftTurn.team.name} — ${ftTurn.playerName}` : null;
                        updateGameUI();
                        startRoundPreparation(3, prepLabel, () => {
                            startTimer();
                            showCurrentWord();
                        });
                    }
                } else {
                    showCurrentWord();
                    updateGameUI();
                }
                showNotification(
                    packs.length > 1
                        ? `Загружено ${packs.length} пакетов (${words.length} слов), игра продолжается`
                        : 'Пакет загружен, игра продолжается'
                );
                if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
            } catch (e) {
                console.error(e);
                showNotification(e && e.message ? String(e.message) : 'Ошибка загрузки файла');
            }
        });
    }
    if (endBtn) {
        endBtn.addEventListener('click', dismissCustomWordPackDepleted);
    }
}

// Настройка UI и событий для пользовательских паков
function setupCustomPackControls() {
    const sourceBuiltin = document.getElementById('source-builtin');
    const sourceCustom = document.getElementById('source-custom');
    const uploader = document.getElementById('custom-pack-uploader');
    const importBtn = document.getElementById('import-pack-btn');
    const appendBtn = document.getElementById('append-pack-btn');
    const exportBtn = document.getElementById('export-unused-words-btn');
    const clearBtn = document.getElementById('clear-pack-btn');
    const input = document.getElementById('word-pack-input');
    const coverInput = document.getElementById('custom-pack-cover-input');

    if (sourceBuiltin) {
        sourceBuiltin.addEventListener('change', () => {
            settings.wordSource = 'builtin';
            updateWordSourceUI();
        });
    }
    if (sourceCustom) {
        sourceCustom.addEventListener('change', () => {
            settings.wordSource = 'custom';
            updateWordSourceUI();
        });
    }

    async function importCustomPackFiles(appendMode) {
        const files = input && input.files ? Array.from(input.files) : [];
        if (!files.length) {
            showNotification('Выберите один или несколько файлов .txt');
            return;
        }
        try {
            const { words, packs } = await parseWordFiles(files);
            if (appendMode && CUSTOM_WORDS && CUSTOM_WORDS.length) {
                const meta = normalizeCustomWordsMeta(CUSTOM_WORDS_META);
                const merged = [...new Set([...CUSTOM_WORDS, ...words])];
                const added = merged.length - CUSTOM_WORDS.length;
                installCustomWordPacks(merged, meta.packs.concat(packs), { resetUsed: false });
                showNotification(
                    `Добавлено ${packs.length} пакет(ов): +${added} новых слов (всего ${merged.length})`
                );
            } else {
                installCustomWordPacks(words, packs, { resetUsed: true });
                showNotification(
                    packs.length > 1
                        ? `Загружено ${packs.length} пакетов, ${words.length} уникальных слов`
                        : `Загружено ${words.length} слов`
                );
            }
            if (input) input.value = '';
        } catch (e) {
            console.error(e);
            showNotification(e && e.message ? String(e.message) : 'Ошибка загрузки файлов');
        }
    }

    if (importBtn) {
        importBtn.addEventListener('click', () => importCustomPackFiles(false));
    }

    if (appendBtn) {
        appendBtn.addEventListener('click', () => importCustomPackFiles(true));
    }

    if (exportBtn) {
        exportBtn.addEventListener('click', () => exportUnusedCustomWords());
    }

    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            CUSTOM_WORDS = null;
            localStorage.removeItem('alias-custom-words');
            CUSTOM_WORDS_META = { packs: [], fileName: null, usedCount: 0, total: 0, cover: '' };
            localStorage.removeItem('alias-custom-words-meta');
            CUSTOM_WORDS_USED = new Set();
            localStorage.removeItem('alias-custom-words-used');
            renderCustomPackList();
            updateCustomPackStatus();
            showNotification('Пользовательские слова очищены');
            updateMainInfoBanner();
            resetGameUI();
        });
    }

    if (coverInput) coverInput.addEventListener('change', onCustomPackCoverFilePicked);

    updateCustomPackStatus();
    renderCustomPackList();
}

function updateWordSourceUI() {
    const uploader = document.getElementById('custom-pack-uploader');
    const themesUploader = document.getElementById('themes-pack-uploader');
    const sourceCustom = document.getElementById('source-custom');
    const sourceBuiltin = document.getElementById('source-builtin');
    const sourceThemes = document.getElementById('source-themes');
    const categorySelector = document.getElementById('category-selector');
    const hintBuiltin = document.getElementById('word-source-hint-builtin');
    const hintCustom = document.getElementById('word-source-hint-custom');
    const hintThemes = document.getElementById('word-source-hint-themes');

    if (!sourceCustom || !sourceBuiltin) return;

    if (uploader) uploader.style.display = settings.wordSource === 'custom' ? '' : 'none';
    if (themesUploader) themesUploader.style.display = settings.wordSource === 'themes' ? '' : 'none';
    if (categorySelector) categorySelector.style.display = settings.wordSource === 'builtin' ? '' : 'none';

    sourceCustom.checked = settings.wordSource === 'custom';
    sourceBuiltin.checked = settings.wordSource === 'builtin';
    if (sourceThemes) sourceThemes.checked = settings.wordSource === 'themes';

    if (hintBuiltin) hintBuiltin.classList.toggle('hidden', settings.wordSource !== 'builtin');
    if (hintCustom) hintCustom.classList.toggle('hidden', settings.wordSource !== 'custom');
    if (hintThemes) hintThemes.classList.toggle('hidden', settings.wordSource !== 'themes');

    if (settings.wordSource !== 'themes') activeThemeId = null;

    updateCustomPackStatus();
    updateThemePackStatus();
    resetGameUI();
}

function getUnusedCustomWords() {
    if (!CUSTOM_WORDS || !Array.isArray(CUSTOM_WORDS)) return [];
    if (!CUSTOM_WORDS_USED) return [...CUSTOM_WORDS];
    return CUSTOM_WORDS.filter((w) => !CUSTOM_WORDS_USED.has(w));
}

function exportUnusedCustomWords() {
    if (settings.wordSource !== 'custom') {
        showNotification('Выгрузка доступна только для пользовательских слов');
        return;
    }
    const unused = getUnusedCustomWords();
    if (!unused.length) {
        showNotification('Нет неиспользованных слов для выгрузки');
        return;
    }
    const body = unused.join('\n') + '\n';
    const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
    const meta = normalizeCustomWordsMeta(CUSTOM_WORDS_META);
    const baseName =
        meta.packs.length > 1
            ? `alias-${meta.packs.length}-packs`
            : ((meta.fileName || 'custom').split(',')[0] || 'custom')
                  .replace(/\.txt$/i, '')
                  .replace(/[^\w\u0400-\u04FF.-]+/g, '_')
                  .slice(0, 80) || 'custom';
    const fileName = `${baseName}-unused.txt`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showNotification(`Выгружено ${unused.length} неиспользованных слов`);
}

function updateCustomPackStatus() {
    const status = document.getElementById('custom-pack-status');
    const exportBtn = document.getElementById('export-unused-words-btn');
    if (!status) return;
    if (!CUSTOM_WORDS) {
        status.textContent = 'Пакеты не загружены';
        if (exportBtn) exportBtn.disabled = true;
        renderCustomPackList();
        return;
    }
    const meta = normalizeCustomWordsMeta(CUSTOM_WORDS_META);
    const total = CUSTOM_WORDS.length;
    const used = CUSTOM_WORDS_USED ? CUSTOM_WORDS_USED.size : 0;
    const remaining = getUnusedCustomWords().length;
    const packsLabel = meta.packs.length ? `Пакетов: ${meta.packs.length}. ` : '';
    status.textContent = `${packsLabel}Слов: ${total}. Использовано: ${used}. Неиспользованных: ${remaining}.`;
    if (exportBtn) exportBtn.disabled = remaining === 0;
    renderCustomPackList();
}

// Загрузка пользовательских слов из localStorage
function loadCustomWordsFromStorage() {
    const raw = localStorage.getItem('alias-custom-words');
    if (!raw) return;
    try {
        CUSTOM_WORDS = JSON.parse(raw);
        const metaRaw = localStorage.getItem('alias-custom-words-meta');
        CUSTOM_WORDS_META = normalizeCustomWordsMeta(
            metaRaw ? JSON.parse(metaRaw) : { fileName: null, usedCount: 0, total: CUSTOM_WORDS.length }
        );
        CUSTOM_WORDS_META.total = CUSTOM_WORDS.length;
        const usedRaw = localStorage.getItem('alias-custom-words-used');
        if (usedRaw) {
            try { CUSTOM_WORDS_USED = new Set(JSON.parse(usedRaw)); } catch (_) { CUSTOM_WORDS_USED = new Set(); }
        } else {
            CUSTOM_WORDS_USED = new Set();
        }
    } catch (_) {
        CUSTOM_WORDS = null;
        CUSTOM_WORDS_META = { packs: [], fileName: null, usedCount: 0, total: 0 };
        CUSTOM_WORDS_USED = new Set();
    }
    renderCustomPackList();
}

// Загрузка настроек из localStorage
function normalizeGongTarget(value) {
    return value === 'host' || value === 'both' ? value : 'hall';
}

function isGongEnabled() {
    return settings.gongEnabled !== false;
}

function syncGongSettingsUI() {
    const enabled = isGongEnabled();
    const target = normalizeGongTarget(settings.gongTarget);
    const ge = document.getElementById('gong-enabled');
    const gt = document.getElementById('gong-target');
    const fe = document.getElementById('flexible-gong-enabled');
    const ft = document.getElementById('flexible-gong-target');
    if (ge) ge.checked = enabled;
    if (gt) gt.value = target;
    if (fe) fe.checked = enabled;
    if (ft) ft.value = target;
}

function persistGongSettings() {
    try {
        const raw = localStorage.getItem('alias-settings');
        const saved = raw ? JSON.parse(raw) : {};
        const next = Object.assign({}, saved, settings);
        next.gongEnabled = isGongEnabled();
        next.gongTarget = normalizeGongTarget(settings.gongTarget);
        localStorage.setItem('alias-settings', JSON.stringify(next));
    } catch (_) {}
}

function applyGongSettingsFromForm(enabledEl, targetEl) {
    if (enabledEl) settings.gongEnabled = !!enabledEl.checked;
    if (targetEl) settings.gongTarget = normalizeGongTarget(targetEl.value);
    persistGongSettings();
    syncGongSettingsUI();
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function setupGongSettingsListeners() {
    [
        ['gong-enabled', 'gong-target'],
        ['flexible-gong-enabled', 'flexible-gong-target']
    ].forEach((ids) => {
        const enabledEl = document.getElementById(ids[0]);
        const targetEl = document.getElementById(ids[1]);
        const onChange = () => applyGongSettingsFromForm(enabledEl, targetEl);
        if (enabledEl) enabledEl.addEventListener('change', onChange);
        if (targetEl) targetEl.addEventListener('change', onChange);
    });
}

function setupHostGongUnlock() {
    if (window.AliasGong && typeof window.AliasGong.attachUnlock === 'function') {
        window.AliasGong.attachUnlock(window);
    }
}

function triggerRoundGong() {
    if (gongPlayedThisTurn) return;
    gongPlayedThisTurn = true;
    if (!isGongEnabled()) return;
    if (typeof window.__aliasStandaloneHostTriggerGong === 'function') {
        window.__aliasStandaloneHostTriggerGong();
        return;
    }
    if (window.AliasGong && typeof window.AliasGong.play === 'function') {
        window.AliasGong.play();
    }
}

function loadSettings() {
    const savedSettings = localStorage.getItem('alias-settings');
    if (savedSettings) {
        settings = { ...settings, ...JSON.parse(savedSettings) };
    }
    settings.gongEnabled = settings.gongEnabled !== false;
    settings.gongTarget = normalizeGongTarget(settings.gongTarget);
    updateSettingsUI();
    updateMainInfoBanner();
}

// Сохранение настроек в localStorage
function saveSettings() {
    settings.gameTime = parseInt(document.getElementById('game-time').value);
    const sourceThemes = document.getElementById('source-themes');
    if (document.getElementById('source-custom').checked) {
        settings.wordSource = 'custom';
    } else if (sourceThemes && sourceThemes.checked) {
        settings.wordSource = 'themes';
    } else {
        settings.wordSource = 'builtin';
    }

    if (settings.wordSource === 'builtin') {
        settings.category = document.getElementById('category').value;
    } else if (settings.wordSource === 'custom') {
        settings.category = 'custom';
    } else {
        settings.category = 'theme';
    }

    const gongEnabledEl = document.getElementById('gong-enabled');
    const gongTargetEl = document.getElementById('gong-target');
    if (gongEnabledEl) settings.gongEnabled = !!gongEnabledEl.checked;
    if (gongTargetEl) settings.gongTarget = normalizeGongTarget(gongTargetEl.value);
    settings.gongEnabled = settings.gongEnabled !== false;
    settings.gongTarget = normalizeGongTarget(settings.gongTarget);

    localStorage.setItem('alias-settings', JSON.stringify(settings));
    syncGongSettingsUI();
    showNotification('Настройки сохранены!');
    showMainMenu();
    updateMainInfoBanner();
}

// Обновление UI настроек
function updateSettingsUI() {
    document.getElementById('game-time').value = settings.gameTime;
    
    // Восстанавливаем категорию только для встроенных слов
    if (settings.wordSource === 'builtin' && settings.category !== 'custom') {
        document.getElementById('category').value = settings.category;
    }
    
    updateWordSourceUI();
    updateHallBgStatus();
    updateGameBannerStatus();
    syncGongSettingsUI();
}

function emptyGameBannerPayload() {
    return { rev: 0, src: '', name: '' };
}

function readGameBannerStorageRaw() {
    try {
        const raw = localStorage.getItem(GAME_BANNER_STORAGE_KEY);
        if (!raw) return emptyGameBannerPayload();
        const data = JSON.parse(raw);
        return {
            rev: data.rev || 0,
            src: typeof data.src === 'string' ? data.src : '',
            name: data.name || ''
        };
    } catch (_) {
        return emptyGameBannerPayload();
    }
}

function persistGameBannerMeta(payload) {
    const meta = { rev: payload.rev || 0, name: payload.name || '' };
    try {
        localStorage.setItem(GAME_BANNER_STORAGE_KEY, JSON.stringify(meta));
        return true;
    } catch (_) {
        return false;
    }
}

function persistGameBannerFullFallback(payload) {
    try {
        localStorage.setItem(GAME_BANNER_STORAGE_KEY, JSON.stringify(payload));
        return true;
    } catch (_) {
        return false;
    }
}

function loadGameBannerPayload() {
    if (gameBannerMemory && (gameBannerMemory.src || gameBannerMemory.rev)) {
        return {
            rev: gameBannerMemory.rev || 0,
            src: gameBannerMemory.src || '',
            name: gameBannerMemory.name || ''
        };
    }
    const parsed = readGameBannerStorageRaw();
    gameBannerMemory = parsed;
    return parsed;
}

function pushGameBannerToHall() {
    window.__aliasBannerForceSync = true;
    if (typeof window.__aliasStandaloneHostPush === 'function') {
        window.__aliasStandaloneHostPush(null);
    }
    if (typeof window.__aliasStandaloneHostPushBanner === 'function') {
        window.__aliasStandaloneHostPushBanner();
    }
}

function persistGameBannerToStore(payload) {
    const store = window.AliasMediaStore;
    if (!store) {
        return Promise.resolve(payload.src ? persistGameBannerFullFallback(payload) : persistGameBannerMeta(payload));
    }
    if (typeof store.primeMemory === 'function') store.primeMemory(payload);
    const op = payload.src
        ? store.setBanner(payload)
        : store.clearBanner();
    return Promise.resolve(op)
        .then(function () {
            persistGameBannerMeta(payload);
            return true;
        })
        .catch(function () {
            if (payload.src) {
                if (persistGameBannerFullFallback(payload)) return true;
                showNotification('Не удалось сохранить баннер (слишком большой файл?)');
                return false;
            }
            persistGameBannerMeta(payload);
            return true;
        });
}

function hydrateGameBannerFromStore() {
    const parsed = readGameBannerStorageRaw();
    if (parsed.src) gameBannerMemory = parsed;
    else gameBannerMemory = { rev: parsed.rev || 0, src: '', name: parsed.name || '' };
    const store = window.AliasMediaStore;
    if (!store || typeof store.getBanner !== 'function') {
        return Promise.resolve(gameBannerMemory);
    }
    return store
        .getBanner()
        .then(function (stored) {
            if (stored && stored.src) {
                gameBannerMemory = stored;
                persistGameBannerMeta(stored);
                return gameBannerMemory;
            }
            if (parsed.src && typeof store.setBanner === 'function') {
                gameBannerMemory = parsed;
                return store.setBanner(parsed).then(function () {
                    persistGameBannerMeta(parsed);
                    return gameBannerMemory;
                });
            }
            if (typeof store.primeMemory === 'function') store.primeMemory(gameBannerMemory);
            return gameBannerMemory;
        })
        .catch(function () {
            return gameBannerMemory;
        });
}

function saveGameBannerPayload(payload) {
    const next = {
        rev: payload.rev || Date.now(),
        src: payload.src || '',
        name: payload.name || ''
    };
    gameBannerMemory = next;
    if (window.AliasMediaStore && typeof window.AliasMediaStore.primeMemory === 'function') {
        window.AliasMediaStore.primeMemory(next);
    }
    persistGameBannerMeta(next);
    window.__aliasBannerForceSync = true;
    persistGameBannerToStore(next).then(function (ok) {
        if (ok === false) return;
        pushGameBannerToHall();
    });
    return true;
}

function updateGameBannerStatus() {
    const statusEl = document.getElementById('game-banner-status');
    const previewEl = document.getElementById('game-banner-preview');
    const clearBtn = document.getElementById('game-banner-clear-btn');
    const payload = loadGameBannerPayload();
    const has = !!(payload.src && payload.rev);
    if (clearBtn) clearBtn.disabled = !has;
    if (statusEl) {
        statusEl.textContent = has
            ? 'Баннер: ' + (payload.name || 'изображение')
            : 'Баннер не задан.';
    }
    if (previewEl) {
        previewEl.textContent = '';
        if (has) {
            previewEl.classList.remove('hidden');
            previewEl.setAttribute('aria-hidden', 'false');
            const img = document.createElement('img');
            img.src = payload.src;
            img.alt = 'Превью баннера';
            previewEl.appendChild(img);
        } else {
            previewEl.classList.add('hidden');
            previewEl.setAttribute('aria-hidden', 'true');
        }
    }
}

function pickGameBannerFile() {
    const inp = document.getElementById('game-banner-file-input');
    if (inp) inp.click();
}

function onGameBannerFilePicked(ev) {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    if (!file.type || file.type.indexOf('image/') !== 0) {
        showNotification('Выберите файл изображения');
        return;
    }
    if (file.size > GAME_BANNER_MAX_FILE_BYTES) {
        showNotification('Файл слишком большой (макс. ~1 МБ). Сожмите изображение.');
        return;
    }
    const reader = new FileReader();
    reader.onload = function () {
        const payload = {
            rev: Date.now(),
            src: reader.result,
            name: file.name
        };
        if (!saveGameBannerPayload(payload)) return;
        updateGameBannerStatus();
        showNotification('Баннер сохранён');
        if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
    };
    reader.onerror = function () {
        showNotification('Не удалось прочитать файл');
    };
    reader.readAsDataURL(file);
}

function clearGameBanner() {
    const payload = { rev: Date.now(), src: '', name: '' };
    if (!saveGameBannerPayload(payload)) return;
    updateGameBannerStatus();
    showNotification('Баннер убран');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function setupGameBannerControls() {
    const pickBtn = document.getElementById('game-banner-pick-btn');
    const clearBtn = document.getElementById('game-banner-clear-btn');
    const inp = document.getElementById('game-banner-file-input');
    if (pickBtn) pickBtn.addEventListener('click', pickGameBannerFile);
    if (clearBtn) clearBtn.addEventListener('click', clearGameBanner);
    if (inp) inp.addEventListener('change', onGameBannerFilePicked);
    updateGameBannerStatus();
}

function normalizeHallBgFileName(name) {
    const base = String(name || '')
        .trim()
        .replace(/\\/g, '/')
        .split('/')
        .pop();
    if (!base || base === 'manifest.json' || base === 'manifest.js' || base.indexOf('..') >= 0) return '';
    return base;
}

function uniqueHallBgNames(names) {
    const seen = new Set();
    const out = [];
    (names || []).forEach((name) => {
        const base = normalizeHallBgFileName(name);
        if (!base || seen.has(base)) return;
        seen.add(base);
        out.push(base);
    });
    return out;
}

function getDefaultHallBgFileList() {
    return uniqueHallBgNames(window.ALIAS_BG_MANIFEST);
}

function readHallBgOverride() {
    try {
        const raw = localStorage.getItem(HALL_BG_STORAGE_KEY);
        if (raw == null) return null;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return null;
        return uniqueHallBgNames(parsed);
    } catch (_) {
        return null;
    }
}

function writeHallBgOverride(names) {
    try {
        localStorage.setItem(HALL_BG_STORAGE_KEY, JSON.stringify(uniqueHallBgNames(names)));
    } catch (_) {}
}

function getHallBgFileList() {
    const override = readHallBgOverride();
    if (override) return override;
    return getDefaultHallBgFileList();
}

function refreshHallBgUiAndSync() {
    updateHallBgStatus();
    renderHallBgChoice();
    pushHallBackgroundSync();
}

function resetHallBackgrounds() {
    try {
        localStorage.removeItem(HALL_BG_STORAGE_KEY);
    } catch (_) {}
    try {
        localStorage.setItem(HALL_BG_CHOICE_KEY, 'random');
    } catch (_) {}
    showNotification('Фоны сброшены к встроенным');
    refreshHallBgUiAndSync();
}

function deleteHallBackground(name) {
    const base = normalizeHallBgFileName(name);
    if (!base) return;
    const next = getHallBgFileList().filter((n) => n !== base);
    writeHallBgOverride(next);
    showNotification('Фон удалён');
    const choice = getHallBgChoice();
    if (choice === base) {
        setHallBgChoice('random');
        return;
    }
    refreshHallBgUiAndSync();
}

function hallBgChoiceLabel(name) {
    const key = String(name || '').toLowerCase();
    if (HALL_BG_LABELS[key]) return HALL_BG_LABELS[key];
    return String(name || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') || 'Фон';
}

function isSpecialHallBgChoice(choice) {
    return choice === 'random' || choice === 'none';
}

function getHallBgChoice() {
    let choice = 'random';
    try {
        const raw = localStorage.getItem(HALL_BG_CHOICE_KEY);
        if (raw) choice = String(raw);
    } catch (_) {}
    if (!isSpecialHallBgChoice(choice) && !getHallBgFileList().includes(choice)) {
        choice = 'random';
        try {
            localStorage.setItem(HALL_BG_CHOICE_KEY, choice);
        } catch (_) {}
    }
    return choice;
}

function pushHallBackgroundSync() {
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function setHallBgChoice(choice) {
    const list = getHallBgFileList();
    let next = 'random';
    if (choice === 'none' || choice === 'random') next = choice;
    else if (choice && list.includes(choice)) next = choice;
    try {
        localStorage.setItem(HALL_BG_CHOICE_KEY, next);
    } catch (_) {}
    renderHallBgChoice();
    pushHallBackgroundSync();
}

function renderHallBgChoice() {
    const root = document.getElementById('hall-bg-choice');
    if (!root) return;
    const list = getHallBgFileList();
    const current = getHallBgChoice();
    const items = [
        { id: 'random', label: 'Случайный', file: '', kind: 'random' },
        { id: 'none', label: 'Без фона', file: '', kind: 'none' }
    ].concat(list.map((name) => ({ id: name, label: hallBgChoiceLabel(name), file: name, kind: 'file' })));
    root.textContent = '';
    items.forEach((item) => {
        const wrap = document.createElement('div');
        wrap.className = 'hall-bg-option-wrap';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'hall-bg-option' + (item.id === current ? ' is-selected' : '');
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', item.id === current ? 'true' : 'false');
        btn.setAttribute(
            'aria-label',
            item.file ? item.label + ', ' + item.file : item.label
        );
        if (item.file) {
            const img = document.createElement('img');
            img.alt = '';
            img.src = 'bg/' + encodeURIComponent(item.file);
            btn.appendChild(img);
        } else {
            const mark = document.createElement('span');
            mark.className =
                item.kind === 'none' ? 'hall-bg-option-none' : 'hall-bg-option-random';
            mark.setAttribute('aria-hidden', 'true');
            btn.appendChild(mark);
        }
        const cap = document.createElement('span');
        cap.className = 'hall-bg-option-label';
        cap.textContent = item.label;
        btn.appendChild(cap);
        btn.addEventListener('click', () => setHallBgChoice(item.id));
        wrap.appendChild(btn);
        if (item.file) {
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'hall-bg-option-delete';
            del.setAttribute('aria-label', 'Удалить фон ' + item.label);
            del.textContent = '×';
            del.addEventListener('click', (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                deleteHallBackground(item.file);
            });
            wrap.appendChild(del);
        }
        root.appendChild(wrap);
    });
}

function updateHallBgStatus() {
    const el = document.getElementById('hall-bg-status');
    if (!el) return;
    const list = getHallBgFileList();
    if (!list.length) {
        el.textContent =
            'Фоны не заданы. Положите картинки в папку bg и нажмите «Обновить фоны» (или допишите имена в bg/manifest.js).';
        return;
    }
    const preview = list.length > 2 ? list.slice(0, 2).join(', ') + ' и ещё ' + (list.length - 2) : list.join(', ');
    el.textContent = 'Фонов: ' + list.length + ' — ' + preview;
}

function reloadHallBgManifestScript() {
    return new Promise((resolve) => {
        const prev = document.getElementById('alias-bg-manifest-loader-host');
        if (prev) prev.remove();
        const s = document.createElement('script');
        s.id = 'alias-bg-manifest-loader-host';
        s.src = 'bg/manifest.js?_=' + Date.now();
        s.onload = () => resolve();
        s.onerror = () => resolve();
        document.head.appendChild(s);
    });
}

function pickHallBackgroundFiles() {
    const inp = document.getElementById('hall-bg-file-input');
    if (inp) inp.click();
}

function onHallBackgroundFilesPicked(ev) {
    const files = Array.from(ev.target.files || []);
    const names = uniqueHallBgNames(files.map((f) => f.name));
    if (!names.length) return;
    writeHallBgOverride(names);
    showNotification('Список фонов обновлён: ' + names.length);
    refreshHallBgUiAndSync();
    ev.target.value = '';
}

function setupHallBackgroundControls() {
    const btn = document.getElementById('hall-bg-refresh-btn');
    const resetBtn = document.getElementById('hall-bg-reset-btn');
    const inp = document.getElementById('hall-bg-file-input');
    if (btn) btn.addEventListener('click', pickHallBackgroundFiles);
    if (resetBtn) resetBtn.addEventListener('click', resetHallBackgrounds);
    if (inp) inp.addEventListener('change', onHallBackgroundFilesPicked);
    updateHallBgStatus();
    renderHallBgChoice();
}

function builtinCategoryName(key) {
    const map = {
        'general': 'Общие слова',
        'professions': 'Профессии',
        'animals': 'Животные',
        'sport': 'Спорт',
        'food': 'Еда',
        'cities': 'Города',
        'custom': 'Пользовательские',
        'theme': 'По темам'
    };
    return map[key] || key;
}

// Навигация между экранами
function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(screen => {
        screen.classList.remove('active');
    });
    document.getElementById(screenId).classList.add('active');
    if (screenId === 'flexible-tournament-setup' && typeof renderFlexibleTeamsList === 'function') {
        renderFlexibleTeamsList();
    }
    if (typeof updateHostPlayingScoreboard === 'function') {
        updateHostPlayingScoreboard();
    }
}

// Сброс UI и таймеров перед сменой режима/экрана
function resetGameUI() {
    closeCustomWordPackDepletedOverlay();
    // Останавливаем любые таймеры
    if (gameState && gameState.timerInterval) {
        clearInterval(gameState.timerInterval);
        gameState.timerInterval = null;
    }
    if (competitiveState && competitiveState.prepTimer) {
        clearInterval(competitiveState.prepTimer);
        competitiveState.prepTimer = null;
    }

    // Сбрасываем базовое состояние игры (не запущена)
    gameState.isPlaying = false;
    gameState.isPaused = false;
    gameState.currentWordIndex = 0;
    gameState.correctAnswers = 0;
    gameState.skippedWords = 0;
    gameState.score = 0;
    gameState.words = [];
    gameState.correctWords = [];
    gameState.skippedWordsList = [];
    gameState.timeLimit = settings.gameTime;
    gameState.timeRemaining = settings.gameTime;
    gameState.maxSkipsAllowed = 0;
    gameState.skipsRemaining = 0;
    gameState.awaitingCustomWordPack = false;
    gameState.timerNeverStarted = false;

    // Сбрасываем визуальные элементы игрового экрана
    const timerElement = document.getElementById('timer');
    const progressElement = document.getElementById('progress-fill');
    const scoreEl = document.getElementById('current-score');
    const wordEl = document.getElementById('current-word');
    const wordNumEl = document.getElementById('current-word-number');
    const correctWordsContainer = document.getElementById('correct-words-list');
    const skippedWordsContainer = document.getElementById('skipped-words-list');
    const correctCount = document.getElementById('correct-count');
    const skippedCount = document.getElementById('skipped-count');

    if (timerElement) {
        timerElement.textContent = String(settings.gameTime);
        timerElement.style.color = '';
    }
    if (progressElement) {
        progressElement.style.width = '100%';
        progressElement.style.background = '';
    }
    if (scoreEl) scoreEl.textContent = '0';
    if (wordEl) wordEl.textContent = '';
    if (wordNumEl) wordNumEl.textContent = '0';
    const wordStatWrap = document.getElementById('host-word-stat-wrap');
    if (wordStatWrap) wordStatWrap.style.display = '';
    if (correctWordsContainer) correctWordsContainer.innerHTML = '';
    if (skippedWordsContainer) skippedWordsContainer.innerHTML = '';
    if (correctCount) correctCount.textContent = '0';
    if (skippedCount) skippedCount.textContent = '0';

    // Скрываем подготовку
    const prep = document.getElementById('competitive-prep');
    if (prep) prep.style.display = 'none';

    // Скрываем/показываем соревновательное табло по необходимости
    const sb = document.getElementById('competitive-scoreboard');
    if (sb) sb.style.display = 'none';
}

function showMainMenu() {
    // При входе в главное меню выходим из соревновательного режима
    closeCustomWordPackDepletedOverlay();
    pendingGameStart = null;
    competitiveState.isCompetitiveMode = false;
    flexibleTournamentState.isFlexibleMode = false;
    pairGameState.mode = null;
    pairGameState.currentLeg = 0;
    pairGameState.legs = [];
    const sb = document.getElementById('competitive-scoreboard');
    if (sb) sb.style.display = 'none';
    const prep = document.getElementById('competitive-prep');
    if (prep) prep.style.display = 'none';
    const pairBadge = document.getElementById('pair-leg-badge');
    if (pairBadge) pairBadge.classList.add('hidden');
    showScreen('main-menu');
}
function showSettings() {
    updateSettingsUI();
    updateCustomPackStatus();
    updateThemePackStatus();
    showScreen('settings');
}
function showRules() { showScreen('rules'); }

function startSingleGame() {
    if (!ensureThemeSelectedForGame('single')) return;
    pairGameState.mode = null;
    pairGameState.currentLeg = 0;
    pairGameState.legs = [];
    startGame();
}

function pairCircleCount() {
    const c = parseInt(pairGameState.circles, 10);
    if (Number.isNaN(c) || c < 1) return 1;
    return Math.min(c, PAIR_MAX_CIRCLES);
}

function pairTotalTurns() {
    return pairCircleCount() * 2;
}

function pairPlayerLabel(playerIndex) {
    return playerIndex % 2 === 0 ? 'Первый Игрок' : 'Второй Игрок';
}

function emptyPairLeg() {
    return {
        score: 0,
        correctAnswers: 0,
        skippedWords: 0,
        correctWords: [],
        skippedWordsList: [],
        duration: 0
    };
}

function aggregatePairPlayer(playerIndex) {
    const acc = emptyPairLeg();
    const legs = pairGameState.legs || [];
    for (let i = playerIndex; i < legs.length; i += 2) {
        const leg = legs[i];
        if (!leg) continue;
        acc.score += leg.score || 0;
        acc.correctAnswers += leg.correctAnswers || 0;
        acc.skippedWords += leg.skippedWords || 0;
        acc.duration += leg.duration || 0;
        if (Array.isArray(leg.correctWords)) acc.correctWords.push(...leg.correctWords);
        if (Array.isArray(leg.skippedWordsList)) acc.skippedWordsList.push(...leg.skippedWordsList);
    }
    return acc;
}

function readPairLobbySettings() {
    const ms = document.getElementById('pair-max-skips');
    const rc = document.getElementById('pair-circles');
    if (ms) {
        const v = parseInt(ms.value, 10);
        pairGameState.maxSkipsPerPlayer = !Number.isNaN(v) && v > 0 ? Math.min(v, 999) : 0;
    }
    if (rc) {
        const c = parseInt(rc.value, 10);
        pairGameState.circles = !Number.isNaN(c) && c >= 1 ? Math.min(c, PAIR_MAX_CIRCLES) : 1;
    }
}

function showPairLobby() {
    pairGameState.mode = 'pair';
    pairGameState.currentLeg = 0;
    pairGameState.legs = [];
    const ms = document.getElementById('pair-max-skips');
    const rc = document.getElementById('pair-circles');
    if (ms) ms.value = pairGameState.maxSkipsPerPlayer > 0 ? String(pairGameState.maxSkipsPerPlayer) : '';
    if (rc) rc.value = String(pairCircleCount());
    showScreen('pair-lobby');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function confirmPairLobby() {
    if (pairGameState.mode !== 'pair') pairGameState.mode = 'pair';
    readPairLobbySettings();
    pairGameState.currentLeg = 0;
    pairGameState.legs = [];
    startGame();
}

function cancelPairLobby() {
    readPairLobbySettings();
    pairGameState.mode = null;
    pairGameState.currentLeg = 0;
    pairGameState.legs = [];
    showMainMenu();
}

function startPairGame() {
    if (!ensureThemeSelectedForGame('pair')) return;
    showPairLobby();
}

function snapshotPairLegFromGameState() {
    return {
        score: Math.round(gameState.score),
        correctAnswers: gameState.correctAnswers,
        skippedWords: gameState.skippedWords,
        correctWords: (gameState.correctWords || []).slice(),
        skippedWordsList: (gameState.skippedWordsList || []).slice(),
        duration: Math.round((Date.now() - (gameState.startTime || Date.now())) / 1000)
    };
}

function stopGameTimers() {
    if (gameState && gameState.timerInterval) {
        clearInterval(gameState.timerInterval);
        gameState.timerInterval = null;
    }
    if (competitiveState && competitiveState.prepTimer) {
        clearInterval(competitiveState.prepTimer);
        competitiveState.prepTimer = null;
    }
}

function finalizePairLegOrShowResults() {
    const legSnapshot = snapshotPairLegFromGameState();
    gameState.awaitingCustomWordPack = false;
    gameState.finalWordPhase = false;
    gameState.isPlaying = false;
    gameState.isPaused = false;
    stopGameTimers();

    if (settings.wordSource === 'custom' && CUSTOM_WORDS) {
        markWordsAsUsed();
    } else if (settings.wordSource === 'themes' && activeThemeId) {
        markThemeWordsAsUsed();
    }

    pairGameState.legs[pairGameState.currentLeg] = legSnapshot;

    const nextLeg = pairGameState.currentLeg + 1;
    if (nextLeg < pairTotalTurns()) {
        pairGameState.currentLeg = nextLeg;
        showPairSwapScreen();
        return;
    }

    showPairCombinedResults();
}

function showPairSwapScreen() {
    const finishedIndex = Math.max(0, pairGameState.currentLeg - 1);
    const finished = pairGameState.legs[finishedIndex] || emptyPairLeg();
    const finishedLabel = pairPlayerLabel(finishedIndex);
    const nextLabel = pairPlayerLabel(pairGameState.currentLeg);
    const circles = pairCircleCount();
    const nextCircle = Math.floor(pairGameState.currentLeg / 2) + 1;
    const correct = finished.correctAnswers != null ? finished.correctAnswers : 0;
    const skipped = finished.skippedWords != null ? finished.skippedWords : 0;
    const correctWords = Array.isArray(finished.correctWords) ? finished.correctWords : [];
    const skippedWords = Array.isArray(finished.skippedWordsList) ? finished.skippedWordsList : [];

    const titleEl = document.getElementById('pair-swap-title');
    const leadEl = document.getElementById('pair-swap-lead');
    const labelEl = document.getElementById('pair-swap-leg-label');
    const startBtn = document.getElementById('pair-swap-start-btn');
    if (titleEl) titleEl.textContent = 'Смена объясняющего';
    if (labelEl) labelEl.textContent = finishedLabel;
    if (leadEl) {
        let circleNote = '';
        if (circles > 1 && pairGameState.currentLeg % 2 === 0) {
            circleNote = ` Дальше круг ${nextCircle} из ${circles}.`;
        } else if (circles > 1) {
            circleNote = ` Круг ${nextCircle} из ${circles}.`;
        }
        leadEl.textContent = `${finishedLabel} завершил ход.${circleNote} Когда ${nextLabel} готов — нажмите кнопку ниже (на экране зала тоже отображается ожидание).`;
    }
    if (startBtn) startBtn.textContent = `${nextLabel} готов — начать`;

    const scoreEl = document.getElementById('pair-swap-leg1-score');
    const metaEl = document.getElementById('pair-swap-leg1-meta');
    if (scoreEl) scoreEl.textContent = String(finished.score != null ? finished.score : 0);
    if (metaEl) metaEl.textContent = `${correct} угадано · ${skipped} пропущено`;

    const correctCountEl = document.getElementById('pair-swap-correct-count');
    const skippedCountEl = document.getElementById('pair-swap-skipped-count');
    if (correctCountEl) correctCountEl.textContent = String(correctWords.length);
    if (skippedCountEl) skippedCountEl.textContent = String(skippedWords.length);

    const correctListEl = document.getElementById('pair-swap-correct-words');
    const skippedListEl = document.getElementById('pair-swap-skipped-words');
    if (correctListEl) {
        correctListEl.innerHTML = correctWords.length
            ? correctWords.map((w) => `<span class="word-item correct">${w}</span>`).join('')
            : '<span class="no-words">Нет отгаданных слов</span>';
    }
    if (skippedListEl) {
        skippedListEl.innerHTML = skippedWords.length
            ? skippedWords.map((w) => `<span class="word-item skipped">${w}</span>`).join('')
            : '<span class="no-words">Нет пропущенных слов</span>';
    }

    showScreen('pair-swap-screen');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function startPairLeg2() {
    if (pairGameState.mode !== 'pair') return;
    if (pairGameState.currentLeg < 1 || pairGameState.currentLeg >= pairTotalTurns()) return;
    startGame();
}

function endPairGameEarly() {
    if (pairGameState.mode !== 'pair') return;
    showPairCombinedResults();
}

function showPairCombinedResults() {
    const leg0 = aggregatePairPlayer(0);
    const leg1 = aggregatePairPlayer(1);
    const totalScore = leg0.score + leg1.score;
    const totalCorrect = leg0.correctAnswers + leg1.correctAnswers;
    const totalSkipped = leg0.skippedWords + leg1.skippedWords;
    const totalDuration = leg0.duration + leg1.duration;

    const titleEl = document.getElementById('results-title');
    if (titleEl) titleEl.textContent = 'Результаты игры на двоих';

    const breakdown = document.getElementById('pair-results-breakdown');
    if (breakdown) breakdown.classList.remove('hidden');

    const leg1Score = document.getElementById('pair-leg1-score');
    const leg2Score = document.getElementById('pair-leg2-score');
    const leg1Meta = document.getElementById('pair-leg1-meta');
    const leg2Meta = document.getElementById('pair-leg2-meta');
    if (leg1Score) leg1Score.textContent = String(leg0.score);
    if (leg2Score) leg2Score.textContent = String(leg1.score);
    if (leg1Meta) leg1Meta.textContent = '';
    if (leg2Meta) leg2Meta.textContent = '';
    const pairTotalHost = document.getElementById('pair-total-score-host');
    if (pairTotalHost) pairTotalHost.textContent = String(totalScore);

    document.getElementById('final-score').textContent = totalScore;
    document.getElementById('correct-answers').textContent = totalCorrect;
    document.getElementById('skipped-words').textContent = totalSkipped;
    document.getElementById('game-time-result').textContent = totalDuration + ' секунд';
    document.getElementById('game-category-result').textContent = getCategoryDisplayName(
        gameState.category,
        gameState.themeName
    );

    const resultsStats = document.querySelector('#results .results-stats');
    const resultsDetails = document.querySelector('#results .results-details');
    const timeResultRow = document.getElementById('game-time-result');
    if (resultsStats) resultsStats.classList.add('hidden');
    if (resultsDetails && timeResultRow) {
        const timeP = timeResultRow.closest('p');
        if (timeP) timeP.classList.add('hidden');
    }

    displayPairWordsLists(leg0, leg1);

    const newBtn = document.getElementById('results-new-game-btn');
    if (newBtn) newBtn.textContent = 'Новая игра на двоих';

    saveGameResults(totalScore, totalCorrect, totalSkipped, totalDuration);

    const pairBadge = document.getElementById('pair-leg-badge');
    if (pairBadge) pairBadge.classList.add('hidden');

    showScreen('results');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function displayPairWordsLists(leg0, leg1) {
    const correctWordsContainer = document.getElementById('correct-words-list');
    const skippedWordsContainer = document.getElementById('skipped-words-list');
    const correctCount = document.getElementById('correct-count');
    const skippedCount = document.getElementById('skipped-count');
    const allCorrect = leg0.correctWords.concat(leg1.correctWords);
    const allSkipped = leg0.skippedWordsList.concat(leg1.skippedWordsList);

    if (correctCount) correctCount.textContent = allCorrect.length;
    if (skippedCount) skippedCount.textContent = allSkipped.length;

    setPairWordsContainersMode(true);

    const renderLegBlock = (label, words, cls) => {
        const tags = words.length
            ? words.map((w) => `<span class="word-item ${cls}">${w}</span>`).join('')
            : '<span class="no-words">нет</span>';
        return `<div class="pair-words-leg"><div class="pair-words-leg-label">${label}</div><div class="pair-words-tags">${tags}</div></div>`;
    };

    if (correctWordsContainer) {
        correctWordsContainer.innerHTML =
            renderLegBlock('Первый Игрок', leg0.correctWords, 'correct') +
            renderLegBlock('Второй Игрок', leg1.correctWords, 'correct');
    }
    if (skippedWordsContainer) {
        skippedWordsContainer.innerHTML =
            renderLegBlock('Первый Игрок', leg0.skippedWordsList, 'skipped') +
            renderLegBlock('Второй Игрок', leg1.skippedWordsList, 'skipped');
    }
}

function setPairWordsContainersMode(isPair) {
    ['correct-words-list', 'skipped-words-list'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('words-container--pair', isPair);
    });
}

function resetPairResultsUi() {
    const titleEl = document.getElementById('results-title');
    if (titleEl) titleEl.textContent = 'Результаты игры';
    const breakdown = document.getElementById('pair-results-breakdown');
    if (breakdown) breakdown.classList.add('hidden');
    const newBtn = document.getElementById('results-new-game-btn');
    if (newBtn) newBtn.textContent = 'Новый раунд';
    setPairWordsContainersMode(false);
    const resultsStats = document.querySelector('#results .results-stats');
    if (resultsStats) resultsStats.classList.remove('hidden');
    const timeResultRow = document.getElementById('game-time-result');
    if (timeResultRow) {
        const timeP = timeResultRow.closest('p');
        if (timeP) timeP.classList.remove('hidden');
    }
}

// Начало игры
function startGame() {
    if (settings.wordSource === 'custom') {
        if (!CUSTOM_WORDS) {
            showNotification('Загрузите файл со словами в настройках');
            showSettings();
            return;
        }
        if (!CUSTOM_WORDS.length) {
            showNotification('Файл со словами пуст');
            showSettings();
            return;
        }
    }

    if (settings.wordSource === 'themes') {
        if (!THEME_PACKS.length) {
            showNotification('Загрузите темы в настройках');
            showSettings();
            return;
        }
        const isPairContinuation =
            pairGameState.mode === 'pair' && pairGameState.currentLeg > 0 && pairGameState.legs[0];
        if (!activeThemeId || !getThemeById(activeThemeId)) {
            if (!isPairContinuation) {
                if (!pendingGameStart) pendingGameStart = 'resume';
                showThemePicker();
                return;
            }
        }
    }

    const themeMeta = settings.wordSource === 'themes' && activeThemeId ? getThemeById(activeThemeId) : null;

    // Определяем настройки для игры
    let gameTime, category;

    if (tournamentState.isTournamentMode) {
        gameTime = parseInt(document.getElementById('tournament-game-time').value);
        category = resolveGameCategory();
    } else if (flexibleTournamentState.isFlexibleMode) {
        readFlexibleSettingsFromForm();
        const ftSel = document.getElementById('flexible-tournament-time');
        gameTime = ftSel ? parseInt(ftSel.value, 10) : flexibleTournamentState.gameTime || 60;
        if (Number.isNaN(gameTime) || gameTime <= 0) gameTime = 60;
        flexibleTournamentState.gameTime = gameTime;
        writeFlexibleTournamentToStorage();
        category = resolveGameCategory();
    } else if (competitiveState.isCompetitiveMode) {
        gameTime = settings.gameTime;
        category = resolveGameCategory();
    } else if (pairGameState.mode === 'pair') {
        gameTime = settings.gameTime;
        category = resolveGameCategory();
    } else {
        gameTime = settings.gameTime;
        category = resolveGameCategory();
    }

    const WORDS_BATCH_SIZE = 50;
    const words = getWordsForCurrentSource(category, WORDS_BATCH_SIZE);

    let maxSkipsAllowed = 0;
    let skipsRemaining = 0;
    if (flexibleTournamentState.isFlexibleMode) {
        const lim = parseInt(flexibleTournamentState.maxSkipsPerTurn, 10) || 0;
        if (lim > 0) {
            maxSkipsAllowed = lim;
            skipsRemaining = lim;
        }
    } else if (pairGameState.mode === 'pair') {
        const lim = parseInt(pairGameState.maxSkipsPerPlayer, 10) || 0;
        if (lim > 0) {
            maxSkipsAllowed = lim;
            skipsRemaining = lim;
        }
    }

    if (!words.length && isPackWordSource()) {
        gameState = {
            isPlaying: true,
            isPaused: true,
            awaitingCustomWordPack: true,
            timerNeverStarted: true,
            currentWordIndex: 0,
            correctAnswers: 0,
            skippedWords: 0,
            totalWords: 0,
            timeLimit: gameTime,
            timeRemaining: gameTime,
            words: [],
            category: category,
            themeName: themeMeta ? themeMeta.name : null,
            themeId: themeMeta ? themeMeta.id : null,
            themeCover: resolveRoundCover(themeMeta),
            startTime: Date.now(),
            timerInterval: null,
            score: 0,
            correctWords: [],
            skippedWordsList: [],
            maxSkipsAllowed,
            skipsRemaining,
            finalWordPhase: false
        };
        showScreen('game-screen');
        updateGameUI();
        const prep = document.getElementById('competitive-prep');
        if (prep) prep.style.display = 'none';
        showCurrentWord();
        openCustomWordPackDepletedOverlay();
        showNotification(
            settings.wordSource === 'themes'
                ? 'Слова в теме закончились — загрузите дополнение'
                : 'Слова в пакете закончились — загрузите новый файл'
        );
        if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
        return;
    }

    gameState = {
        isPlaying: true,
        isPaused: false,
        awaitingCustomWordPack: false,
        timerNeverStarted: false,
        currentWordIndex: 0,
        correctAnswers: 0,
        skippedWords: 0,
        totalWords: 0,
        timeLimit: gameTime,
        timeRemaining: gameTime,
        words: words,
        category: category,
        themeName: themeMeta ? themeMeta.name : null,
        themeId: themeMeta ? themeMeta.id : null,
        themeCover: resolveRoundCover(themeMeta),
        startTime: Date.now(),
        timerInterval: null,
        score: 0,
        correctWords: [],
        skippedWordsList: [],
        maxSkipsAllowed,
        skipsRemaining,
        finalWordPhase: false
    };
    
    showScreen('game-screen');
    updateGameUI();
    if (competitiveState.isCompetitiveMode) {
        // перед стартом даем 3 секунды подготовки
        startCompetitivePreparation();
    } else if (pairGameState.mode === 'pair') {
        startTimer();
        showCurrentWord();
    } else {
        const ftTurn = flexibleTournamentState.isFlexibleMode ? getFlexibleCurrentTurn() : null;
        const prepLabel = ftTurn ? `${ftTurn.team.name} — ${ftTurn.playerName}` : null;
        startRoundPreparation(3, prepLabel, () => {
            startTimer();
            showCurrentWord();
        });
    }
    updatePairLegBadge();
}

// Получение слов из выбранного источника
function getWordsForCurrentSource(category, count) {
    if (settings.wordSource === 'custom' && CUSTOM_WORDS) {
        const words = CUSTOM_WORDS;
        if (!words.length) return [];

        const remaining = words.filter((w) => !CUSTOM_WORDS_USED.has(w));
        if (remaining.length === 0) return [];
        const shuffled = [...remaining].sort(() => 0.5 - Math.random());
        return shuffled.slice(0, Math.min(count, remaining.length));
    }
    if (settings.wordSource === 'themes' && activeThemeId) {
        const remaining = getUnusedThemeWords(activeThemeId);
        if (!remaining.length) return [];
        const shuffled = [...remaining].sort(() => 0.5 - Math.random());
        return shuffled.slice(0, Math.min(count, remaining.length));
    }
    return window.getWordsForGame(category, count);
}

// Запуск таймера
function startTimer() {
    if (gameState.timerInterval) {
        clearInterval(gameState.timerInterval);
        gameState.timerInterval = null;
    }
    gongPlayedThisTurn = false;
    gameState.timerInterval = setInterval(() => {
        if (!gameState.isPaused) {
            gameState.timeRemaining--;
            updateTimer();
            if (gameState.timeRemaining <= 0) {
                triggerRoundGong();
                if (isFlexibleActiveRound()) {
                    onFlexibleTimeExpired();
                } else {
                    endGame();
                }
            }
        }
    }, 1000);
}

// Универсальная подготовка к раунду (обратный отсчет перед стартом)
function startRoundPreparation(seconds, playerName, onComplete, options) {
    const prep = document.getElementById('competitive-prep');
    const nameEl = document.getElementById('prep-player-name');
    const countdownEl = document.getElementById('prep-countdown');
    const titleEl = prep ? prep.querySelector('.prep-title') : null;
    const defaultTitle = titleEl ? titleEl.textContent : 'Подготовка';
    if (titleEl) titleEl.textContent = options && options.title ? options.title : 'Подготовка';
    if (nameEl) nameEl.textContent = playerName ? String(playerName) : '';
    let left = Math.max(0, parseInt(seconds, 10) || 0);
    if (countdownEl) countdownEl.textContent = String(left);
    if (prep) prep.style.display = '';
    if (typeof updateHostPlayingScoreboard === 'function') updateHostPlayingScoreboard();
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
    if (competitiveState && competitiveState.prepTimer) {
        clearInterval(competitiveState.prepTimer);
    }
    if (left === 0) {
        if (prep) prep.style.display = 'none';
        if (titleEl) titleEl.textContent = defaultTitle;
        if (typeof updateHostPlayingScoreboard === 'function') updateHostPlayingScoreboard();
        if (typeof onComplete === 'function') onComplete();
        if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
        return;
    }
    competitiveState.prepTimer = setInterval(() => {
        left--;
        if (countdownEl) countdownEl.textContent = String(Math.max(left, 0));
        if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
        if (left <= 0) {
            clearInterval(competitiveState.prepTimer);
            competitiveState.prepTimer = null;
            if (prep) prep.style.display = 'none';
            if (titleEl) titleEl.textContent = defaultTitle;
            if (typeof updateHostPlayingScoreboard === 'function') updateHostPlayingScoreboard();
            if (typeof onComplete === 'function') onComplete();
        }
    }, 1000);
}

// Обновление таймера
function updateTimer() {
    const timerElement = document.getElementById('timer');
    const progressElement = document.getElementById('progress-fill');
    timerElement.textContent = gameState.timeRemaining;
    const progress = (gameState.timeRemaining / gameState.timeLimit) * 100;
    progressElement.style.width = progress + '%';
    if (gameState.timeRemaining <= 10) {
        timerElement.style.color = '#f44336';
        progressElement.style.background = 'linear-gradient(90deg, #f44336, #d32f2f)';
    } else {
        timerElement.style.color = '';
        progressElement.style.background = '';
    }
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

// Показ текущего слова
function showCurrentWord() {
    const wordElement = document.getElementById('current-word');
    if (gameState.currentWordIndex < gameState.words.length) {
        const current = gameState.words[gameState.currentWordIndex];
        if (wordElement) wordElement.textContent = current;
        const wn = document.getElementById('current-word-number');
        if (wn) wn.textContent = gameState.currentWordIndex + 1;
        // Немедленно помечаем слово как использованное (для пользовательских пакетов)
        markWordAsUsedImmediate(current);
    } else {
        if (wordElement) {
            wordElement.textContent = gameState.awaitingCustomWordPack ? '—' : '';
        }
    }
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function isFlexibleActiveRound() {
    return !!(
        flexibleTournamentState.isFlexibleMode &&
        flexibleTournamentState.roundTeamIndices &&
        flexibleTournamentState.roundTeamIndices.length
    );
}

function isFlexibleGuessLastWordAllowed() {
    return !!(flexibleTournamentState && flexibleTournamentState.allowGuessLastWord);
}

function hideFlexibleCurrentWordOnScreens() {
    const wordElement = document.getElementById('current-word');
    if (wordElement) wordElement.textContent = '';
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function countFlexibleCurrentWordAsUnguessed() {
    if (!gameState.words || !gameState.words.length) return;
    if (gameState.currentWordIndex < 0 || gameState.currentWordIndex >= gameState.words.length) return;
    const w = gameState.words[gameState.currentWordIndex];
    if (!w) return;
    gameState.skippedWords++;
    gameState.skippedWordsList.push(w);
}

function endFlexibleTurnWithoutLastWordGuess() {
    if (!gameState.isPlaying || !isFlexibleActiveRound()) return;
    if (gameState.timerInterval) {
        clearInterval(gameState.timerInterval);
        gameState.timerInterval = null;
    }
    gameState.timeRemaining = 0;
    countFlexibleCurrentWordAsUnguessed();
    hideFlexibleCurrentWordOnScreens();
    finalizeFlexibleTurnFromGame();
}

function onFlexibleTimeExpired() {
    if (!gameState.isPlaying || gameState.isPaused) return;
    if (!isFlexibleActiveRound()) {
        endGame();
        return;
    }
    if (gameState.finalWordPhase) return;
    if (isFlexibleGuessLastWordAllowed()) {
        enterFlexibleFinalWordPhase();
        return;
    }
    endFlexibleTurnWithoutLastWordGuess();
}

function enterFlexibleFinalWordPhase() {
    if (!gameState.isPlaying || gameState.isPaused || gameState.finalWordPhase) return;
    if (!isFlexibleActiveRound()) return;
    if (!gameState.words.length) {
        finalizeFlexibleTurnFromGame();
        return;
    }
    if (gameState.currentWordIndex >= gameState.words.length) {
        gameState.currentWordIndex = Math.max(0, gameState.words.length - 1);
        showCurrentWord();
    }
    if (gameState.timerInterval) {
        clearInterval(gameState.timerInterval);
        gameState.timerInterval = null;
    }
    gameState.timeRemaining = 0;
    gameState.finalWordPhase = true;
    updateTimer();
    updateGameUI();
    showNotification('Время вышло — угадайте последнее слово');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function flexNotGuessedLastWord() {
    if (!gameState.isPlaying || gameState.isPaused || !gameState.finalWordPhase) return;
    if (!isFlexibleActiveRound()) return;
    gameState.skippedWords++;
    if (gameState.currentWordIndex < gameState.words.length) {
        gameState.skippedWordsList.push(gameState.words[gameState.currentWordIndex]);
    }
    finalizeFlexibleTurnFromGame();
}

// Правильный ответ
function correctAnswer() {
    if (!gameState.isPlaying || gameState.isPaused) return;
    if (gameState.finalWordPhase && isFlexibleActiveRound()) {
        gameState.correctAnswers++;
        gameState.score += calculateWordScore();
        if (gameState.currentWordIndex < gameState.words.length) {
            gameState.correctWords.push(gameState.words[gameState.currentWordIndex]);
        }
        finalizeFlexibleTurnFromGame();
        return;
    }
    gameState.correctAnswers++;
    gameState.score += calculateWordScore();
    // Добавляем текущее слово в список отгаданных
    if (gameState.currentWordIndex < gameState.words.length) {
        gameState.correctWords.push(gameState.words[gameState.currentWordIndex]);
    }
    nextWord();
}

// Пропуск слова
function skipWord() {
    if (!gameState.isPlaying || gameState.isPaused) return;
    if (gameState.finalWordPhase && isFlexibleActiveRound()) {
        flexNotGuessedLastWord();
        return;
    }
    if (gameState.maxSkipsAllowed > 0 && (gameState.skipsRemaining == null || gameState.skipsRemaining <= 0)) {
        showNotification('Лимит пропусков исчерпан');
        return;
    }
    gameState.skippedWords++;
    if (gameState.maxSkipsAllowed > 0 && gameState.skipsRemaining > 0) {
        gameState.skipsRemaining--;
    }
    // Добавляем текущее слово в список пропущенных
    if (gameState.currentWordIndex < gameState.words.length) {
        gameState.skippedWordsList.push(gameState.words[gameState.currentWordIndex]);
    }
    nextWord();
}

// Переход к следующему слову
function nextWord() {
    if (gameState.finalWordPhase && isFlexibleActiveRound()) return;
    gameState.currentWordIndex++;
    if (gameState.currentWordIndex >= gameState.words.length) {
        const WORDS_BATCH_SIZE = 50;
        const more = getWordsForCurrentSource(gameState.category, WORDS_BATCH_SIZE) || [];
        if (!more.length) {
            if (settings.wordSource === 'custom' && CUSTOM_WORDS) {
                pauseForCustomWordPack();
                return;
            }
            if (settings.wordSource === 'themes' && activeThemeId) {
                pauseForCustomWordPack();
                return;
            }
            if (isFlexibleActiveRound()) {
                if (isFlexibleGuessLastWordAllowed()) {
                    gameState.currentWordIndex = Math.max(0, gameState.words.length - 1);
                    showCurrentWord();
                    enterFlexibleFinalWordPhase();
                    return;
                }
                hideFlexibleCurrentWordOnScreens();
                finalizeFlexibleTurnFromGame();
                return;
            }
            endGame();
            return;
        }
        gameState.words.push(...more);
    }
    showCurrentWord();
    updateGameUI();
}

// Подсчет очков за слово
function calculateWordScore() {
    return 1; // Фиксированный счет за слово
}

// Пауза/возобновление/завершение
function pauseGame() {
    if (!gameState.isPlaying) return;
    if (gameState.awaitingCustomWordPack) {
        showNotification('Сначала загрузите новый пакет слов в окне на экране игры');
        return;
    }
    gameState.isPaused = true;
    document.getElementById('pause-time').textContent = gameState.timeRemaining + ' сек';
    document.getElementById('pause-score').textContent = gameState.score;
    document.getElementById('pause-words').textContent = gameState.currentWordIndex;
    showScreen('pause-screen');
}

function resumeGame() {
    if (gameState.awaitingCustomWordPack) {
        showNotification('Сначала загрузите файл со словами');
        return;
    }
    gameState.isPaused = false;
    showScreen('game-screen');
    updateHostPlayingScoreboard();
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function endGame() {
    closeCustomWordPackDepletedOverlay();
    const awaitingPack = !!(gameState && gameState.awaitingCustomWordPack);
    if (gameState) gameState.awaitingCustomWordPack = false;
    if (
        gameState &&
        gameState.isPlaying &&
        isFlexibleActiveRound()
    ) {
        const noWordLeft =
            awaitingPack ||
            !gameState.words.length ||
            gameState.currentWordIndex >= gameState.words.length;
        if (noWordLeft) {
            gameState.isPaused = false;
            finalizeFlexibleTurnFromGame();
            return;
        }
        if (!gameState.finalWordPhase) {
            gameState.isPaused = false;
            if (isFlexibleGuessLastWordAllowed()) {
                enterFlexibleFinalWordPhase();
                return;
            }
            endFlexibleTurnWithoutLastWordGuess();
            return;
        }
        finalizeFlexibleTurnFromGame();
        return;
    }
    if (gameState && gameState.isPlaying && pairGameState.mode === 'pair') {
        finalizePairLegOrShowResults();
        return;
    }
    if (gameState) {
        gameState.awaitingCustomWordPack = false;
        gameState.finalWordPhase = false;
    }
    // Сбрасываем состояние игры независимо от текущего состояния
    gameState.isPlaying = false;
    gameState.isPaused = false; // Убираем паузу если она была
    
    // Останавливаем таймеры
    if (gameState.timerInterval) {
        clearInterval(gameState.timerInterval);
        gameState.timerInterval = null;
    }
    if (competitiveState && competitiveState.prepTimer) {
        clearInterval(competitiveState.prepTimer);
        competitiveState.prepTimer = null;
    }
    
    // Помечаем слова как использованные (только для пользовательских пакетов)
    if (settings.wordSource === 'custom' && CUSTOM_WORDS) {
        markWordsAsUsed();
    } else if (settings.wordSource === 'themes' && activeThemeId) {
        markThemeWordsAsUsed();
    }
    
    const finalScore = Math.round(gameState.score);
    document.getElementById('final-score').textContent = finalScore;
    document.getElementById('correct-answers').textContent = gameState.correctAnswers;
    document.getElementById('skipped-words').textContent = gameState.skippedWords;
    const gameDuration = Math.round((Date.now() - gameState.startTime) / 1000);
    document.getElementById('game-time-result').textContent = gameDuration + ' секунд';
    document.getElementById('game-category-result').textContent = getCategoryDisplayName(
        gameState.category,
        gameState.themeName
    );

    resetPairResultsUi();
    
    // Отображаем списки отгаданных и пропущенных слов
    displayWordsLists();
    
    saveGameResults(finalScore, gameState.correctAnswers, gameState.skippedWords, gameDuration);
    
    // Проверяем, находимся ли мы в турнирном режиме
    if (tournamentState.isTournamentMode) {
        endPlayerGame();
    } else if (competitiveState.isCompetitiveMode) {
        endCompetitivePlayerTurn();
    } else {
        showScreen('results');
    }
}

// Функция для принудительного завершения игры в турнирном режиме
function endTournamentGame() {
    if (!gameState.isPlaying) return;
    // В турнирном режиме учет очков и переходы выполняются в endPlayerGame()
    endGame();
}

// Сохранение результатов игры
function saveGameResults(score, correct, skipped, duration) {
    const gameResult = {
        date: new Date().toISOString(),
        score: score,
        correctAnswers: correct,
        skippedWords: skipped,
        totalWords: gameState.currentWordIndex,
        timeLimit: gameState.timeLimit,
        actualTime: duration,
        category: gameState.category,

        source: settings.wordSource
    };
    const gameHistory = JSON.parse(localStorage.getItem('alias-history') || '[]');
    gameHistory.unshift(gameResult);
    if (gameHistory.length > 10) { gameHistory.pop(); }
    localStorage.setItem('alias-history', JSON.stringify(gameHistory));
}

// Турнирные функции
function startTournament() {
    flexibleTournamentState.isFlexibleMode = false;
    tournamentState.isTournamentMode = true;
    tournamentState.currentRound = 0;
    tournamentState.currentMatch = 0;
    tournamentState.currentTeamIndex = 0;
    tournamentState.currentPlayerIndex = 0;
    tournamentState.matchScores = [];
    tournamentState.tournamentScores = new Array(tournamentState.teams.length).fill(0);
    // Фиксируем выбранный режим (sequential | alternating) из UI
    const selectedMode = document.querySelector('input[name="game-mode"]:checked');
    tournamentState.gameMode = selectedMode ? selectedMode.value : 'sequential';
    
    // Создаем турнирную сетку
    generateTournamentBracket();
    
    // Определяем максимальное количество раундов
    const minPlayers = Math.min(...tournamentState.teams.map(team => team.players.length));
    tournamentState.maxRounds = minPlayers;
    
    startTournamentMatch();
}

function generateTournamentBracket() {
    tournamentState.matches = [];
    const numTeams = tournamentState.teams.length;
    if (numTeams < 2) return;

    // Функции помощи: создаём раунды на основе индексов исходных матчей
    const firstRound = [];
    for (let i = 0; i < numTeams; i += 2) {
        if (i + 1 < numTeams) {
            firstRound.push({ round: 1, team1: i, team2: i + 1, winner: null });
        }
    }
    tournamentState.matches.push(...firstRound);

    // Строим последующие раунды, ссылаясь на победителей предыдущих матчей
    let previousRoundStart = 0;
    let previousRoundCount = firstRound.length;
    let round = 2;
    while (previousRoundCount > 1) {
        const currentRound = [];
        for (let i = 0; i < previousRoundCount; i += 2) {
            const m1Index = previousRoundStart + i;
            const m2Index = previousRoundStart + i + 1;
            if (i + 1 < previousRoundCount) {
                currentRound.push({
                    round: round,
                    team1: { from: m1Index },
                    team2: { from: m2Index },
                    winner: null
                });
            }
        }
        tournamentState.matches.push(...currentRound);
        previousRoundStart += previousRoundCount;
        previousRoundCount = currentRound.length;
        round++;
    }
}

// Разрешение ссылки на команду (число индекса или {from: matchIndex})
function resolveTeamEntry(entry) {
    if (entry == null) return { teamId: null, team: null };
    if (typeof entry === 'number') {
        const teamId = entry;
        return { teamId, team: tournamentState.teams[teamId] };
    }
    if (entry && typeof entry === 'object' && typeof entry.from === 'number') {
        const prev = tournamentState.matches[entry.from];
        const teamId = prev && typeof prev.winner === 'number' ? prev.winner : null;
        return { teamId, team: teamId != null ? tournamentState.teams[teamId] : null };
    }
    return { teamId: null, team: null };
}

function getResolvedTeamIds(currentMatch) {
    const r1 = resolveTeamEntry(currentMatch.team1);
    const r2 = resolveTeamEntry(currentMatch.team2);
    return { team1Id: r1.teamId, team2Id: r2.teamId };
}

function addTeam(name, players) {
    if (tournamentState.teams.length >= 8) {
        showNotification('Максимум 8 команд!');
        return false;
    }
    
    if (!name.trim()) {
        showNotification('Введите название команды!');
        return false;
    }
    
    if (players.length === 0) {
        showNotification('Добавьте хотя бы одного игрока!');
        return false;
    }
    
    tournamentState.teams.push({
        name: name.trim(),
        players: players,
        score: 0
    });
    
    updateTeamsList();
    return true;
}

function removeTeam(index) {
    tournamentState.teams.splice(index, 1);
    updateTeamsList();
}

function updateTeamsList() {
    const teamsList = document.getElementById('teams-list');
    if (!teamsList) return;
    
    teamsList.innerHTML = '';
    tournamentState.teams.forEach((team, index) => {
        const teamElement = document.createElement('div');
        teamElement.className = 'team-item';
        teamElement.innerHTML = `
            <div class="team-info">
                <h4>${team.name}</h4>
                <p>Игроки: ${team.players.join(', ')}</p>
            </div>
            <button class="btn btn-danger btn-small" onclick="removeTeam(${index})">Удалить</button>
        `;
        teamsList.appendChild(teamElement);
    });
}

function startTournamentMatch() {
    if (tournamentState.currentMatch >= tournamentState.matches.length) {
        endTournament();
        return;
    }
    
    const currentMatch = tournamentState.matches[tournamentState.currentMatch];
    const { team1Id, team2Id } = getResolvedTeamIds(currentMatch);
    const team1 = team1Id != null ? tournamentState.teams[team1Id] : null;
    const team2 = team2Id != null ? tournamentState.teams[team2Id] : null;
    
    // Сбрасываем счет матча
    tournamentState.matchScores = [0, 0];
    tournamentState.currentTeamIndex = 0;
    tournamentState.currentPlayerIndex = 0;
    tournamentState.currentMatchPlayerResults = [];
    tournamentState.isOvertime = false;
    tournamentState.overtimePlayers = [];
    
    // Показываем информацию о матче
    const gameModeText = tournamentState.gameMode === 'sequential' ? 
        'Последовательный режим' : 'Чередующийся режим';
    
    document.getElementById('match-info').innerHTML = `
        <h3>Матч ${tournamentState.currentMatch + 1}</h3>
        <p><strong>Режим:</strong> ${gameModeText}</p>
        <div class="match-teams">
            <div class="team-vs">
                <span class="team-name">${team1 ? team1.name : 'Победитель предыдущего матча'}</span>
                <span class="vs">VS</span>
                <span class="team-name">${team2 ? team2.name : 'Победитель предыдущего матча'}</span>
            </div>
        </div>
        <p><strong>Игроков:</strong> ${team1 ? team1.players.length : '?'} vs ${team2 ? team2.players.length : '?'}</p>
        <div class="match-score">
            <span class="team-score">${team1 ? team1.name : 'TBD'}: <span id="team1-score">0</span></span>
            <span class="score-separator">-</span>
            <span class="team-score">${team2 ? team2.name : 'TBD'}: <span id="team2-score">0</span></span>
        </div>
    `;
    
    showScreen('tournament-match');
    // Обновляем информацию о первом игроке (после смены экрана — для синхронизации с экраном зала)
    updateCurrentPlayerInfo();
}

function updateCurrentPlayerInfo() {
    const currentMatch = tournamentState.matches[tournamentState.currentMatch];
    const { team1Id, team2Id } = getResolvedTeamIds(currentMatch);
    const team1 = team1Id != null ? tournamentState.teams[team1Id] : null;
    const team2 = team2Id != null ? tournamentState.teams[team2Id] : null;
    
    let currentTeam, currentPlayer;
    
    if (tournamentState.isOvertime) {
        // Дополнительный раунд - играют только выбранные игроки
        const overtimePlayer = tournamentState.overtimePlayers[tournamentState.currentPlayerIndex];
        if (overtimePlayer) {
            currentTeam = overtimePlayer.teamIndex === 0 ? team1 : team2;
            currentPlayer = overtimePlayer.playerName;
            
            document.getElementById('current-player-info').innerHTML = `
                <h3>${currentTeam ? currentTeam.name : 'Команда TBD'} - Дополнительный раунд</h3>
                <p>Игрок: ${currentPlayer}</p>
                <p>Раунд: ${tournamentState.currentPlayerIndex + 1}/2</p>
                <p>Прогресс: Дополнительный раунд</p>
            `;
        }
    } else if (tournamentState.gameMode === 'sequential') {
        // Режим 1: Играют поочередно все игроки команды
        currentTeam = tournamentState.currentTeamIndex === 0 ? team1 : team2;
        currentPlayer = currentTeam && currentTeam.players ? currentTeam.players[tournamentState.currentPlayerIndex] : '';
        
        // Показываем информацию о текущем игроке
        document.getElementById('current-player-info').innerHTML = `
            <h3>${currentTeam ? currentTeam.name : 'Команда TBD'}</h3>
            <p>Игрок: ${currentPlayer}</p>
            <p>Раунд: ${tournamentState.currentPlayerIndex + 1}/${currentTeam ? currentTeam.players.length : '?'}</p>
            <p>Прогресс: ${tournamentState.currentTeamIndex === 0 ? 'Команда 1' : 'Команда 2'}</p>
        `;
        
    } else {
        // Режим 2: Играют игроки команд через одного
        const minPlayers = (team1 && team2) ? Math.min(team1.players.length, team2.players.length) : 0;
        const totalTurns = minPlayers * 2;
        const playerIndex = tournamentState.currentPlayerIndex;
        const teamIndex = playerIndex % 2; // 0 — команда 1, 1 — команда 2
        const playerIndexInTeam = Math.floor(playerIndex / 2);
        
        currentTeam = teamIndex === 0 ? team1 : team2;
        currentPlayer = (currentTeam && currentTeam.players) ? (currentTeam.players[playerIndexInTeam] || `Игрок ${playerIndexInTeam + 1}`) : '';
        
        // Вычисляем номер раунда: идет по парам игроков (1..minPlayers)
        const roundNumber = playerIndexInTeam + 1;
        const maxRounds = minPlayers;
        
        document.getElementById('current-player-info').innerHTML = `
            <h3>${currentTeam ? currentTeam.name : 'Команда TBD'}</h3>
            <p>Игрок: ${currentPlayer}</p>
            <p>Раунд: ${roundNumber}/${maxRounds}</p>
            <p>Прогресс: ${Math.min(playerIndex + 1, totalTurns)}/${totalTurns}</p>
            <p>Порядок: ${teamIndex === 0 ? 'Команда 1' : 'Команда 2'}</p>
        `;
    }
    
    // Обновляем счет команд
    updateMatchScore();
    updateHostPlayingScoreboard();
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

// Обновление счета матча
function updateMatchScore() {
    const team1ScoreElement = document.getElementById('team1-score');
    const team2ScoreElement = document.getElementById('team2-score');
    
    if (team1ScoreElement && team2ScoreElement) {
        team1ScoreElement.textContent = tournamentState.matchScores[0];
        team2ScoreElement.textContent = tournamentState.matchScores[1];
    }
    updateHostPlayingScoreboard();
}

// Начало дополнительного раунда при ничьей
function startOvertime() {
    const currentMatch = tournamentState.matches[tournamentState.currentMatch];
    const { team1Id, team2Id } = getResolvedTeamIds(currentMatch);
    const team1 = team1Id != null ? tournamentState.teams[team1Id] : null;
    const team2 = team2Id != null ? tournamentState.teams[team2Id] : null;
    
    if (!team1 || !team2) {
        showNotification('Ошибка: команды не определены для дополнительного раунда');
        return;
    }
    
    // Выбираем случайных игроков из каждой команды
    const team1PlayerIndex = Math.floor(Math.random() * team1.players.length);
    const team2PlayerIndex = Math.floor(Math.random() * team2.players.length);
    
    tournamentState.isOvertime = true;
    tournamentState.overtimePlayers = [
        { teamIndex: 0, teamId: team1Id, playerIndex: team1PlayerIndex, playerName: team1.players[team1PlayerIndex] },
        { teamIndex: 1, teamId: team2Id, playerIndex: team2PlayerIndex, playerName: team2.players[team2PlayerIndex] }
    ];
    
    // Сбрасываем счет для дополнительного раунда
    tournamentState.matchScores = [0, 0];
    tournamentState.currentPlayerIndex = 0;
    tournamentState.currentMatchPlayerResults = [];
    
    // Обновляем информацию о матче
    const gameModeText = tournamentState.gameMode === 'sequential' ? 
        'Последовательный режим' : 'Чередующийся режим';
    
    document.getElementById('match-info').innerHTML = `
        <h3>Матч ${tournamentState.currentMatch + 1} - Дополнительный раунд</h3>
        <p><strong>Режим:</strong> ${gameModeText}</p>
        <div class="match-teams">
            <div class="team-vs">
                <span class="team-name">${team1.name}</span>
                <span class="vs">VS</span>
                <span class="team-name">${team2.name}</span>
            </div>
        </div>
        <p><strong>Дополнительный раунд:</strong> ${team1.players[team1PlayerIndex]} vs ${team2.players[team2PlayerIndex]}</p>
        <div class="match-score">
            <span class="team-score">${team1.name}: <span id="team1-score">0</span></span>
            <span class="score-separator">-</span>
            <span class="team-score">${team2.name}: <span id="team2-score">0</span></span>
        </div>
    `;
    
    showScreen('tournament-match');
    updateCurrentPlayerInfo();
}

function startNextPlayer() {
    // Обновляем информацию о текущем игроке
    updateCurrentPlayerInfo();
    
    // Начинаем игру для текущего игрока
    startGame();
}

function endPlayerGame() {
    // Сохраняем результат игрока
    const currentMatch = tournamentState.matches[tournamentState.currentMatch];
    const { team1Id, team2Id } = getResolvedTeamIds(currentMatch);
    const team1 = team1Id != null ? tournamentState.teams[team1Id] : null;
    const team2 = team2Id != null ? tournamentState.teams[team2Id] : null;
    
    if (!team1 || !team2) {
        showNotification('Матч ещё не готов: не определены обе команды');
        return;
    }
    
    // Определяем, какой команде принадлежит текущий игрок
    let teamIndex;
    let playerIndexInTeam;
    
    if (tournamentState.isOvertime) {
        // Дополнительный раунд - используем информацию из overtimePlayers
        const overtimePlayer = tournamentState.overtimePlayers[tournamentState.currentPlayerIndex];
        teamIndex = overtimePlayer.teamIndex;
        playerIndexInTeam = overtimePlayer.playerIndex;
    } else if (tournamentState.gameMode === 'sequential') {
        teamIndex = tournamentState.currentTeamIndex;
        // индекс игрока внутри своей команды
        playerIndexInTeam = tournamentState.currentPlayerIndex;
    } else {
        // Чередующийся режим: команда по четности хода, игрок в команде — по номеру пары
        teamIndex = tournamentState.currentPlayerIndex % 2; // 0 — команда 1, 1 — команда 2
        playerIndexInTeam = Math.floor(tournamentState.currentPlayerIndex / 2);
    }
    
    tournamentState.matchScores[teamIndex] += gameState.score;

    // Сохраняем подробности по словам текущего игрока
    try {
        const teamId = teamIndex === 0 ? team1Id : team2Id;
        const team = teamIndex === 0 ? team1 : team2;
        const playerName = team && team.players[playerIndexInTeam] ? team.players[playerIndexInTeam] : `Игрок ${playerIndexInTeam + 1}`;
        tournamentState.currentMatchPlayerResults.push({
            teamIndex,
            teamName: team ? team.name : `Команда ${teamIndex + 1}`,
            playerIndex: playerIndexInTeam,
            playerName,
            score: Math.round(gameState.score),
            correctWords: Array.isArray(gameState.correctWords) ? [...gameState.correctWords] : [],
            skippedWords: Array.isArray(gameState.skippedWordsList) ? [...gameState.skippedWordsList] : []
        });
    } catch (_) {}
    
    // Переходим к следующему игроку
    if (tournamentState.isOvertime) {
        // Дополнительный раунд - только 2 игрока
        tournamentState.currentPlayerIndex++;
        if (tournamentState.currentPlayerIndex >= 2) {
            // Дополнительный раунд завершен
            endMatch();
            return;
        }
    } else if (tournamentState.gameMode === 'sequential') {
        // Режим 1: Сначала все игроки одной команды, затем другой
        if (tournamentState.currentTeamIndex === 0) {
            if (tournamentState.currentPlayerIndex < team1.players.length - 1) {
                tournamentState.currentPlayerIndex++;
            } else {
                // Переходим к команде 2, начинаем с первого игрока
                tournamentState.currentTeamIndex = 1;
                tournamentState.currentPlayerIndex = 0;
            }
        } else {
            // Команда 2
            if (tournamentState.currentPlayerIndex < team2.players.length - 1) {
                tournamentState.currentPlayerIndex++;
            } else {
                // Все игроки команды 2 сыграли — матч завершен
                endMatch();
                return;
            }
        }
    } else {
        // Режим 2: Игроки команд через одного
        const minPlayers = Math.min(team1.players.length, team2.players.length);
        const totalTurns = minPlayers * 2;

        tournamentState.currentPlayerIndex++;

        if (tournamentState.currentPlayerIndex >= totalTurns) {
            // Матч завершен
            endMatch();
            return;
    	}
    }
    
    // Проверяем, завершен ли матч
    if (isMatchComplete()) {
        endMatch();
        return;
    }
    
    // Показываем следующий игрок
    showScreen('tournament-match');
    updateCurrentPlayerInfo();
}

function isMatchComplete() {
    const currentMatch = tournamentState.matches[tournamentState.currentMatch];
    const { team1Id, team2Id } = getResolvedTeamIds(currentMatch);
    const team1 = team1Id != null ? tournamentState.teams[team1Id] : null;
    const team2 = team2Id != null ? tournamentState.teams[team2Id] : null;
    
    if (!team1 || !team2) return false;
    
    if (tournamentState.gameMode === 'sequential') {
        // В последовательном режиме считаем завершение так:
        // - Команда 1 завершена, если мы уже перешли к команде 2
        // - Команда 2 завершена, только когда текущий индекс игрока дошел до последнего игрока команды 2
        const team1Completed = tournamentState.currentTeamIndex > 0;
        const team2Completed = tournamentState.currentTeamIndex === 1 && 
            tournamentState.currentPlayerIndex > team2.players.length - 1;
        return team1Completed && team2Completed;
    } else {
        // В чередующемся режиме: ограничиваемся минимумом игроков в командах
        const minPlayers = Math.min(team1.players.length, team2.players.length);
        const totalTurns = minPlayers * 2;
        return tournamentState.currentPlayerIndex >= totalTurns;
    }
}

function endMatch() {
    const currentMatch = tournamentState.matches[tournamentState.currentMatch];
    const team1Score = tournamentState.matchScores[0];
    const team2Score = tournamentState.matchScores[1];
    
    // Проверяем на ничью
    if (team1Score === team2Score && !tournamentState.isOvertime) {
        // Начинаем дополнительный раунд
        startOvertime();
        return;
    }
    
    // Определяем победителя
    if (team1Score > team2Score) {
        // winner — это индекс команды из общего списка
        const { team1Id } = getResolvedTeamIds(currentMatch);
        currentMatch.winner = team1Id;
    } else if (team2Score > team1Score) {
        const { team2Id } = getResolvedTeamIds(currentMatch);
        currentMatch.winner = team2Id;
    } else {
        // Ничья после дополнительного раунда - случайный победитель
        const { team1Id, team2Id } = getResolvedTeamIds(currentMatch);
        currentMatch.winner = Math.random() < 0.5 ? team1Id : team2Id;
    }
    
    // Показываем результаты матча
    const { team1Id, team2Id } = getResolvedTeamIds(currentMatch);
    const team1 = team1Id != null ? tournamentState.teams[team1Id] : { name: 'TBD', players: [] };
    const team2 = team2Id != null ? tournamentState.teams[team2Id] : { name: 'TBD', players: [] };
    const winner = (typeof currentMatch.winner === 'number') ? tournamentState.teams[currentMatch.winner] : { name: 'TBD' };
    
    document.getElementById('match-result').innerHTML = `
        <h3>Результаты матча</h3>
        <div class="match-result">
            <div class="team-result">
                <span class="team-name">${team1.name}</span>
                <span class="team-score">${team1Score}</span>
            </div>
            <div class="team-result">
                <span class="team-name">${team2.name}</span>
                <span class="team-score">${team2Score}</span>
            </div>
        </div>
        <div class="winner">
            <h4>Победитель: ${winner.name}</h4>
        </div>
    `;

    // Анонс следующего матча, если он есть
    const nextEl = document.getElementById('next-match-announcement');
    if (nextEl) {
        const nextIndex = tournamentState.currentMatch + 1;
        if (nextIndex < tournamentState.matches.length) {
            const next = tournamentState.matches[nextIndex];
            const { team1Id: nId1, team2Id: nId2 } = getResolvedTeamIds(next);
            const nTeam1 = nId1 != null ? tournamentState.teams[nId1] : null;
            const nTeam2 = nId2 != null ? tournamentState.teams[nId2] : null;
            nextEl.innerHTML = `
                <div class="next-match">
                    <h4>Следующий матч</h4>
                    <div class="team-vs">
                        <span class="team-name">${nTeam1 ? nTeam1.name : 'TBD'}</span>
                        <span class="vs">VS</span>
                        <span class="team-name">${nTeam2 ? nTeam2.name : 'TBD'}</span>
                    </div>
                </div>
            `;
        } else {
            nextEl.innerHTML = '';
        }
    }

    // Спойлер с деталями по каждому игроку
    const breakdownContainer = document.getElementById('player-words-breakdown');
    if (breakdownContainer) {
        const grouped = [[], []];
        (tournamentState.currentMatchPlayerResults || []).forEach(r => {
            if (r && (r.teamIndex === 0 || r.teamIndex === 1)) grouped[r.teamIndex].push(r);
        });
        const renderPlayerBlock = (r) => `
            <div class="player-block">
                <div class="player-header">${r.playerName} — очки: ${r.score} (верно: ${r.correctWords.length}, пропусков: ${r.skippedWords.length})</div>
                <details>
                    <summary>Слова игрока</summary>
                    <div class="player-words">
                        <div class="words-sub">
                            <div class="words-sub-title">Отгаданные (${r.correctWords.length})</div>
                            <div class="words-container">${r.correctWords.map(w => `<span class=\"word-item correct\">${w}</span>`).join('')}</div>
                        </div>
                        <div class="words-sub">
                            <div class="words-sub-title">Пропущенные (${r.skippedWords.length})</div>
                            <div class="words-container">${r.skippedWords.map(w => `<span class=\"word-item skipped\">${w}</span>`).join('')}</div>
                        </div>
                    </div>
                </details>
            </div>`;

        const html = `
            <details>
                <summary>Показать подробности по игрокам</summary>
                <div class="teams-breakdown">
                    <div class="team-breakdown">
                        <h4>${team1.name}</h4>
                        ${grouped[0].map(renderPlayerBlock).join('') || '<div class="no-words">Нет данных</div>'}
                    </div>
                    <div class="team-breakdown">
                        <h4>${team2.name}</h4>
                        ${grouped[1].map(renderPlayerBlock).join('') || '<div class="no-words">Нет данных</div>'}
                    </div>
                </div>
            </details>
        `;
        breakdownContainer.innerHTML = html;
    }
    
    showScreen('match-results');
}

// Экспорт результатов матча в .txt
function exportMatchResults() {
    try {
        const currentMatch = tournamentState.matches[tournamentState.currentMatch] || {};
        const team1 = tournamentState.teams[currentMatch.team1] || { name: 'Команда 1' };
        const team2 = tournamentState.teams[currentMatch.team2] || { name: 'Команда 2' };
        const team1Score = tournamentState.matchScores[0] ?? 0;
        const team2Score = tournamentState.matchScores[1] ?? 0;

        const lines = [];
        lines.push('Результаты матча');
        lines.push(`Команды: ${team1.name} vs ${team2.name}`);
        lines.push(`Счет: ${team1.name} ${team1Score} — ${team2Score} ${team2.name}`);
        lines.push('');

        const grouped = [[], []];
        (tournamentState.currentMatchPlayerResults || []).forEach(r => {
            if (r && (r.teamIndex === 0 || r.teamIndex === 1)) grouped[r.teamIndex].push(r);
        });

        const renderTeam = (team, results) => {
            lines.push(`Команда: ${team.name}`);
            if (!results.length) {
                lines.push('  Нет данных по игрокам');
                lines.push('');
                return;
            }
            results.forEach((r, idx) => {
                lines.push(`  Игрок ${idx + 1}: ${r.playerName}`);
                lines.push(`    Очки: ${r.score} (верных: ${r.correctWords.length}, пропущенных: ${r.skippedWords.length})`);
                if (r.correctWords.length) {
                    lines.push('    Отгаданные:');
                    lines.push('      ' + r.correctWords.join(', '));
                }
                if (r.skippedWords.length) {
                    lines.push('    Пропущенные:');
                    lines.push('      ' + r.skippedWords.join(', '));
                }
                lines.push('');
            });
        };

        renderTeam(team1, grouped[0]);
        renderTeam(team2, grouped[1]);

        const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const ts = new Date().toISOString().replace(/[:T]/g, '-').split('.')[0];
        a.href = url;
        a.download = `alias-match-${ts}.txt`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    } catch (e) {
        console.error(e);
        showNotification('Не удалось экспортировать результаты');
    }
}

function continueTournament() {
    tournamentState.currentMatch++;
    tournamentState.currentRound = 0;
    tournamentState.currentPlayerIndex = 0;
    tournamentState.currentTeamIndex = 0;
    
    if (tournamentState.currentMatch >= tournamentState.matches.length) {
        endTournament();
    } else {
        startTournamentMatch();
    }
}

function endTournament() {
    // Определяем финального победителя
    const finalWinner = tournamentState.matches[tournamentState.matches.length - 1].winner;
    const winnerTeam = tournamentState.teams[finalWinner];
    
    document.getElementById('tournament-winner').innerHTML = `
        <h2>🏆 Победитель турнира</h2>
        <div class="winner-team">
            <h3>${winnerTeam.name}</h3>
            <p>Игроки: ${winnerTeam.players.join(', ')}</p>
        </div>
    `;
    
    showScreen('tournament-results');
}

// Функции для работы с формой добавления команд
function addTeamFromForm() {
    const name = document.getElementById('team-name').value;
    const playersText = document.getElementById('team-players').value;
    
    if (!name.trim()) {
        showNotification('Введите название команды!');
        return;
    }
    
    if (!playersText.trim()) {
        showNotification('Введите игроков команды!');
        return;
    }
    
    const players = playersText.split(',').map(p => p.trim()).filter(p => p.length > 0);
    
    if (players.length === 0) {
        showNotification('Добавьте хотя бы одного игрока!');
        return;
    }
    
    if (addTeam(name, players)) {
        // Очищаем форму
        document.getElementById('team-name').value = '';
        document.getElementById('team-players').value = '';
        
        // Обновляем состояние кнопки "Начать турнир"
        updateStartTournamentButton();
    }
}

function updateStartTournamentButton() {
    const startBtn = document.getElementById('start-tournament-btn');
    if (startBtn) {
        startBtn.disabled = tournamentState.teams.length < 2;
    }
}

function showTournamentSetup() {
    // Сбрасываем состояние турнира
    flexibleTournamentState.isFlexibleMode = false;
    tournamentState.teams = [];
    tournamentState.isTournamentMode = false;
    
    // Обновляем UI
    updateTeamsList();
    updateStartTournamentButton();
    
    showScreen('tournament-setup');
}

// Загрузка информации о последней игре
function loadLastGameInfo() { /* удалено отображение последней игры */ }

// Баннер на главной: показываем информацию о пакете или настройках
function updateMainInfoBanner() {
    const el = document.getElementById('pack-info');
    const text = document.getElementById('pack-info-text');
    if (!el || !text) return;
    if (settings.wordSource === 'custom') {
        if (!CUSTOM_WORDS || !Array.isArray(CUSTOM_WORDS) || CUSTOM_WORDS.length === 0) {
            text.textContent = 'Режим: Пользовательский. Слова не загружены.';
        } else {
            const meta = normalizeCustomWordsMeta(CUSTOM_WORDS_META);
            const total = CUSTOM_WORDS.length;
            const remaining = getUnusedCustomWords().length;
            const packsPart =
                meta.packs.length > 1
                    ? `${meta.packs.length} пакетов`
                    : meta.packs[0]
                      ? meta.packs[0].name
                      : meta.fileName || 'custom.txt';
            text.textContent = `Режим: Пользовательский. ${packsPart}. Осталось слов: ${remaining} из ${total}.`;
        }
    } else if (settings.wordSource === 'themes') {
        if (!THEME_PACKS.length) {
            text.textContent = 'Режим: По темам. Темы не загружены.';
        } else {
            const active = activeThemeId ? getThemeById(activeThemeId) : null;
            const activePart = active
                ? ` Выбрана «${active.name}» (${getUnusedThemeWords(active.id).length} сл.).`
                : '';
            text.textContent = `Режим: По темам. Тем загружено: ${THEME_PACKS.length}.${activePart}`;
        }
    } else {
        text.textContent = 'Режим: Стандартный.';
    }
    el.style.display = 'block';
}

// Новый раунд
function newGame() {
    if (pairGameState.mode === 'pair') startPairGame();
    else startSingleGame();
}

function updatePairLegBadge() {
    const badge = document.getElementById('pair-leg-badge');
    if (!badge) return;
    if (pairGameState.mode === 'pair' && gameState.isPlaying) {
        const circles = pairCircleCount();
        const circle = Math.floor(pairGameState.currentLeg / 2) + 1;
        const who = pairPlayerLabel(pairGameState.currentLeg);
        badge.textContent = circles > 1 ? `Круг ${circle} из ${circles} · ${who}` : who;
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
}

// Обновление игрового UI
function updateGameUI() {
    updatePairLegBadge();
    const scoreEl = document.getElementById('current-score');
    if (scoreEl) scoreEl.textContent = Math.round(gameState.score);
    const skipBtn = document.getElementById('skip-btn');
    const skipLimWrap = document.getElementById('host-skip-limit-wrap');
    const skipLimVal = document.getElementById('host-skip-limit-val');
    const lim = gameState.maxSkipsAllowed > 0 ? gameState.maxSkipsAllowed : 0;
    const rem = gameState.skipsRemaining != null ? gameState.skipsRemaining : 0;
    const activeScreen = document.querySelector('.screen.active');
    const sid = activeScreen ? activeScreen.id : '';
    const flexRound =
        flexibleTournamentState.isFlexibleMode &&
        flexibleTournamentState.roundTeamIndices &&
        flexibleTournamentState.roundTeamIndices.length > 0;
    const pairRound = pairGameState.mode === 'pair' && sid === 'game-screen';
    const wordStatWrap = document.getElementById('host-word-stat-wrap');
    if (wordStatWrap) {
        wordStatWrap.style.display = flexRound && sid === 'game-screen' ? 'none' : '';
    }
    if (skipLimWrap && skipLimVal) {
        const skipLbl = skipLimWrap.querySelector('.stat-label');
        if (skipLbl) skipLbl.textContent = pairRound ? 'Пропущено:' : 'Пропуски:';
        if (lim > 0) {
            skipLimWrap.style.display = '';
            if ((flexRound || pairRound) && sid === 'game-screen') {
                const used = Math.max(0, lim - rem);
                skipLimVal.textContent = `${used}/${lim}`;
            } else {
                skipLimVal.textContent = String(rem);
            }
        } else {
            skipLimWrap.style.display = 'none';
        }
    }
    if (skipLimWrap) {
        skipLimWrap.classList.toggle('host-skip-depleted', lim > 0 && rem <= 0);
    }
    const gameStats = document.getElementById('host-game-stats');
    if (gameStats) {
        gameStats.classList.toggle(
            'host-game-stats--prominent',
            !!((flexRound || (pairRound && lim > 0)) && sid === 'game-screen')
        );
    }
    if (skipBtn) {
        const skipLabel = document.getElementById('skip-btn-label');
        const inFinalWord =
            gameState.finalWordPhase && flexRound && sid === 'game-screen' && gameState.isPlaying;
        if (skipLabel) {
            skipLabel.textContent = inFinalWord ? 'Не угадали' : 'Пропустить';
        }
        skipBtn.classList.toggle('btn-final-word-skip', !!inFinalWord);
        if (inFinalWord) {
            skipBtn.disabled = false;
        } else if (lim > 0 && rem <= 0 && gameState.isPlaying && !gameState.isPaused) {
            skipBtn.disabled = true;
        } else {
            skipBtn.disabled = false;
        }
    }
    const timerEl = document.getElementById('timer');
    if (timerEl) {
        timerEl.classList.toggle('timer--final-word', !!(gameState.finalWordPhase && gameState.isPlaying));
    }
    updateHostPlayingScoreboard();
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function getTournamentScorebarPlayingSlot() {
    if (!tournamentState.isTournamentMode) return null;
    if (tournamentState.isOvertime) {
        const op = tournamentState.overtimePlayers[tournamentState.currentPlayerIndex];
        return op ? op.teamIndex : 0;
    }
    if (tournamentState.gameMode === 'sequential') return tournamentState.currentTeamIndex;
    return tournamentState.currentPlayerIndex % 2;
}

function updateHostPlayingScoreboard() {
    const bar = document.getElementById('host-playing-scoreboard');
    const inner = document.getElementById('host-playing-scoreboard-inner');
    if (!bar || !inner) return;
    const active = document.querySelector('.screen.active');
    const sid = active ? active.id : '';
    if (sid !== 'game-screen') {
        bar.classList.add('hidden');
        bar.classList.remove('host-ft-playing-board');
        inner.className = 'host-playing-scoreboard-inner';
        return;
    }
    const live = gameState.isPlaying && !gameState.isPaused;
    const prep = document.getElementById('competitive-prep');
    const prepOn = !!(prep && prep.style.display !== 'none');

    if (flexibleTournamentState.isFlexibleMode && flexibleTournamentState.roundTeamIndices && flexibleTournamentState.roundTeamIndices.length) {
        bar.classList.remove('hidden');
        bar.classList.add('host-ft-playing-board');
        const turn = typeof getFlexibleCurrentTurn === 'function' ? getFlexibleCurrentTurn() : null;
        const idxs = flexibleTournamentState.roundTeamIndices;
        const scores = flexibleTournamentState.roundScores || [];
        const skips = ensureFlexibleRoundSkips();
        const parts = idxs.map((ti, i) => {
            const t = flexibleTournamentState.teams[ti];
            let sc = scores[i] != null ? scores[i] : 0;
            let sk = skips[i] != null ? skips[i] : 0;
            if (live && turn && turn.slot === i) {
                sc += Math.round(gameState.score);
                sk += countFlexibleTurnSkipsUsed();
            }
            const nm = t ? t.name : '—';
            const activeCard = live && turn && turn.slot === i ? ' host-ft-card--active' : '';
            return `<div class="host-ft-score-card${activeCard}" data-score="${Math.round(sc)}" data-skipped="${Math.round(sk)}"><span class="host-ft-card-name">${escapeHtmlFlexible(nm)}</span><strong class="host-ft-card-num">${renderFlexiblePointsSkippedHtml(sc, sk)}</strong><span class="host-ft-card-stat-lbl ft-stat-lbl-split">${renderFlexiblePointsSkippedLabelHtml()}</span></div>`;
        });
        const teamN = idxs.length;
        inner.className =
            'host-playing-scoreboard-inner host-ft-playing-inner' +
            (teamN >= 10 ? ' host-ft-teams-dense host-ft-teams-dense--game' : '');
        applyFlexibleCountDensity(inner, teamN);
        inner.dataset.teamCount = String(teamN);
        inner.innerHTML = parts.join('');
        return;
    }

    bar.classList.remove('host-ft-playing-board');
    inner.className = 'host-playing-scoreboard-inner';

    if (tournamentState.isTournamentMode) {
        const currentMatch = tournamentState.matches[tournamentState.currentMatch];
        if (!currentMatch) {
            bar.classList.add('hidden');
            return;
        }
        const { team1Id, team2Id } = getResolvedTeamIds(currentMatch);
        const t1 = team1Id != null ? tournamentState.teams[team1Id] : null;
        const t2 = team2Id != null ? tournamentState.teams[team2Id] : null;
        const ms = tournamentState.matchScores || [0, 0];
        let s0 = ms[0] != null ? ms[0] : 0;
        let s1 = ms[1] != null ? ms[1] : 0;
        const slot = getTournamentScorebarPlayingSlot();
        if (live && !prepOn && (slot === 0 || slot === 1)) {
            if (slot === 0) s0 += Math.round(gameState.score);
            else s1 += Math.round(gameState.score);
        }
        const n1 = t1 ? t1.name : 'Команда 1';
        const n2 = t2 ? t2.name : 'Команда 2';
        bar.classList.remove('hidden');
        inner.innerHTML =
            `<span class="host-sb-pill"><span class="host-sb-name">${escapeHtmlFlexible(n1)}</span> <strong class="host-sb-num">${Math.round(s0)}</strong></span>` +
            `<span class="host-sb-vs">—</span>` +
            `<span class="host-sb-pill"><span class="host-sb-name">${escapeHtmlFlexible(n2)}</span> <strong class="host-sb-num">${Math.round(s1)}</strong></span>`;
        return;
    }

    bar.classList.add('hidden');
    inner.innerHTML = '';
}

/** Для синхронизации зала: счёт матча/раунда во время игры на экране ведущего */
function buildHallScoreboardForSync() {
    const gs = typeof gameState !== 'undefined' ? gameState : null;
    const flex = typeof flexibleTournamentState !== 'undefined' ? flexibleTournamentState : null;
    const tour = typeof tournamentState !== 'undefined' ? tournamentState : null;
    const live = gs && gs.isPlaying && !gs.isPaused;
    const prep = document.getElementById('competitive-prep');
    const prepOn = !!(prep && prep.style.display !== 'none');

    if (flex && flex.isFlexibleMode && flex.roundTeamIndices && flex.roundTeamIndices.length) {
        const turn = typeof getFlexibleCurrentTurn === 'function' ? getFlexibleCurrentTurn() : null;
        const idxs = flex.roundTeamIndices;
        const scores = flex.roundScores || [];
        const skips = Array.isArray(flex.roundSkips) ? flex.roundSkips : [];
        const rows = idxs.map((ti, i) => {
            const t = flex.teams[ti];
            let sc = scores[i] != null ? scores[i] : 0;
            let sk = skips[i] != null ? skips[i] : 0;
            if (live && !prepOn && turn && turn.slot === i) {
                sc += Math.round(gs.score);
                sk += countFlexibleTurnSkipsUsed();
            }
            return {
                name: t ? t.name : '—',
                score: Math.round(sc),
                skipped: Math.max(0, Math.round(Number(sk) || 0))
            };
        });
        return { mode: 'flexible', rows: rows };
    }
    if (tour && tour.isTournamentMode) {
        const currentMatch = tour.matches[tour.currentMatch];
        if (!currentMatch) return null;
        const { team1Id, team2Id } = getResolvedTeamIds(currentMatch);
        const t1 = team1Id != null ? tour.teams[team1Id] : null;
        const t2 = team2Id != null ? tour.teams[team2Id] : null;
        const ms = tour.matchScores || [0, 0];
        let s0 = ms[0] != null ? ms[0] : 0;
        let s1 = ms[1] != null ? ms[1] : 0;
        const slot = getTournamentScorebarPlayingSlot();
        if (live && !prepOn && (slot === 0 || slot === 1)) {
            if (slot === 0) s0 += Math.round(gs.score);
            else s1 += Math.round(gs.score);
        }
        return {
            mode: 'tournament',
            rows: [
                { name: t1 ? t1.name : 'Команда 1', score: Math.round(s0) },
                { name: t2 ? t2.name : 'Команда 2', score: Math.round(s1) }
            ]
        };
    }
    return null;
}

function isGameKeyboardTargetIgnored(target) {
    if (!target || typeof target.closest !== 'function') return false;
    return !!target.closest('input, textarea, select, [contenteditable="true"]');
}

// Управление с клавиатуры
function setupKeyboardControls() {
    document.addEventListener('keydown', function(event) {
        if (isCustomPackDepletedOverlayOpen()) {
            if (event.key === 'Escape' || event.code === 'Escape') {
                event.preventDefault();
                dismissCustomWordPackDepleted();
            }
            return;
        }
        if (!gameState.isPlaying) return;
        if (isGameKeyboardTargetIgnored(event.target)) return;

        const key = event.key;
        if (key === '+' || event.code === 'NumpadAdd' || (event.code === 'Equal' && event.shiftKey)) {
            event.preventDefault();
            correctAnswer();
            return;
        }
        if (key === '-' || event.code === 'Minus' || event.code === 'NumpadSubtract') {
            event.preventDefault();
            skipWord();
            return;
        }

        switch (event.code) {
            case 'ArrowRight':
            case 'KeyD':
                correctAnswer();
                break;
            case 'ArrowLeft':
            case 'KeyA':
                skipWord();
                break;
            case 'Space':
                event.preventDefault();
                if (gameState.isPaused) { resumeGame(); } else { pauseGame(); }
                break;
            case 'Escape':
                if (gameState.isPaused) { endGame(); }
                break;
        }
    });
}

// Отображение списков отгаданных и пропущенных слов
function displayWordsLists() {
    setPairWordsContainersMode(false);
    const correctWordsContainer = document.getElementById('correct-words-list');
    const skippedWordsContainer = document.getElementById('skipped-words-list');
    const correctCount = document.getElementById('correct-count');
    const skippedCount = document.getElementById('skipped-count');
    
    // Обновляем счетчики
    if (correctCount) correctCount.textContent = gameState.correctWords.length;
    if (skippedCount) skippedCount.textContent = gameState.skippedWordsList.length;
    
    // Отображаем отгаданные слова
    if (correctWordsContainer) {
        if (gameState.correctWords.length > 0) {
            correctWordsContainer.innerHTML = gameState.correctWords.map(word => 
                `<span class="word-item correct">${word}</span>`
            ).join('');
        } else {
            correctWordsContainer.innerHTML = '<span class="no-words">Нет отгаданных слов</span>';
        }
    }
    
    // Отображаем пропущенные слова
    if (skippedWordsContainer) {
        if (gameState.skippedWordsList.length > 0) {
            skippedWordsContainer.innerHTML = gameState.skippedWordsList.map(word => 
                `<span class="word-item skipped">${word}</span>`
            ).join('');
        } else {
            skippedWordsContainer.innerHTML = '<span class="no-words">Нет пропущенных слов</span>';
        }
    }
}

function collectPlayedWordsFromGameState() {
    const played = new Set();
    if (!gameState) return played;
    (gameState.correctWords || []).forEach((w) => {
        if (w && w !== 'СЛОВО') played.add(w);
    });
    (gameState.skippedWordsList || []).forEach((w) => {
        if (w && w !== 'СЛОВО') played.add(w);
    });
    if (gameState.words && Array.isArray(gameState.words)) {
        const lastIdx = Math.min(gameState.currentWordIndex, gameState.words.length - 1);
        for (let i = 0; i <= lastIdx; i++) {
            const w = gameState.words[i];
            if (w && w !== 'СЛОВО') played.add(w);
        }
    }
    return played;
}

// Помечаем слова как использованные после завершения игры
function markWordsAsUsed() {
    if (!gameState) return;
    const played = collectPlayedWordsFromGameState();
    played.forEach((w) => CUSTOM_WORDS_USED.add(w));
    localStorage.setItem('alias-custom-words-used', JSON.stringify(Array.from(CUSTOM_WORDS_USED)));
    updateMainInfoBanner();
    updateCustomPackStatus();
}

function markThemeWordsAsUsed() {
    if (!activeThemeId || !gameState) return;
    const used = getThemeUsedSet(activeThemeId);
    collectPlayedWordsFromGameState().forEach((w) => used.add(w));
    persistThemeUsedStorage();
    updateMainInfoBanner();
    updateThemePackStatus();
}

// Немедленно помечаем конкретное слово как использованное (при показе)
function markWordAsUsedImmediate(word) {
    if (!word || word === 'СЛОВО') return;
    if (settings.wordSource === 'custom' && CUSTOM_WORDS) {
        if (!CUSTOM_WORDS_USED) CUSTOM_WORDS_USED = new Set();
        if (!CUSTOM_WORDS_USED.has(word)) {
            CUSTOM_WORDS_USED.add(word);
            try {
                localStorage.setItem('alias-custom-words-used', JSON.stringify(Array.from(CUSTOM_WORDS_USED)));
            } catch (_) {}
            updateMainInfoBanner();
            updateCustomPackStatus();
        }
        return;
    }
    if (settings.wordSource === 'themes' && activeThemeId) {
        const used = getThemeUsedSet(activeThemeId);
        if (!used.has(word)) {
            used.add(word);
            try {
                persistThemeUsedStorage();
            } catch (_) {}
            updateMainInfoBanner();
            updateThemePackStatus();
        }
    }
}

// Показ уведомлений
function showNotification(message) {
    const notification = document.createElement('div');
    notification.className = 'notification';
    const text = document.createElement('span');
    text.className = 'notification-text';
    text.textContent = message;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'notification-close';
    close.setAttribute('aria-label', 'Закрыть');
    close.textContent = '×';
    close.addEventListener('click', () => notification.remove());
    notification.appendChild(text);
    notification.appendChild(close);
    document.body.appendChild(notification);
    setTimeout(() => { if (notification.parentNode) notification.remove(); }, 5000);
}

/** Несколько .txt: объединение с дедупликацией, метаданные по каждому файлу */
async function parseWordFiles(files) {
    const list = Array.from(files || []).filter((f) => f && /\.txt$/i.test(f.name || ''));
    if (!list.length) {
        const any = Array.from(files || []);
        if (!any.length) throw new Error('Не выбраны файлы');
        list.push(...any);
    }
    const packs = [];
    const allWords = [];
    for (const file of list) {
        const words = await parseWordFile(file);
        packs.push({ name: file.name || 'custom.txt', count: words.length });
        allWords.push(...words);
    }
    const uniqueWords = [...new Set(allWords)];
    if (!uniqueWords.length) throw new Error('Файлы не содержат слов');
    return { words: uniqueWords, packs };
}

// Парсинг файла со словами
async function parseWordFile(file) {
    const readText = (file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(file, 'utf-8');
    });

    const text = await readText(file);
    const words = text.split(/\r?\n/).map(s => s.trim()).filter(s => s.length > 0).map(s => s.toUpperCase());
    
    // Удалим дубликаты
    const uniqueWords = [...new Set(words)];
    
    if (uniqueWords.length === 0) throw new Error('Файл не содержит слов');
    return uniqueWords;
}

// Глобальные функции для HTML
window.startGame = startGame;
window.startSingleGame = startSingleGame;
window.startPairGame = startPairGame;
window.showSettings = showSettings;
window.showRules = showRules;
window.showMainMenu = showMainMenu;
window.saveSettings = saveSettings;
window.correctAnswer = correctAnswer;
window.skipWord = skipWord;
window.pauseGame = pauseGame;
window.resumeGame = resumeGame;
window.endGame = endGame;
window.endTournamentGame = endTournamentGame;
window.newGame = newGame;
window.exportUnusedCustomWords = exportUnusedCustomWords;
window.pickThemeAndStart = pickThemeAndStart;
window.cancelThemePicker = cancelThemePicker;
window.pickThemeCover = pickThemeCover;
window.clearThemeCover = clearThemeCover;
window.pickCustomPackCover = pickCustomPackCover;
window.clearCustomPackCover = clearCustomPackCover;
window.resetThemeUsedWords = resetThemeUsedWords;
window.getThemesForHallPicker = getThemesForHallPicker;
window.startPairLeg2 = startPairLeg2;
window.endPairGameEarly = endPairGameEarly;
window.confirmPairLobby = confirmPairLobby;
window.cancelPairLobby = cancelPairLobby;

// Соревновательный режим API
window.showCompetitiveSetup = showCompetitiveSetup;
window.addCompetitivePlayerFromInput = addCompetitivePlayerFromInput;
window.removeCompetitivePlayer = removeCompetitivePlayer;
window.startCompetitive = startCompetitive;
window.endCompetitiveGame = endCompetitiveGame;

// Турнирные функции
window.startTournament = startTournament;
window.addTeam = addTeam;
window.removeTeam = removeTeam;
window.startTournamentMatch = startTournamentMatch;
window.startNextPlayer = startNextPlayer;
window.continueTournament = continueTournament;
window.endTournament = endTournament;
window.addTeamFromForm = addTeamFromForm;
window.showTournamentSetup = showTournamentSetup;
window.exportMatchResults = exportMatchResults;

window.showFlexibleTournamentFromMenu = showFlexibleTournamentFromMenu;
window.addFlexibleTeamFromForm = addFlexibleTeamFromForm;
window.removeFlexibleTeam = removeFlexibleTeam;
window.startFlexibleTeamEdit = startFlexibleTeamEdit;
window.cancelFlexibleTeamEdit = cancelFlexibleTeamEdit;
window.saveFlexibleTeamEdit = saveFlexibleTeamEdit;
window.callFlexibleTeams = callFlexibleTeams;
window.showFlexibleTournamentSetupFromCall = showFlexibleTournamentSetupFromCall;
window.startFlexibleRoundFromCall = startFlexibleRoundFromCall;
window.startNextFlexiblePlayer = startNextFlexiblePlayer;
window.endFlexibleRound = endFlexibleRound;
window.endFlexibleRoundWithConfirm = endFlexibleRoundWithConfirm;
window.cancelFlexibleRound = cancelFlexibleRound;
window.flexibleAfterRoundToSetup = flexibleAfterRoundToSetup;
window.confirmFlexibleTurnContinue = confirmFlexibleTurnContinue;
window.flexNotGuessedLastWord = flexNotGuessedLastWord;
window.resetFlexibleTournamentPersisted = resetFlexibleTournamentPersisted;
window.addFlexibleTeamQuick = addFlexibleTeamQuick;
window.moveFlexibleTeam = moveFlexibleTeam;
window.moveFlexibleTeamBy = moveFlexibleTeamBy;
window.moveFlexibleRoundSlot = moveFlexibleRoundSlot;
window.moveFlexibleCallTeam = moveFlexibleCallTeam;
window.buildHallScoreboardForSync = buildHallScoreboardForSync;
window.buildFlexibleRoundPodium = buildFlexibleRoundPodium;
window.getFlexibleTournamentState = function () {
    return flexibleTournamentState;
};

// -------------------------
// Гибкий турнир (реализация)
// -------------------------

function escapeHtmlFlexible(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function escapeAttrFlexible(s) {
    return escapeHtmlFlexible(s);
}

function showFlexibleTournamentFromMenu() {
    tournamentState.isTournamentMode = false;
    competitiveState.isCompetitiveMode = false;
    flexibleTournamentState.isFlexibleMode = true;

    const snap = readFlexibleStorageSnapshot();
    const memoryEmpty = !flexibleTournamentState.teams || flexibleTournamentState.teams.length === 0;

    if (memoryEmpty && flexPersistedSnapshotHasData(snap)) {
        if (confirm('Продолжить сохранённый гибкий турнир? Отмена — удалить сохранение и начать с пустого списка команд.')) {
            applyFlexibleSnapshotToState(snap);
        } else {
            try {
                localStorage.removeItem(FLEXIBLE_STORAGE_KEY);
            } catch (_) {}
            flexibleTournamentState.teams = [];
            flexibleTournamentState.gameTime = 60;
            flexibleTournamentState.maxSkipsPerTurn = 0;
            flexibleTournamentState.roundCirclesOverride = null;
            flexibleTournamentState.defaultPlayersForQuickAdd = 3;
            flexibleTournamentState.turnOrder = 'interleaved';
            flexibleTournamentState.allowGuessLastWord = false;
        }
    }

    const sb = document.getElementById('competitive-scoreboard');
    if (sb) sb.style.display = 'none';
    const prep = document.getElementById('competitive-prep');
    if (prep) prep.style.display = 'none';
    resetGameUI();
    syncFlexibleTournamentFormFields();
    renderFlexibleTeamsList();
    const restoredRound =
        Array.isArray(flexibleTournamentState.roundTeamIndices) &&
        flexibleTournamentState.roundTeamIndices.length > 0;
    if (restoredRound) {
        ensureFlexibleRoundSkips();
        const total = getFlexibleRoundTotalTurns();
        const done = total > 0 && (flexibleTournamentState.flexibleTurnIndex || 0) >= total;
        if (done) {
            endFlexibleRound();
        } else {
            updateFlexibleMatchScreen();
            updateFlexiblePlayerInfo();
            showScreen('flexible-tournament-match');
        }
    } else {
        showScreen('flexible-tournament-setup');
    }
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function clearFlexibleNextRoundPicks() {
    flexibleTournamentState.nextRoundTeamIndices = [];
}

function flexibleAfterRoundToSetup() {
    flexibleTournamentState.roundTeamIndices = [];
    flexibleTournamentState.flexibleTurnIndex = 0;
    flexibleTournamentState.roundScores = [];
    flexibleTournamentState.roundSkips = [];
    flexibleTournamentState.roundPlayerResults = [];
    flexibleTournamentState.pendingRoundTeamIndices = null;
    clearFlexibleNextRoundPicks();
    showScreen('flexible-tournament-setup');
    writeFlexibleTournamentToStorage();
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function applyFlexibleCountDensity(el, count) {
    if (!el) return;
    const n = Number(count) || 0;
    el.dataset.count = String(n);
    el.classList.toggle('ft-density-few', n > 0 && n <= 4);
    el.classList.toggle('ft-density-dense', n >= 9);
    el.classList.toggle('ft-density-lots', n >= 17);
}

function syncFlexibleMaxTeamsCopy() {
    document.querySelectorAll('[data-flexible-max-teams]').forEach((node) => {
        node.textContent = String(FLEXIBLE_MAX_TEAMS);
    });
}

function addFlexibleTeam(name, players) {
    if (flexibleTournamentState.teams.length >= FLEXIBLE_MAX_TEAMS) {
        showNotification(`Максимум ${FLEXIBLE_MAX_TEAMS} команд`);
        return false;
    }
    if (!name || !String(name).trim()) {
        showNotification('Введите название команды');
        return false;
    }
    if (!players || !players.length) {
        showNotification('Добавьте хотя бы одного игрока');
        return false;
    }
    flexibleTournamentState.teams.push({
        name: String(name).trim(),
        players: players.map(p => String(p).trim()).filter(Boolean)
    });
    flexibleEditingTeamIndex = null;
    renderFlexibleTeamsList();
    writeFlexibleTournamentToStorage();
    return true;
}

function addFlexibleTeamFromForm() {
    const root = document.getElementById('flexible-tournament-setup');
    const nameEl = root ? root.querySelector('#flexible-team-name') : document.getElementById('flexible-team-name');
    const plEl = root ? root.querySelector('#flexible-team-players') : document.getElementById('flexible-team-players');
    readFlexibleSettingsFromForm();
    const name = nameEl ? nameEl.value : '';
    const playersText = plEl ? plEl.value : '';
    const players = playersText.split(',').map(p => p.trim()).filter(p => p.length > 0);
    if (addFlexibleTeam(name, players)) {
        if (nameEl) nameEl.value = '';
        if (plEl) plEl.value = '';
    }
}

function addFlexibleTeamQuick() {
    readFlexibleSettingsFromForm();
    let n = parseInt(flexibleTournamentState.defaultPlayersForQuickAdd, 10);
    if (Number.isNaN(n) || n < 1) n = 3;
    n = Math.min(n, 20);
    const idx = flexibleTournamentState.teams.length + 1;
    const players = [];
    for (let i = 1; i <= n; i++) players.push(`Игрок ${i}`);
    addFlexibleTeam(`Команда ${idx}`, players);
}

function removeFlexibleTeam(index) {
    if (flexibleEditingTeamIndex !== null) {
        if (flexibleEditingTeamIndex === index) flexibleEditingTeamIndex = null;
        else if (flexibleEditingTeamIndex > index) flexibleEditingTeamIndex--;
    }
    flexibleTournamentState.teams.splice(index, 1);
    flexibleTournamentState.nextRoundTeamIndices = (flexibleTournamentState.nextRoundTeamIndices || [])
        .filter((i) => i !== index)
        .map((i) => (i > index ? i - 1 : i));
    renderFlexibleTeamsList();
    writeFlexibleTournamentToStorage();
}

/** Индекс команды в режиме редактирования в блоке «Команды» (null = никто) */
let flexibleEditingTeamIndex = null;

function startFlexibleTeamEdit(index) {
    if (index < 0 || index >= flexibleTournamentState.teams.length) return;
    flexibleEditingTeamIndex = index;
    renderFlexibleTeamsList();
}

function cancelFlexibleTeamEdit() {
    flexibleEditingTeamIndex = null;
    renderFlexibleTeamsList();
}

function saveFlexibleTeamEdit(index) {
    if (index < 0 || index >= flexibleTournamentState.teams.length) return;
    const nameInp = document.getElementById(`flexible-edit-name-${index}`);
    const plInp = document.getElementById(`flexible-edit-players-${index}`);
    const name = nameInp ? String(nameInp.value || '').trim() : '';
    const players = (plInp ? String(plInp.value || '') : '')
        .split(',')
        .map(s => s.trim())
        .filter(s => s.length > 0);
    if (!name) {
        showNotification('Введите название команды');
        return;
    }
    if (!players.length) {
        showNotification('Добавьте хотя бы одного игрока');
        return;
    }
    flexibleTournamentState.teams[index] = { name, players };
    flexibleEditingTeamIndex = null;
    renderFlexibleTeamsList();
    writeFlexibleTournamentToStorage();
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function isFlexibleTeamPlayingNextRound(index) {
    return (flexibleTournamentState.nextRoundTeamIndices || []).includes(index);
}

function toggleFlexibleTeamPlayingNextRound(index) {
    if (index < 0 || index >= flexibleTournamentState.teams.length) return;
    let picks = (flexibleTournamentState.nextRoundTeamIndices || []).slice();
    const pos = picks.indexOf(index);
    if (pos >= 0) {
        picks.splice(pos, 1);
    } else {
        if (picks.length >= FLEXIBLE_MAX_TEAMS_IN_ROUND) {
            showNotification(`В раунде не больше ${FLEXIBLE_MAX_TEAMS_IN_ROUND} команд`);
            return;
        }
        picks.push(index);
        picks.sort((a, b) => a - b);
    }
    flexibleTournamentState.nextRoundTeamIndices = picks;
    renderFlexibleTeamsList();
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function canReorderFlexibleTeams() {
    if (gameState && gameState.isPlaying) return false;
    const active = document.querySelector('.screen.active');
    const sid = active ? active.id : '';
    if (sid === 'game-screen' || sid === 'pause-screen' || sid === 'flexible-turn-results') {
        return false;
    }
    return true;
}

function remapFlexibleIndexAfterMove(idx, from, to) {
    const n = parseInt(idx, 10);
    if (Number.isNaN(n)) return idx;
    if (n === from) return to;
    if (from < to) {
        if (n > from && n <= to) return n - 1;
    } else if (to < from) {
        if (n >= to && n < from) return n + 1;
    }
    return n;
}

function remapFlexibleIndexArray(arr, from, to) {
    if (!Array.isArray(arr)) return arr;
    return arr.map((i) => remapFlexibleIndexAfterMove(i, from, to));
}

function sortFlexibleIndexListByPool(list) {
    if (!Array.isArray(list)) return list;
    const n = flexibleTournamentState.teams.length;
    return list
        .filter((i) => typeof i === 'number' && i >= 0 && i < n)
        .slice()
        .sort((a, b) => a - b);
}

function syncFlexibleRoundSlotsToPoolOrder() {
    const idxs = flexibleTournamentState.roundTeamIndices;
    if (!Array.isArray(idxs) || !idxs.length) return;
    const scores = Array.isArray(flexibleTournamentState.roundScores)
        ? flexibleTournamentState.roundScores
        : [];
    const skips = ensureFlexibleRoundSkips();
    const rows = idxs.map((ti, slot) => ({
        ti,
        score: scores[slot] != null ? scores[slot] : 0,
        skip: skips[slot] != null ? skips[slot] : 0
    }));
    rows.sort((a, b) => a.ti - b.ti);
    flexibleTournamentState.roundTeamIndices = rows.map((r) => r.ti);
    flexibleTournamentState.roundScores = rows.map((r) => r.score);
    flexibleTournamentState.roundSkips = rows.map((r) => r.skip);
}

function afterFlexibleTeamOrderChange() {
    writeFlexibleTournamentToStorage();
    renderFlexibleTeamsList();
    const callScreen = document.getElementById('flexible-tournament-call');
    if (callScreen && callScreen.classList.contains('active')) {
        renderFlexibleCallCards();
    }
    const matchScreen = document.getElementById('flexible-tournament-match');
    if (matchScreen && matchScreen.classList.contains('active')) {
        updateFlexibleMatchScreen();
        updateFlexiblePlayerInfo();
    }
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function moveFlexibleTeam(fromIndex, toIndex) {
    const teams = flexibleTournamentState.teams;
    const n = teams.length;
    const from = parseInt(fromIndex, 10);
    const to = parseInt(toIndex, 10);
    if (Number.isNaN(from) || Number.isNaN(to) || from === to) return false;
    if (from < 0 || to < 0 || from >= n || to >= n) return false;
    if (!canReorderFlexibleTeams()) {
        showNotification('Порядок команд можно менять до старта хода и между ходами');
        return false;
    }
    const [item] = teams.splice(from, 1);
    teams.splice(to, 0, item);

    flexibleTournamentState.nextRoundTeamIndices = sortFlexibleIndexListByPool(
        remapFlexibleIndexArray(flexibleTournamentState.nextRoundTeamIndices || [], from, to)
    );
    if (Array.isArray(flexibleTournamentState.pendingRoundTeamIndices)) {
        flexibleTournamentState.pendingRoundTeamIndices = sortFlexibleIndexListByPool(
            remapFlexibleIndexArray(flexibleTournamentState.pendingRoundTeamIndices, from, to)
        );
    }
    if (Array.isArray(flexibleTournamentState.roundTeamIndices) && flexibleTournamentState.roundTeamIndices.length) {
        flexibleTournamentState.roundTeamIndices = remapFlexibleIndexArray(
            flexibleTournamentState.roundTeamIndices,
            from,
            to
        );
        if (Array.isArray(flexibleTournamentState.roundPlayerResults)) {
            flexibleTournamentState.roundPlayerResults.forEach((r) => {
                r.teamGlobalIndex = remapFlexibleIndexAfterMove(r.teamGlobalIndex, from, to);
            });
        }
        syncFlexibleRoundSlotsToPoolOrder();
    }
    if (flexibleEditingTeamIndex != null) {
        flexibleEditingTeamIndex = remapFlexibleIndexAfterMove(flexibleEditingTeamIndex, from, to);
    }
    afterFlexibleTeamOrderChange();
    return true;
}

function moveFlexibleTeamBy(index, delta) {
    return moveFlexibleTeam(index, parseInt(index, 10) + parseInt(delta, 10));
}

function moveFlexibleRoundSlot(slot, delta) {
    const idxs = flexibleTournamentState.roundTeamIndices || [];
    const fromSlot = parseInt(slot, 10);
    const toSlot = fromSlot + parseInt(delta, 10);
    if (
        Number.isNaN(fromSlot) ||
        Number.isNaN(toSlot) ||
        fromSlot < 0 ||
        toSlot < 0 ||
        fromSlot >= idxs.length ||
        toSlot >= idxs.length
    ) {
        return false;
    }
    return moveFlexibleTeam(idxs[fromSlot], idxs[toSlot]);
}

function moveFlexibleCallTeam(visualIndex, delta) {
    const picks = flexibleTournamentState.pendingRoundTeamIndices || [];
    const fromVis = parseInt(visualIndex, 10);
    const toVis = fromVis + parseInt(delta, 10);
    if (
        Number.isNaN(fromVis) ||
        Number.isNaN(toVis) ||
        fromVis < 0 ||
        toVis < 0 ||
        fromVis >= picks.length ||
        toVis >= picks.length
    ) {
        return false;
    }
    return moveFlexibleTeam(picks[fromVis], picks[toVis]);
}

function createFlexibleOrderButtons(options) {
    const wrap = document.createElement('div');
    wrap.className = 'ft-order-btns';
    const n = options.total;
    const index = options.index;
    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'ft-order-btn';
    up.textContent = '▲';
    up.setAttribute('aria-label', 'Выше');
    up.title = 'Выше';
    up.disabled = index <= 0 || n < 2;
    const down = document.createElement('button');
    down.type = 'button';
    down.className = 'ft-order-btn';
    down.textContent = '▼';
    down.setAttribute('aria-label', 'Ниже');
    down.title = 'Ниже';
    down.disabled = index >= n - 1 || n < 2;
    if (options.kind === 'round') {
        up.setAttribute('data-ft-round-move', '-1');
        down.setAttribute('data-ft-round-move', '1');
        wrap.setAttribute('data-ft-round-slot', String(index));
    } else if (options.kind === 'call') {
        up.setAttribute('data-ft-call-move', '-1');
        down.setAttribute('data-ft-call-move', '1');
        wrap.setAttribute('data-ft-call-index', String(index));
    } else {
        up.setAttribute('data-ft-team-move', '-1');
        down.setAttribute('data-ft-team-move', '1');
        wrap.setAttribute('data-ft-team-index', String(index));
    }
    wrap.appendChild(up);
    wrap.appendChild(down);
    return wrap;
}

function flexibleOrderButtonsHtml(kind, index, total) {
    const upDis = index <= 0 || total < 2 ? ' disabled' : '';
    const downDis = index >= total - 1 || total < 2 ? ' disabled' : '';
    const attr =
        kind === 'round'
            ? `data-ft-round-slot="${index}"`
            : kind === 'call'
              ? `data-ft-call-index="${index}"`
              : `data-ft-team-index="${index}"`;
    const upKey = kind === 'round' ? 'data-ft-round-move' : kind === 'call' ? 'data-ft-call-move' : 'data-ft-team-move';
    return (
        `<div class="ft-order-btns" ${attr}>` +
        `<button type="button" class="ft-order-btn" ${upKey}="-1" aria-label="Выше" title="Выше"${upDis}>▲</button>` +
        `<button type="button" class="ft-order-btn" ${upKey}="1" aria-label="Ниже" title="Ниже"${downDis}>▼</button>` +
        `</div>`
    );
}

let flexibleDragFromIndex = null;

function setupFlexibleTeamReorderUi() {
    const list = document.getElementById('flexible-teams-list');
    if (list && list.dataset.ftReorderBound !== '1') {
        list.dataset.ftReorderBound = '1';
        list.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-ft-team-move]');
            if (!btn || btn.disabled) return;
            const wrap = btn.closest('[data-ft-team-index]');
            const idx = wrap ? parseInt(wrap.getAttribute('data-ft-team-index'), 10) : NaN;
            const delta = parseInt(btn.getAttribute('data-ft-team-move'), 10);
            if (Number.isNaN(idx) || Number.isNaN(delta)) return;
            moveFlexibleTeamBy(idx, delta);
        });
        list.addEventListener('dragstart', (e) => {
            const row = e.target.closest('.team-item');
            if (!row || row.classList.contains('team-item--editing') || e.target.closest('button, input')) {
                e.preventDefault();
                return;
            }
            const idx = parseInt(row.getAttribute('data-team-index'), 10);
            if (Number.isNaN(idx)) {
                e.preventDefault();
                return;
            }
            flexibleDragFromIndex = idx;
            try {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(idx));
            } catch (_) {}
            row.classList.add('team-item--dragging');
        });
        list.addEventListener('dragover', (e) => {
            const row = e.target.closest('.team-item');
            if (!row) return;
            e.preventDefault();
            try {
                e.dataTransfer.dropEffect = 'move';
            } catch (_) {}
            list.querySelectorAll('.team-item--drag-over').forEach((el) => {
                if (el !== row) el.classList.remove('team-item--drag-over');
            });
            row.classList.add('team-item--drag-over');
        });
        list.addEventListener('dragleave', (e) => {
            const row = e.target.closest('.team-item');
            if (row && !row.contains(e.relatedTarget)) row.classList.remove('team-item--drag-over');
        });
        list.addEventListener('drop', (e) => {
            e.preventDefault();
            const row = e.target.closest('.team-item');
            list.querySelectorAll('.team-item--drag-over, .team-item--dragging').forEach((el) => {
                el.classList.remove('team-item--drag-over', 'team-item--dragging');
            });
            if (!row) return;
            const to = parseInt(row.getAttribute('data-team-index'), 10);
            const from = flexibleDragFromIndex;
            flexibleDragFromIndex = null;
            if (Number.isNaN(to) || from == null || from === to) return;
            moveFlexibleTeam(from, to);
        });
        list.addEventListener('dragend', () => {
            flexibleDragFromIndex = null;
            list.querySelectorAll('.team-item--drag-over, .team-item--dragging').forEach((el) => {
                el.classList.remove('team-item--drag-over', 'team-item--dragging');
            });
        });
    }

    const match = document.getElementById('ft-match-info');
    if (match && match.dataset.ftReorderBound !== '1') {
        match.dataset.ftReorderBound = '1';
        match.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-ft-round-move]');
            if (!btn || btn.disabled) return;
            const wrap = btn.closest('[data-ft-round-slot]');
            const slot = wrap ? parseInt(wrap.getAttribute('data-ft-round-slot'), 10) : NaN;
            const delta = parseInt(btn.getAttribute('data-ft-round-move'), 10);
            if (Number.isNaN(slot) || Number.isNaN(delta)) return;
            moveFlexibleRoundSlot(slot, delta);
        });
    }

    const call = document.getElementById('ft-call-teams');
    if (call && call.dataset.ftReorderBound !== '1') {
        call.dataset.ftReorderBound = '1';
        call.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-ft-call-move]');
            if (!btn || btn.disabled) return;
            const wrap = btn.closest('[data-ft-call-index]');
            const idx = wrap ? parseInt(wrap.getAttribute('data-ft-call-index'), 10) : NaN;
            const delta = parseInt(btn.getAttribute('data-ft-call-move'), 10);
            if (Number.isNaN(idx) || Number.isNaN(delta)) return;
            moveFlexibleCallTeam(idx, delta);
        });
    }
}

function renderFlexibleTeamsList() {
    const list = document.getElementById('flexible-teams-list');
    if (!list) return;
    if (flexibleEditingTeamIndex != null && flexibleEditingTeamIndex >= flexibleTournamentState.teams.length) {
        flexibleEditingTeamIndex = null;
    }
    applyFlexibleCountDensity(list, flexibleTournamentState.teams.length);
    syncFlexibleMaxTeamsCopy();
    list.innerHTML = '';
    const teamCount = flexibleTournamentState.teams.length;
    flexibleTournamentState.teams.forEach((team, index) => {
        const playingRow = isFlexibleTeamPlayingNextRound(index);
        const row = document.createElement('div');
        row.className =
            'team-item' +
            (flexibleEditingTeamIndex === index ? ' team-item--editing' : '') +
            (playingRow ? ' team-item--playing' : '');
        row.setAttribute('data-team-index', String(index));

        if (flexibleEditingTeamIndex === index) {
            const fields = document.createElement('div');
            fields.className = 'team-edit-fields';

            const g1 = document.createElement('div');
            g1.className = 'form-group';
            const l1 = document.createElement('label');
            l1.htmlFor = `flexible-edit-name-${index}`;
            l1.textContent = 'Название команды';
            const nameInp = document.createElement('input');
            nameInp.type = 'text';
            nameInp.id = `flexible-edit-name-${index}`;
            nameInp.value = team.name;
            g1.appendChild(l1);
            g1.appendChild(nameInp);

            const g2 = document.createElement('div');
            g2.className = 'form-group';
            const l2 = document.createElement('label');
            l2.htmlFor = `flexible-edit-players-${index}`;
            l2.textContent = 'Игроки (через запятую)';
            const plInp = document.createElement('input');
            plInp.type = 'text';
            plInp.id = `flexible-edit-players-${index}`;
            plInp.value = team.players.join(', ');
            g2.appendChild(l2);
            g2.appendChild(plInp);

            fields.appendChild(g1);
            fields.appendChild(g2);

            const btns = document.createElement('div');
            btns.className = 'team-edit-buttons';
            const saveBtn = document.createElement('button');
            saveBtn.type = 'button';
            saveBtn.className = 'btn btn-primary btn-small';
            saveBtn.textContent = 'Сохранить';
            saveBtn.addEventListener('click', () => saveFlexibleTeamEdit(index));
            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.className = 'btn btn-secondary btn-small';
            cancelBtn.textContent = 'Отмена';
            cancelBtn.addEventListener('click', cancelFlexibleTeamEdit);
            btns.appendChild(saveBtn);
            btns.appendChild(cancelBtn);

            row.appendChild(fields);
            row.appendChild(btns);
            list.appendChild(row);
            return;
        }

        const info = document.createElement('div');
        info.className = 'team-info';
        const h4 = document.createElement('h4');
        h4.textContent = team.name;
        h4.title = team.name;
        const p = document.createElement('p');
        const playersLine = `Игроки: ${team.players.join(', ')}`;
        p.textContent = playersLine;
        p.title = playersLine;
        info.appendChild(h4);
        info.appendChild(p);

        const actions = document.createElement('div');
        actions.className = 'team-item-actions-inline';

        const playing = isFlexibleTeamPlayingNextRound(index);
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className =
            'btn btn-small ft-play-toggle ' + (playing ? 'ft-play-toggle--on' : 'ft-play-toggle--off');
        playBtn.textContent = playing ? 'Играет' : 'Не играет';
        playBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
        playBtn.addEventListener('click', () => toggleFlexibleTeamPlayingNextRound(index));

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-secondary btn-small';
        editBtn.textContent = 'Изменить';
        editBtn.addEventListener('click', () => startFlexibleTeamEdit(index));
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger btn-small';
        delBtn.textContent = 'Удалить';
        delBtn.addEventListener('click', () => removeFlexibleTeam(index));
        actions.appendChild(playBtn);
        actions.appendChild(editBtn);
        actions.appendChild(delBtn);

        row.draggable = true;
        row.appendChild(createFlexibleOrderButtons({ kind: 'setup', index, total: teamCount }));
        row.appendChild(info);
        row.appendChild(actions);
        list.appendChild(row);
    });
}

function getSelectedFlexibleRoundTeamIndices() {
    return (flexibleTournamentState.nextRoundTeamIndices || [])
        .filter((i) => i >= 0 && i < flexibleTournamentState.teams.length)
        .slice()
        .sort((a, b) => a - b);
}

function callFlexibleTeams() {
    readFlexibleSettingsFromForm();
    writeFlexibleTournamentToStorage();
    const picks = getSelectedFlexibleRoundTeamIndices();
    if (picks.length < 1) {
        showNotification(`Отметьте «Играет» у одной–${FLEXIBLE_MAX_TEAMS_IN_ROUND} команд в списке`);
        return;
    }
    if (picks.length > FLEXIBLE_MAX_TEAMS_IN_ROUND) {
        showNotification(`Не больше ${FLEXIBLE_MAX_TEAMS_IN_ROUND} команд в раунде`);
        return;
    }
    for (const idx of picks) {
        const t = flexibleTournamentState.teams[idx];
        if (!t || !t.players || !t.players.length) {
            showNotification('У каждой выбранной команды должен быть хотя бы один игрок');
            return;
        }
    }
    flexibleTournamentState.pendingRoundTeamIndices = picks.slice();
    renderFlexibleCallCards();
    showScreen('flexible-tournament-call');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function renderFlexibleCallCards() {
    const picks = (flexibleTournamentState.pendingRoundTeamIndices || []).slice();
    const host = document.getElementById('ft-call-teams');
    const circleCount = getFlexibleRoundCircleCountForIndices(picks);
    if (host) {
        applyFlexibleCountDensity(host, picks.length);
        const canMove = canReorderFlexibleTeams() && picks.length > 1;
        host.innerHTML = picks.map((i, vis) => {
            const t = flexibleTournamentState.teams[i];
            const playing = getFlexibleRoundRosterPlayersForTeam(t, circleCount);
            const playersLine = playing.map((p) => escapeHtmlFlexible(p)).join(', ');
            const order = canMove ? flexibleOrderButtonsHtml('call', vis, picks.length) : '';
            return `
                <div class="ft-call-card" data-ft-call-card="${vis}">
                    ${order}
                    <h3>${escapeHtmlFlexible(t ? t.name : '—')}</h3>
                    <p>${playersLine}</p>
                </div>
            `;
        }).join('');
    }
    applyFlexibleCountDensity(document.getElementById('flexible-tournament-call'), picks.length);
}

function showFlexibleTournamentSetupFromCall() {
    showScreen('flexible-tournament-setup');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function startFlexibleRoundFromCall() {
    const picks = (flexibleTournamentState.pendingRoundTeamIndices || []).slice();
    if (picks.length < 1 || picks.length > FLEXIBLE_MAX_TEAMS_IN_ROUND) {
        showNotification(`Вернитесь к настройке и выберите 1–${FLEXIBLE_MAX_TEAMS_IN_ROUND} команд`);
        showScreen('flexible-tournament-setup');
        return;
    }
    flexibleTournamentState.pendingRoundTeamIndices = null;
    flexibleTournamentState.roundTeamIndices = picks.slice();
    clearFlexibleNextRoundPicks();
    flexibleTournamentState.flexibleTurnIndex = 0;
    flexibleTournamentState.roundScores = picks.map(() => 0);
    flexibleTournamentState.roundSkips = picks.map(() => 0);
    flexibleTournamentState.roundPlayerResults = [];
    writeFlexibleTournamentToStorage();
    updateFlexibleMatchScreen();
    updateFlexiblePlayerInfo();
    showScreen('flexible-tournament-match');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function getFlexibleRoundMaxPlayersForIndices(teamIndices) {
    if (!teamIndices || !teamIndices.length) return 0;
    let m = 0;
    for (let i = 0; i < teamIndices.length; i++) {
        const t = flexibleTournamentState.teams[teamIndices[i]];
        const n = t && t.players ? t.players.length : 0;
        if (n > m) m = n;
    }
    return m;
}

function getFlexibleRoundMaxPlayers() {
    return getFlexibleRoundMaxPlayersForIndices(flexibleTournamentState.roundTeamIndices);
}

/** Число кругов в раунде: явное из настроек или по самой большой команде */
function getFlexibleRoundCircleCountForIndices(teamIndices) {
    const natural = getFlexibleRoundMaxPlayersForIndices(teamIndices);
    if (natural < 1) return 0;
    const raw = flexibleTournamentState.roundCirclesOverride;
    if (raw == null || raw === '') return natural;
    const c = typeof raw === 'number' ? raw : parseInt(String(raw).trim(), 10);
    if (Number.isNaN(c) || c < 1) return natural;
    return Math.min(Math.max(c, 1), 50);
}

function getFlexibleRoundCircleCount() {
    return getFlexibleRoundCircleCountForIndices(flexibleTournamentState.roundTeamIndices);
}

/** Игроки команды, которые выйдут в раунде при заданном числе кругов */
function getFlexibleRoundRosterPlayersForTeam(team, circleCount) {
    if (!team || !team.players || !team.players.length || circleCount < 1) return [];
    const n = team.players.length;
    if (circleCount >= n) return team.players.slice();
    return team.players.slice(0, circleCount);
}

function getFlexibleRoundTotalTurns() {
    const k = flexibleTournamentState.roundTeamIndices.length;
    const circles = getFlexibleRoundCircleCount();
    return circles * k;
}

function getFlexibleCurrentTurn() {
    const fts = flexibleTournamentState;
    const idxs = fts.roundTeamIndices;
    if (!fts.isFlexibleMode || !idxs || !idxs.length) return null;
    const k = idxs.length;
    const circleCount = getFlexibleRoundCircleCount();
    if (circleCount < 1 || k < 1) return null;
    const total = circleCount * k;
    const tix = fts.flexibleTurnIndex || 0;
    if (tix >= total) return null;

    const byTeam = fts.turnOrder === 'byTeam';
    let slot;
    let circleZeroBased;
    if (byTeam) {
        slot = Math.floor(tix / circleCount);
        circleZeroBased = tix % circleCount;
    } else {
        slot = tix % k;
        circleZeroBased = Math.floor(tix / k);
    }

    const teamGlobalIdx = idxs[slot];
    const team = fts.teams[teamGlobalIdx];
    if (!team || !team.players || !team.players.length) return null;
    const playerIndex = circleZeroBased % team.players.length;
    const playerName = team.players[playerIndex];
    return {
        slot,
        teamGlobalIdx,
        team,
        playerName,
        playerIndex,
        circle: circleZeroBased + 1,
        circleMax: circleCount,
        turnInRound: tix + 1,
        turnMax: total,
        turnOrder: byTeam ? 'byTeam' : 'interleaved'
    };
}

function updateFlexibleMatchScreen() {
    const info = document.getElementById('ft-match-info');
    if (!info) return;
    const idxs = flexibleTournamentState.roundTeamIndices;
    if (!idxs || !idxs.length) {
        info.innerHTML = '';
        return;
    }
    const scores = flexibleTournamentState.roundScores || [];
    const skips = ensureFlexibleRoundSkips();
    const turn = getFlexibleCurrentTurn();
    const canMove = canReorderFlexibleTeams() && idxs.length > 1;
    const pills = idxs.map((ti, i) => {
        const t = flexibleTournamentState.teams[ti];
        const sc = scores[i] != null ? scores[i] : 0;
        const sk = skips[i] != null ? skips[i] : 0;
        const activeCard = turn && turn.slot === i ? ' host-ft-card--active' : '';
        const order = canMove ? flexibleOrderButtonsHtml('round', i, idxs.length) : '';
        return `
            <div class="host-ft-score-card${activeCard}" data-score="${Math.round(sc)}" data-skipped="${Math.round(sk)}" data-ft-round-card="${i}">
                ${order}
                <span class="host-ft-card-name">${t ? escapeHtmlFlexible(t.name) : '—'}</span>
                <strong class="host-ft-card-num" id="ft-score-${i}">${renderFlexiblePointsSkippedHtml(sc, sk)}</strong>
                <span class="host-ft-card-stat-lbl ft-stat-lbl-split">${renderFlexiblePointsSkippedLabelHtml()}</span>
            </div>
        `;
    }).join('');
    info.classList.toggle('ft-match-info--many-teams', idxs.length >= 8);
    applyFlexibleCountDensity(info, idxs.length);
    applyFlexibleCountDensity(document.getElementById('flexible-tournament-match'), idxs.length);
    const circleCount = getFlexibleRoundCircleCount();
    const totalTurns = getFlexibleRoundTotalTurns();
    const natural = getFlexibleRoundMaxPlayers();
    const rawOverride = flexibleTournamentState.roundCirclesOverride;
    const hasOverride =
        rawOverride != null &&
        String(rawOverride).trim() !== '' &&
        !Number.isNaN(parseInt(String(rawOverride), 10)) &&
        parseInt(String(rawOverride), 10) >= 1;
    const circlesHint = hasOverride
        ? `задано вручную: <strong>${circleCount}</strong> (без учёта «${natural}» по составу; в маленьких командах игроки повторяются по кругу)`
        : `по числу игроков в самой большой команде (<strong>${natural}</strong>); в маленьких командах игроки повторяются по кругу`;
    const orderHint =
        flexibleTournamentState.turnOrder === 'byTeam'
            ? 'подряд по командам: сначала все ходы первой выбранной команды, затем второй и т.д.'
            : 'по кругу команд: в каждом круге по одному объясняющему с каждой команды по очереди';
    info.innerHTML = `
        <h3>Текущие результаты</h3>
        <div class="ft-score-strip host-ft-playing-inner host-ft-score-strip--match${idxs.length >= 6 ? ' host-ft-teams-dense host-ft-teams-dense--match' : ''}${idxs.length >= 9 ? ' ft-density-dense' : ''}${idxs.length >= 17 ? ' ft-density-lots' : ''}" data-team-count="${idxs.length}" data-count="${idxs.length}">${pills}</div>
        <p><strong>Кругов в раунде:</strong> ${circlesHint}</p>
        <p><strong>Порядок ходов:</strong> ${orderHint}</p>
        <p><strong>Команд в раунде:</strong> ${idxs.length} · <strong>Всего ходов:</strong> ${totalTurns}</p>
        ${canMove ? '<p class="hint ft-reorder-hint">Между ходами можно менять очередь стрелками на карточках. Очки и пропуски остаются у команды.</p>' : ''}
    `;
}

function updateFlexiblePlayerInfo() {
    const el = document.getElementById('ft-current-player-info');
    if (!el) return;
    const turn = getFlexibleCurrentTurn();
    if (!turn) {
        const idxs = flexibleTournamentState.roundTeamIndices;
        const k = idxs && idxs.length ? idxs.length : 0;
        const circleCount = getFlexibleRoundCircleCount();
        const total = circleCount * k;
        const done =
            flexibleTournamentState.isFlexibleMode &&
            k > 0 &&
            circleCount > 0 &&
            (flexibleTournamentState.flexibleTurnIndex || 0) >= total;
        el.innerHTML = done
            ? '<h3>Раунд сыгран</h3><p>Все ходы этого раунда завершены. Нажмите «Завершить раунд».</p>'
            : '<p>Нет данных по раунду</p>';
        return;
    }
    const k = flexibleTournamentState.roundTeamIndices.length;
    const isByTeam = turn.turnOrder === 'byTeam';
    const circleLabel = isByTeam ? 'Ход в команде' : 'Круг';
    const posLabel = isByTeam ? 'Команда в раунде' : 'Порядок команд в круге';
    const posLine = isByTeam
        ? `<p><strong>${posLabel}:</strong> ${turn.slot + 1} из ${k}</p>`
        : `<p><strong>${posLabel}:</strong> место ${turn.slot + 1} из ${k}</p>`;
    el.innerHTML = `
        <h3>Следующий ход</h3>
        <p><strong>Команда:</strong> ${turn.team.name}</p>
        <p><strong>Объясняет:</strong> ${turn.playerName}</p>
        <p><strong>${circleLabel}:</strong> ${turn.circle} из ${turn.circleMax} · <strong>Ход в раунде:</strong> ${turn.turnInRound} из ${turn.turnMax}</p>
        ${posLine}
    `;
    updateFlexibleMatchScreen();
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function startNextFlexiblePlayer() {
    if (!flexibleTournamentState.isFlexibleMode || !flexibleTournamentState.roundTeamIndices.length) {
        showNotification('Сначала начните раунд');
        return;
    }
    if (!getFlexibleCurrentTurn()) {
        showNotification('Все ходы этого раунда уже сыграны. Нажмите «Завершить раунд».');
        updateFlexiblePlayerInfo();
        return;
    }
    updateFlexiblePlayerInfo();
    startGame();
}

function recordFlexiblePlayerTurnResult() {
    const turn = getFlexibleCurrentTurn();
    if (!turn) return;
    const slot = turn.slot;
    const teamGlobalIdx = turn.teamGlobalIdx;
    const roundScores = flexibleTournamentState.roundScores;
    if (roundScores[slot] == null) roundScores[slot] = 0;
    roundScores[slot] += Math.round(gameState.score);
    const usedSkips = countFlexibleTurnSkipsUsed();
    const roundSkips = ensureFlexibleRoundSkips();
    if (roundSkips[slot] == null) roundSkips[slot] = 0;
    roundSkips[slot] += usedSkips;

    try {
        flexibleTournamentState.roundPlayerResults.push({
            teamGlobalIndex: teamGlobalIdx,
            teamName: turn.team.name,
            playerName: turn.playerName,
            playerIndex: turn.playerIndex,
            circle: turn.circle,
            score: Math.round(gameState.score),
            skippedCount: usedSkips,
            correctWords: Array.isArray(gameState.correctWords) ? [...gameState.correctWords] : [],
            skippedWords: Array.isArray(gameState.skippedWordsList) ? [...gameState.skippedWordsList] : []
        });
    } catch (_) {}
    writeFlexibleTournamentToStorage();
}

function finalizeFlexibleTurnFromGame() {
    closeCustomWordPackDepletedOverlay();
    if (gameState) {
        gameState.awaitingCustomWordPack = false;
        gameState.finalWordPhase = false;
    }
    gameState.isPlaying = false;
    gameState.isPaused = false;

    if (gameState.timerInterval) {
        clearInterval(gameState.timerInterval);
        gameState.timerInterval = null;
    }
    if (competitiveState && competitiveState.prepTimer) {
        clearInterval(competitiveState.prepTimer);
        competitiveState.prepTimer = null;
    }

    if (settings.wordSource === 'custom' && CUSTOM_WORDS) {
        markWordsAsUsed();
    } else if (settings.wordSource === 'themes' && activeThemeId) {
        markThemeWordsAsUsed();
    }

    const finalScore = Math.round(gameState.score);
    const gameDuration = Math.round((Date.now() - gameState.startTime) / 1000);
    saveGameResults(finalScore, gameState.correctAnswers, gameState.skippedWords, gameDuration);

    recordFlexiblePlayerTurnResult();
    showFlexiblePlayerTurnResults();
}

function getFlexiblePendingTurnResult() {
    const turn = getFlexibleCurrentTurn();
    const results = flexibleTournamentState.roundPlayerResults;
    if (!turn || !results || !results.length) return null;
    const last = results[results.length - 1];
    if (
        last.teamGlobalIndex === turn.teamGlobalIdx &&
        last.playerIndex === turn.playerIndex &&
        last.circle === turn.circle &&
        last.playerName === turn.playerName
    ) {
        return last;
    }
    return null;
}

function applyFlexibleTurnWordCorrection() {
    const pts = calculateWordScore();
    const newScore = gameState.correctWords.length * pts;
    const oldScore = Math.round(gameState.score);
    const delta = newScore - oldScore;

    gameState.score = newScore;
    gameState.correctAnswers = gameState.correctWords.length;
    gameState.skippedWords = gameState.skippedWordsList.length;

    const turn = getFlexibleCurrentTurn();
    const pending = getFlexiblePendingTurnResult();
    if (turn && pending) {
        pending.score = newScore;
        pending.correctWords = [...gameState.correctWords];
        const oldSkips = Array.isArray(pending.skippedWords) ? pending.skippedWords.length : 0;
        pending.skippedWords = [...gameState.skippedWordsList];
        const newSkips = pending.skippedWords.length;
        pending.skippedCount = newSkips;
        const slot = turn.slot;
        const roundScores = flexibleTournamentState.roundScores;
        if (roundScores[slot] == null) roundScores[slot] = 0;
        roundScores[slot] += delta;
        const roundSkips = ensureFlexibleRoundSkips();
        if (roundSkips[slot] == null) roundSkips[slot] = 0;
        roundSkips[slot] += newSkips - oldSkips;
        if (roundSkips[slot] < 0) roundSkips[slot] = 0;
    }

    writeFlexibleTournamentToStorage();
    refreshFlexiblePlayerTurnResultsUI();
}

function moveFlexibleTurnWordBetweenLists(fromList, wordIndex) {
    if (fromList === 'skipped') {
        if (wordIndex < 0 || wordIndex >= gameState.skippedWordsList.length) return;
        const word = gameState.skippedWordsList.splice(wordIndex, 1)[0];
        if (word != null) gameState.correctWords.push(word);
    } else if (fromList === 'correct') {
        if (wordIndex < 0 || wordIndex >= gameState.correctWords.length) return;
        const word = gameState.correctWords.splice(wordIndex, 1)[0];
        if (word != null) gameState.skippedWordsList.push(word);
    } else {
        return;
    }
    applyFlexibleTurnWordCorrection();
}

function handleFlexibleTurnWordClick(e) {
    const screen = document.getElementById('flexible-turn-results');
    if (!screen || !screen.classList.contains('active')) return;
    const item = e.target.closest('.word-item--editable');
    if (!item) return;
    const list = item.getAttribute('data-ft-list');
    const idx = parseInt(item.getAttribute('data-ft-index'), 10);
    if (!list || Number.isNaN(idx)) return;

    const words =
        list === 'correct' ? gameState.correctWords : gameState.skippedWordsList;
    const word = words[idx];
    if (word == null) return;

    const msg = list === 'skipped' ? 'Засчитать слово?' : 'Не засчитать слово?';
    if (!confirm(msg)) return;

    moveFlexibleTurnWordBetweenLists(list, idx);
}

function initFlexibleTurnResultsWordEdit() {
    const root = document.querySelector('#flexible-turn-results .flexible-turn-words');
    if (!root || root.dataset.ftEditBound === '1') return;
    root.dataset.ftEditBound = '1';
    root.addEventListener('click', handleFlexibleTurnWordClick);
    root.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const item = e.target.closest('.word-item--editable');
        if (!item) return;
        e.preventDefault();
        handleFlexibleTurnWordClick({ target: item });
    });
}

function renderFlexibleTurnWordsList(containerId, words, emptyText, cssClass, listKind) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (words && words.length) {
        el.innerHTML = words
            .map(
                (word, i) =>
                    `<span class="word-item ${cssClass} word-item--editable" role="button" tabindex="0" ` +
                    `data-ft-list="${listKind}" data-ft-index="${i}" ` +
                    `title="Нажмите, чтобы исправить" aria-label="${escapeAttrFlexible(String(word))}">${escapeHtmlFlexible(String(word))}</span>`
            )
            .join('');
    } else {
        el.innerHTML = `<span class="no-words">${emptyText}</span>`;
    }
}

function refreshFlexiblePlayerTurnResultsUI() {
    const turn = getFlexibleCurrentTurn();
    const playerNameEl = document.getElementById('ft-turn-player-name');
    const teamNameEl = document.getElementById('ft-turn-team-name');
    const playerScoreEl = document.getElementById('ft-turn-player-score');
    const teamScoreEl = document.getElementById('ft-turn-team-score');
    const correctCountEl = document.getElementById('ft-turn-correct-count');
    const skippedCountEl = document.getElementById('ft-turn-skipped-count');

    const playerScore = Math.round(gameState.score);
    const teamScore =
        turn && flexibleTournamentState.roundScores
            ? flexibleTournamentState.roundScores[turn.slot] != null
                ? flexibleTournamentState.roundScores[turn.slot]
                : 0
            : 0;

    if (playerNameEl) playerNameEl.textContent = turn ? turn.playerName : '—';
    if (teamNameEl) teamNameEl.textContent = turn ? turn.team.name : '—';
    if (playerScoreEl) playerScoreEl.textContent = String(playerScore);
    if (teamScoreEl) teamScoreEl.textContent = String(teamScore);
    if (correctCountEl) correctCountEl.textContent = String(gameState.correctWords.length);
    if (skippedCountEl) skippedCountEl.textContent = String(gameState.skippedWordsList.length);

    renderFlexibleTurnWordsList(
        'ft-turn-correct-words',
        gameState.correctWords,
        'Нет отгаданных слов',
        'correct',
        'correct'
    );
    renderFlexibleTurnWordsList(
        'ft-turn-skipped-words',
        gameState.skippedWordsList,
        'Нет неугаданных слов',
        'skipped',
        'skipped'
    );
    updateFlexibleMatchScreen();
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function showFlexiblePlayerTurnResults() {
    initFlexibleTurnResultsWordEdit();
    refreshFlexiblePlayerTurnResultsUI();
    showScreen('flexible-turn-results');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function confirmFlexibleTurnContinue() {
    flexibleTournamentState.flexibleTurnIndex = (flexibleTournamentState.flexibleTurnIndex || 0) + 1;
    updateFlexibleMatchScreen();
    updateFlexiblePlayerInfo();
    showScreen('flexible-tournament-match');
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function endFlexiblePlayerTurn() {
    const turn = getFlexibleCurrentTurn();
    if (!turn) {
        showScreen('flexible-tournament-match');
        return;
    }
    recordFlexiblePlayerTurnResult();
    confirmFlexibleTurnContinue();
}

function endFlexibleRoundWithConfirm() {
    const msg =
        'Завершить раунд? Очки сыгранных ходов сохранятся. Несыгранные ходы этого раунда отменяются.';
    if (!confirm(msg)) return;
    endFlexibleRound();
}

function coerceFlexibleSkipCount(value) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n > 0 ? n : 0;
}

function countFlexibleTurnSkipsUsed() {
    if (gameState && Array.isArray(gameState.skippedWordsList)) {
        return gameState.skippedWordsList.length;
    }
    return coerceFlexibleSkipCount(gameState && gameState.skippedWords);
}

function ensureFlexibleRoundSkips() {
    const n = (flexibleTournamentState.roundTeamIndices || []).length;
    let skips = flexibleTournamentState.roundSkips;
    if (!Array.isArray(skips)) skips = [];
    if (skips.length !== n) {
        const next = [];
        for (let i = 0; i < n; i++) next.push(coerceFlexibleSkipCount(skips[i]));
        skips = next;
        flexibleTournamentState.roundSkips = skips;
    }
    return skips;
}

function formatFlexiblePointsSkipped(score, skipped) {
    return Math.round(Number(score) || 0) + ' / ' + coerceFlexibleSkipCount(skipped);
}

function renderFlexiblePointsSkippedHtml(score, skipped) {
    const sc = Math.round(Number(score) || 0);
    const sk = coerceFlexibleSkipCount(skipped);
    return (
        `<span class="ft-pts-skip" aria-label="${sc} очки, ${sk} пропущено">` +
        `<span class="ft-pts">${sc}</span>` +
        `<span class="ft-pts-sep"> / </span>` +
        `<span class="ft-sk">${sk}</span>` +
        `</span>`
    );
}

function renderFlexiblePointsSkippedLabelHtml(tie) {
    if (tie) {
        return (
            `<span class="ft-pts-lbl">очков</span>` +
            `<span class="ft-pts-sep"> / </span>` +
            `<span class="ft-sk-lbl">пропусков</span>` +
            `<span class="ft-sk-lbl-rest"> у каждого</span>`
        );
    }
    return (
        `<span class="ft-pts-lbl">очки</span>` +
        `<span class="ft-pts-sep"> / </span>` +
        `<span class="ft-sk-lbl">пропущено</span>`
    );
}

function compareFlexibleRoundStanding(a, b) {
    const as = Math.round(Number(a.score) || 0);
    const bs = Math.round(Number(b.score) || 0);
    if (bs !== as) return bs - as;
    const ak = coerceFlexibleSkipCount(a.skipped);
    const bk = coerceFlexibleSkipCount(b.skipped);
    if (ak !== bk) return ak - bk;
    return String(a.name || '').localeCompare(String(b.name || ''), 'ru');
}

function sameFlexibleRoundPlace(a, b) {
    return (
        Math.round(Number(a.score) || 0) === Math.round(Number(b.score) || 0) &&
        coerceFlexibleSkipCount(a.skipped) === coerceFlexibleSkipCount(b.skipped)
    );
}

/** Места раунда: больше очков выше; при равенстве очков меньше пропусков выше; ничья только если очки и пропуски совпали. */
function buildFlexibleRoundPodium(rows) {
    const list = (rows || []).map((r) => ({
        name: r && (r.name != null ? r.name : r.team) != null ? String(r.name != null ? r.name : r.team) : '—',
        score: Math.round(Number(r && (r.score != null ? r.score : r.roundTotal)) || 0),
        skipped: coerceFlexibleSkipCount(r && (r.skipped != null ? r.skipped : r.skips))
    }));
    list.sort(compareFlexibleRoundStanding);
    const groups = [];
    list.forEach((r) => {
        const last = groups[groups.length - 1];
        if (last && sameFlexibleRoundPlace(last, r)) last.names.push(r.name);
        else groups.push({ score: r.score, skipped: r.skipped, names: [r.name] });
    });
    const first = groups[0] || { names: [], score: 0, skipped: 0 };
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

function flexibleWinnerSizeClass(n) {
    if (n <= 1) return 'ft-winner--solo';
    if (n <= 4) return 'ft-winner--few';
    if (n <= 12) return 'ft-winner--many';
    return 'ft-winner--lots';
}

function renderFlexiblePlaceBlock(place, group) {
    if (!group || !group.names || !group.names.length) return '';
    const crowd = group.names.length >= 5 ? ' ft-winner-place--crowd' : '';
    const names = group.names
        .map((n) => `<span class="ft-winner-place-name">${escapeHtmlFlexible(n)}</span>`)
        .join('');
    return `<div class="ft-winner-place ft-winner-place--${place}${crowd}">
        <span class="ft-winner-place-rank">${place}</span>
        <div class="ft-winner-place-body">
            <div class="ft-winner-place-names">${names}</div>
            <div class="ft-winner-place-score">${renderFlexiblePointsSkippedHtml(group.score, group.skipped)}</div>
            <div class="ft-winner-place-stat-lbl ft-stat-lbl-split">${renderFlexiblePointsSkippedLabelHtml()}</div>
        </div>
    </div>`;
}

function renderFlexibleWinnerMarkup(podium) {
    const n = (podium.winners || []).length;
    const kicker = podium.tie ? 'Ничья' : 'Победитель';
    const names = (podium.winners || [])
        .map((name) => `<div class="ft-winner-name">${escapeHtmlFlexible(name)}</div>`)
        .join('');
    let places = '';
    if (podium.second || podium.third) {
        places = `<div class="ft-winner-podium">${renderFlexiblePlaceBlock(2, podium.second)}${renderFlexiblePlaceBlock(3, podium.third)}</div>`;
    }
    const standings = renderFlexibleRoundStandingsStrip(podium.standings || []);
    return `<div class="ft-winner-confetti" aria-hidden="true"></div>
        <div class="ft-winner ${flexibleWinnerSizeClass(n)}${podium.tie ? ' ft-winner--tie' : ''}" data-winner-count="${n}" data-team-count="${podium.teamCount || n}" data-tie="${podium.tie ? '1' : '0'}" data-score="${podium.winnerScore}" data-skipped="${coerceFlexibleSkipCount(podium.winnerSkipped)}">
            <p class="ft-winner-kicker">${kicker}</p>
            <div class="ft-winner-names">${names}</div>
            <div class="ft-winner-score">${renderFlexiblePointsSkippedHtml(podium.winnerScore, podium.winnerSkipped)}</div>
            <p class="ft-winner-score-lbl ft-stat-lbl-split">${renderFlexiblePointsSkippedLabelHtml(!!podium.tie)}</p>
            ${places}
            ${standings}
        </div>`;
}

function renderFlexibleRoundStandingsStrip(standings) {
    if (!standings || !standings.length) return '';
    const n = standings.length;
    const cards = standings
        .map(
            (r) => `
            <div class="host-ft-score-card" data-score="${Math.round(Number(r.score) || 0)}" data-skipped="${coerceFlexibleSkipCount(r.skipped)}">
                <span class="host-ft-card-name">${escapeHtmlFlexible(r.name)}</span>
                <strong class="host-ft-card-num">${renderFlexiblePointsSkippedHtml(r.score, r.skipped)}</strong>
                <span class="host-ft-card-stat-lbl ft-stat-lbl-split">${renderFlexiblePointsSkippedLabelHtml()}</span>
            </div>`
        )
        .join('');
    const dense = n >= 6 ? ' host-ft-teams-dense host-ft-teams-dense--match' : '';
    const density = (n >= 9 ? ' ft-density-dense' : '') + (n >= 17 ? ' ft-density-lots' : '');
    return `<div class="ft-round-standings">
        <p class="ft-round-standings-lbl">Счёт раунда</p>
        <div class="ft-score-strip host-ft-playing-inner host-ft-score-strip--match${dense}${density}" data-team-count="${n}" data-count="${n}">${cards}</div>
    </div>`;
}

function fillFtWinnerConfetti(el, count) {
    if (!el) return;
    el.textContent = '';
    const colors = ['#fde047', '#86efac', '#f9a8d4', '#a5b4fc', '#ffffff', '#fdba74', '#67e8f9', '#fca5a5'];
    const n = Math.max(8, Number(count) || 24);
    for (let i = 0; i < n; i++) {
        const s = document.createElement('i');
        s.style.left = Math.random() * 100 + '%';
        s.style.background = colors[i % colors.length];
        s.style.animationDelay = (Math.random() * 2.2).toFixed(2) + 's';
        s.style.animationDuration = (2.6 + Math.random() * 2.4).toFixed(2) + 's';
        s.style.setProperty('--dx', (Math.random() * 36 - 18).toFixed(1) + 'vw');
        s.style.setProperty('--rot', (480 + Math.random() * 480).toFixed(0) + 'deg');
        s.style.width = 6 + Math.round(Math.random() * 8) + 'px';
        s.style.height = 8 + Math.round(Math.random() * 12) + 'px';
        if (i % 4 === 0) s.style.borderRadius = '50%';
        el.appendChild(s);
    }
}

function endFlexibleRound() {
    const idxs = flexibleTournamentState.roundTeamIndices;
    if (!idxs || !idxs.length) {
        flexibleAfterRoundToSetup();
        return;
    }
    const scores = flexibleTournamentState.roundScores || [];
    const skips = ensureFlexibleRoundSkips();
    const teams = flexibleTournamentState.teams;
    const rows = idxs.map((ti, i) => ({
        name: teams[ti] ? teams[ti].name : '—',
        score: scores[i] != null ? Math.round(scores[i]) : 0,
        skipped: skips[i] != null ? coerceFlexibleSkipCount(skips[i]) : 0
    }));
    const podium = buildFlexibleRoundPodium(rows);
    window.__aliasFlexibleRoundPodium = podium;
    const totalTurns = getFlexibleRoundTotalTurns();
    if (totalTurns > 0) flexibleTournamentState.flexibleTurnIndex = totalTurns;
    const sumEl = document.getElementById('flexible-round-summary');
    const resultsScreen = document.getElementById('flexible-round-results');
    if (resultsScreen) {
        resultsScreen.classList.toggle('ft-winner-many', podium.winners.length >= 5);
        resultsScreen.classList.toggle('ft-winner-lots', podium.winners.length >= 13);
        resultsScreen.classList.remove('ft-density-dense', 'ft-density-lots');
        delete resultsScreen.dataset.count;
    }
    if (sumEl) {
        sumEl.innerHTML = renderFlexibleWinnerMarkup(podium);
        fillFtWinnerConfetti(sumEl.querySelector('.ft-winner-confetti'), 28);
    }
    clearFlexibleNextRoundPicks();
    showScreen('flexible-round-results');
    writeFlexibleTournamentToStorage();
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function cancelFlexibleRound() {
    if (!confirm('Отменить текущий раунд? Очки этого раунда не засчитаются.')) return;
    flexibleTournamentState.roundTeamIndices = [];
    flexibleTournamentState.flexibleTurnIndex = 0;
    flexibleTournamentState.roundScores = [];
    flexibleTournamentState.roundSkips = [];
    flexibleTournamentState.roundPlayerResults = [];
    flexibleTournamentState.pendingRoundTeamIndices = null;
    clearFlexibleNextRoundPicks();
    showScreen('flexible-tournament-setup');
    writeFlexibleTournamentToStorage();
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

// -------------------------
// Соревновательный режим
// -------------------------

function showCompetitiveSetup() {
    // Перед входом в соревновательный режим очищаем следы предыдущей игры
    flexibleTournamentState.isFlexibleMode = false;
    resetGameUI();
    competitiveState.isCompetitiveMode = true;
    if (!Array.isArray(competitiveState.players)) competitiveState.players = [];
    renderCompetitivePlayers();
    // Показать таблицу в игровом экране и перейти на него
    showScreen('game-screen');
    const sb = document.getElementById('competitive-scoreboard');
    if (sb) sb.style.display = '';
    // Скрыть подготовку
    const prep = document.getElementById('competitive-prep');
    if (prep) prep.style.display = 'none';
    // Обнулить общий UI слова/счетчик
    document.getElementById('current-word').textContent = 'Нажмите "Начать раунд"';
}

function renderCompetitivePlayers() {
    const list = document.getElementById('competitive-players-list');
    if (!list) return;
    list.innerHTML = '';
    competitiveState.players.forEach((p, idx) => {
        const row = document.createElement('div');
        row.className = 'competitive-player-row' + (idx === competitiveState.currentPlayerIndex ? ' active' : '');
        row.innerHTML = `
            <span class="competitive-player-name">${p.name}</span>
            <span class="competitive-player-score">${p.score ?? 0}</span>
            <span class="competitive-player-actions">
                <button class="btn btn-danger btn-small" onclick="removeCompetitivePlayer(${idx})">Удалить</button>
            </span>
        `;
        list.appendChild(row);
    });
    // Обновляем подпись кнопки старта
    const startBtn = document.getElementById('competitive-start-btn');
    if (startBtn) {
        const next = competitiveState.players[competitiveState.currentPlayerIndex];
        const name = next ? next.name : '';
        startBtn.textContent = name ? `Начать раунд — ${name}` : 'Начать раунд';
    }
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
}

function addCompetitivePlayerFromInput() {
    const input = document.getElementById('competitive-player-name');
    if (!input) return;
    const name = (input.value || '').trim();
    if (!name) { showNotification('Введите имя игрока'); return; }
    competitiveState.players.push({ id: Date.now() + Math.random(), name, score: 0 });
    input.value = '';
    renderCompetitivePlayers();
}

function removeCompetitivePlayer(index) {
    if (index < 0 || index >= competitiveState.players.length) return;
    competitiveState.players.splice(index, 1);
    if (competitiveState.currentPlayerIndex >= competitiveState.players.length) {
        competitiveState.currentPlayerIndex = 0;
    }
    renderCompetitivePlayers();
}

function startCompetitive() {
    if (!competitiveState.players.length) {
        showNotification('Добавьте хотя бы одного игрока');
        return;
    }
    startGame();
}

function startCompetitivePreparation() {
    const prep = document.getElementById('competitive-prep');
    const nameEl = document.getElementById('prep-player-name');
    const countdownEl = document.getElementById('prep-countdown');
    const player = competitiveState.players[competitiveState.currentPlayerIndex];
    if (!player) return;
    if (nameEl) nameEl.textContent = player.name;
    let left = competitiveState.prepSeconds;
    if (countdownEl) countdownEl.textContent = String(left);
    if (prep) prep.style.display = '';
    if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
    clearInterval(competitiveState.prepTimer);
    competitiveState.prepTimer = setInterval(() => {
        left--;
        if (countdownEl) countdownEl.textContent = String(Math.max(left, 0));
        if (typeof window.__aliasStandaloneHostPush === 'function') window.__aliasStandaloneHostPush(null);
        if (left <= 0) {
            clearInterval(competitiveState.prepTimer);
            if (prep) prep.style.display = 'none';
            startTimer();
            showCurrentWord();
        }
    }, 1000);
}

function endCompetitivePlayerTurn() {
    // Добавляем очки текущему игроку
    const player = competitiveState.players[competitiveState.currentPlayerIndex];
    if (player) {
        player.score = (player.score || 0) + Math.round(gameState.score);
    }
    renderCompetitivePlayers();
    // Переход к следующему игроку по кругу
    competitiveState.currentPlayerIndex = (competitiveState.currentPlayerIndex + 1) % Math.max(competitiveState.players.length, 1);
    renderCompetitivePlayers();
    // Возвращаемся к экрану таблицы и ждем ручного старта следующего раунда
    showScreen('game-screen');
    const sb = document.getElementById('competitive-scoreboard');
    if (sb) sb.style.display = '';
    document.getElementById('current-word').textContent = 'Нажмите "Начать раунд"';
}

function endCompetitiveGame() {
    // Мгновенно завершаем текущий раунд, если он идет
    if (gameState.isPlaying) {
        // Это вызовет endCompetitivePlayerTurn через endGame
        endGame();
        return;
    }
    // Показать итоговую таблицу
    showCompetitiveResults();
}

function showCompetitiveResults() {
    const list = document.getElementById('competitive-results-list');
    if (list) {
        const sorted = [...competitiveState.players].sort((a,b) => (b.score||0) - (a.score||0));
        list.innerHTML = sorted.map(p => `
            <div class="competitive-results-row">
                <span>${p.name}</span>
                <span>${p.score || 0}</span>
            </div>
        `).join('');
    }
    showScreen('competitive-results');
}

function resetCompetitive() {
    competitiveState.players = [];
    competitiveState.currentPlayerIndex = 0;
    renderCompetitivePlayers();
}
