/**
 * Синхронизация окна ведущего с display.html через BroadcastChannel.
 * Работает только в браузере; интернет не нужен.
 */
(function () {
    var CHANNEL = 'alias-standalone-v1';
    var LS_KEY = 'alias-standalone-sync-v1';
    var bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null;
    var msgSeq = 0;
    /* Новая вкладка ведущего — новый сеанс. Иначе зал, уже открытый, отбрасывает кадры: счётчик _seq начинается с 1, а у зала последний номер ещё от прошлого сеанса. */
    var hostSession = Date.now();
    /* Новый сеанс ведущего начинает звуковые счётчики заново — убираем метки прошлого сеанса. */
    try {
        localStorage.removeItem('alias-standalone-gong-claim-v1');
        localStorage.removeItem('alias-standalone-prep-claim-v1');
    } catch (eClaimReset) {}
    var lastBannerRevSentWithSrc = -1;
    var lastThemeCoverSent = '';
    window.__aliasBannerForceSync = true;
    window.__aliasBannerReady = false;

    function safeText(el) {
        if (!el) return '';
        return String(el.textContent || '').trim();
    }

    function wordItemsFromList(listId) {
        var el = document.getElementById(listId);
        if (!el) return [];
        var nodes = el.querySelectorAll('.word-item');
        var out = [];
        for (var i = 0; i < nodes.length; i++) {
            var t = safeText(nodes[i]);
            if (t) out.push(t);
        }
        return out;
    }

    function scrapeMatchHeader() {
        var mr = document.getElementById('match-result');
        if (!mr) return null;
        var teams = mr.querySelectorAll('.match-result .team-result');
        if (teams.length < 2) return null;
        return {
            team1Name: safeText(teams[0].querySelector('.team-name')),
            team1Score: safeText(teams[0].querySelector('.team-score')),
            team2Name: safeText(teams[1].querySelector('.team-name')),
            team2Score: safeText(teams[1].querySelector('.team-score')),
            winnerLine: safeText(mr.querySelector('.winner h4'))
        };
    }

    function scrapeMatchBreakdown() {
        var root = document.getElementById('player-words-breakdown');
        if (!root) return [];
        var sections = [];
        var tb = root.querySelector('.teams-breakdown');
        if (!tb) return [];
        tb.querySelectorAll('.team-breakdown').forEach(function (teamEl) {
            var teamName = safeText(teamEl.querySelector('h4'));
            var players = [];
            teamEl.querySelectorAll('.player-block').forEach(function (pb) {
                var header = safeText(pb.querySelector('.player-header'));
                var correctWords = [];
                var skippedWords = [];
                pb.querySelectorAll('.words-sub').forEach(function (sub) {
                    var title = safeText(sub.querySelector('.words-sub-title'));
                    var words = [];
                    sub.querySelectorAll('.word-item').forEach(function (n) {
                        var w = safeText(n);
                        if (w) words.push(w);
                    });
                    if (/Отгаданные/i.test(title)) correctWords = words;
                    else if (/Пропущенные/i.test(title)) skippedWords = words;
                });
                players.push({ header: header, correctWords: correctWords, skippedWords: skippedWords });
            });
            sections.push({ teamName: teamName, players: players });
        });
        return sections;
    }

    function scrapeFlexibleWinner() {
        if (window.__aliasFlexibleRoundPodium && window.__aliasFlexibleRoundPodium.winners) {
            return window.__aliasFlexibleRoundPodium;
        }
        if (typeof window.buildFlexibleRoundPodium === 'function') {
            var scores = scrapeFlexibleMatchScores();
            if (scores.length) return window.buildFlexibleRoundPodium(scores);
        }
        return {
            winners: [],
            winnerScore: 0,
            tie: false,
            second: null,
            third: null,
            teamCount: 0
        };
    }

    function buildMatchResultsPayload() {
        var head = scrapeMatchHeader();
        var breakdown = scrapeMatchBreakdown();
        var nextTxt = safeText(document.getElementById('next-match-announcement'));
        if (!head && !breakdown.length && !nextTxt) {
            return {
                variant: 'generic',
                title: 'Результаты матча',
                body:
                    safeText(document.getElementById('match-result')) +
                    '\n\n' +
                    safeText(document.getElementById('player-words-breakdown'))
            };
        }
        return {
            variant: 'match',
            title: 'Результаты матча',
            team1Name: head ? head.team1Name : '',
            team1Score: head ? head.team1Score : '',
            team2Name: head ? head.team2Name : '',
            team2Score: head ? head.team2Score : '',
            winnerLine: head ? head.winnerLine : '',
            nextMatchText: nextTxt,
            breakdown: breakdown
        };
    }

    function scrapeCompetitiveHall() {
        var list = document.getElementById('competitive-players-list');
        if (!list) return null;
        var rowNodes = list.querySelectorAll('.competitive-player-row');
        if (!rowNodes.length) return { players: [], currentPlayerName: '' };
        var players = [];
        var currentPlayerName = '';
        for (var i = 0; i < rowNodes.length; i++) {
            var row = rowNodes[i];
            var name = safeText(row.querySelector('.competitive-player-name'));
            var score = safeText(row.querySelector('.competitive-player-score'));
            players.push({ name: name, score: score });
            if (row.classList && row.classList.contains('active')) {
                currentPlayerName = name;
            }
        }
        return { players: players, currentPlayerName: currentPlayerName };
    }

    function scrapeCompetitiveFinalResults() {
        var list = document.getElementById('competitive-results-list');
        if (!list) return [];
        var rows = [];
        list.querySelectorAll('.competitive-results-row').forEach(function (row) {
            var spans = row.querySelectorAll('span');
            if (spans.length >= 2) {
                rows.push({ name: safeText(spans[0]), score: safeText(spans[1]) });
            }
        });
        return rows;
    }

    function scrapeFlexibleCallTeams() {
        var root = document.getElementById('ft-call-teams');
        if (!root) return [];
        var out = [];
        root.querySelectorAll('.ft-call-card').forEach(function (card) {
            var h = card.querySelector('h3');
            var p = card.querySelector('p');
            var name = safeText(h);
            if (!name) return;
            out.push({ name: name, players: safeText(p) });
        });
        return out;
    }

    function scrapeFlexibleMatchScores() {
        var fts = typeof flexibleTournamentState !== 'undefined' ? flexibleTournamentState : null;
        if (fts && Array.isArray(fts.roundTeamIndices) && fts.roundTeamIndices.length) {
            var scores = Array.isArray(fts.roundScores) ? fts.roundScores : [];
            var skips = Array.isArray(fts.roundSkips) ? fts.roundSkips : [];
            return fts.roundTeamIndices.map(function (ti, i) {
                var t = fts.teams && fts.teams[ti];
                return {
                    name: t && t.name ? String(t.name) : '—',
                    score: scores[i] != null ? Math.round(Number(scores[i]) || 0) : 0,
                    skipped: skips[i] != null ? Math.max(0, Math.round(Number(skips[i]) || 0)) : 0
                };
            });
        }
        var root = document.getElementById('ft-match-info');
        if (!root) return [];
        var out = [];
        var cards = root.querySelectorAll('.host-ft-score-card, .ft-score-pill');
        cards.forEach(function (pill) {
            var nameEl = pill.querySelector('.host-ft-card-name');
            var name = nameEl
                ? safeText(nameEl)
                : (function () {
                      var clone = pill.cloneNode(true);
                      var st = clone.querySelector('strong');
                      if (st) st.remove();
                      var lb = clone.querySelector('.host-ft-card-stat-lbl');
                      if (lb) lb.remove();
                      return safeText(clone);
                  })();
            var scoreAttr = pill.getAttribute('data-score');
            var skipAttr = pill.getAttribute('data-skipped');
            var strong = pill.querySelector('strong');
            var raw = strong ? safeText(strong) : '0';
            var score = scoreAttr != null && scoreAttr !== '' ? scoreAttr : raw.split('/')[0];
            var skipped = skipAttr != null && skipAttr !== '' ? skipAttr : 0;
            if (name) out.push({ name: name, score: score, skipped: skipped });
        });
        return out;
    }

    function flexibleMatchPlayerBlock() {
        var el = document.getElementById('ft-current-player-info');
        if (!el) return '';
        return String(el.innerText || el.textContent || '').trim();
    }

    function buildResultsPayload(screenId) {
        if (screenId === 'results') {
            var pairBd = document.getElementById('pair-results-breakdown');
            var isPair = pairBd && !pairBd.classList.contains('hidden');
            if (isPair) {
                var pairLegsPayload = [];
                try {
                    var pgsRes = typeof pairGameState !== 'undefined' ? pairGameState : null;
                    if (pgsRes && pgsRes.legs) {
                        var labels = ['Первый Игрок', 'Второй Игрок'];
                        for (var li = 0; li < 2; li++) {
                            var accScore = 0;
                            var accCorrect = 0;
                            var accSkipped = 0;
                            var accCorrectWords = [];
                            var accSkippedWords = [];
                            for (var legi = li; legi < pgsRes.legs.length; legi += 2) {
                                var lg = pgsRes.legs[legi];
                                if (!lg) continue;
                                accScore += lg.score != null ? Number(lg.score) || 0 : 0;
                                accCorrect += lg.correctAnswers != null ? Number(lg.correctAnswers) || 0 : 0;
                                accSkipped += lg.skippedWords != null ? Number(lg.skippedWords) || 0 : 0;
                                if (Array.isArray(lg.correctWords)) accCorrectWords = accCorrectWords.concat(lg.correctWords);
                                if (Array.isArray(lg.skippedWordsList)) {
                                    accSkippedWords = accSkippedWords.concat(lg.skippedWordsList);
                                }
                            }
                            pairLegsPayload.push({
                                label: labels[li],
                                score: accScore,
                                correct: accCorrect,
                                skipped: accSkipped,
                                correctWords: accCorrectWords,
                                skippedWords: accSkippedWords
                            });
                        }
                    }
                } catch (ePairRes) {}
                if (!pairLegsPayload.length) {
                    pairLegsPayload = [
                        {
                            label: 'Первый Игрок',
                            score: safeText(document.getElementById('pair-leg1-score')) || '0',
                            correct: 0,
                            skipped: 0,
                            correctWords: [],
                            skippedWords: []
                        },
                        {
                            label: 'Второй Игрок',
                            score: safeText(document.getElementById('pair-leg2-score')) || '0',
                            correct: 0,
                            skipped: 0,
                            correctWords: [],
                            skippedWords: []
                        }
                    ];
                }
                return {
                    variant: 'pair-round',
                    title: safeText(document.getElementById('results-title')) || 'Результаты игры на двоих',
                    finalScore: safeText(document.getElementById('final-score')),
                    category: safeText(document.getElementById('game-category-result')),
                    pairLegs: pairLegsPayload,
                    correctWords: wordItemsFromList('correct-words-list'),
                    skippedWords: wordItemsFromList('skipped-words-list')
                };
            }
            return {
                variant: 'round',
                title: 'Результаты раунда',
                finalScore: safeText(document.getElementById('final-score')),
                correct: safeText(document.getElementById('correct-answers')),
                skipped: safeText(document.getElementById('skipped-words')),
                duration: safeText(document.getElementById('game-time-result')),
                category: safeText(document.getElementById('game-category-result')),
                correctWords: wordItemsFromList('correct-words-list'),
                skippedWords: wordItemsFromList('skipped-words-list')
            };
        }
        if (screenId === 'match-results') {
            return buildMatchResultsPayload();
        }
        if (screenId === 'tournament-results') {
            return {
                variant: 'generic',
                title: 'Победитель турнира',
                body: safeText(document.getElementById('tournament-winner'))
            };
        }
        if (screenId === 'competitive-results') {
            var crow = scrapeCompetitiveFinalResults();
            if (crow.length) {
                return {
                    variant: 'competitive',
                    title: 'Итоги игры',
                    subtitle: 'Соревновательный режим',
                    rows: crow
                };
            }
            return {
                variant: 'generic',
                title: 'Итоги',
                body: safeText(document.getElementById('competitive-results-list'))
            };
        }
        if (screenId === 'flexible-turn-results') {
            function scrapeFtTurnWords(containerId) {
                var root = document.getElementById(containerId);
                if (!root) return [];
                var words = [];
                root.querySelectorAll('.word-item').forEach(function (el) {
                    var t = safeText(el);
                    if (t) words.push(t);
                });
                return words;
            }
            return {
                variant: 'flexible-turn',
                title: 'Итог хода',
                playerName: safeText(document.getElementById('ft-turn-player-name')),
                teamName: safeText(document.getElementById('ft-turn-team-name')),
                playerScore: safeText(document.getElementById('ft-turn-player-score')),
                teamScore: safeText(document.getElementById('ft-turn-team-score')),
                correctCount: safeText(document.getElementById('ft-turn-correct-count')),
                skippedCount: safeText(document.getElementById('ft-turn-skipped-count')),
                correctWords: scrapeFtTurnWords('ft-turn-correct-words'),
                skippedWords: scrapeFtTurnWords('ft-turn-skipped-words')
            };
        }
        if (screenId === 'flexible-round-results') {
            var podium = scrapeFlexibleWinner();
            return {
                variant: 'flexible-round',
                title: podium.tie ? 'Ничья' : 'Победитель',
                winners: podium.winners || [],
                winnerScore: podium.winnerScore,
                winnerSkipped: podium.winnerSkipped != null ? podium.winnerSkipped : 0,
                tie: !!podium.tie,
                second: podium.second || null,
                third: podium.third || null,
                teamCount: podium.teamCount || (podium.winners ? podium.winners.length : 0),
                standings: Array.isArray(podium.standings) ? podium.standings : []
            };
        }
        return null;
    }

    function buildState(flash) {
        var wordEl = document.getElementById('current-word');
        var prep = document.getElementById('competitive-prep');
        var active = document.querySelector('.screen.active');
        var screenId = active ? active.id : '';
        var gs = typeof gameState !== 'undefined' ? gameState : null;

        /* Пустая строка снимает inline display:none — элемент виден по CSS (flex). Раньше требовали display !== '', из‑за чего зал никогда не видел фазу prep. */
        var prepVisible = !!(prep && prep.style.display !== 'none');
        var phase = 'idle';
        var results = null;
        var tournamentBoard = null;

        if (
            screenId === 'results' ||
            screenId === 'match-results' ||
            screenId === 'tournament-results' ||
            screenId === 'competitive-results' ||
            screenId === 'flexible-turn-results' ||
            screenId === 'flexible-round-results'
        ) {
            phase = 'results';
            results = buildResultsPayload(screenId);
        } else if (screenId === 'pause-screen') {
            phase = 'paused';
        } else if (screenId === 'pair-swap-screen') {
            phase = 'pair-swap';
        } else if (screenId === 'pair-lobby') {
            phase = 'prep';
        } else if (screenId === 'theme-picker') {
            phase = 'theme-picker';
        } else if (screenId === 'tournament-match') {
            phase = 'tournament-wait';
            tournamentBoard = {
                boardTitle: 'Турнир',
                matchInfo: safeText(document.getElementById('match-info')),
                playerInfo: safeText(document.getElementById('current-player-info'))
            };
        } else if (screenId === 'flexible-tournament-call') {
            phase = 'flexible-call';
            tournamentBoard = {
                boardTitle: '',
                hallMode: 'flexible-call',
                roundTitle: 'Раунд',
                roundSubtitle: 'На экране зала отображаются команды этого раунда.',
                callTeams: scrapeFlexibleCallTeams(),
                matchInfo: '',
                playerInfo: ''
            };
        } else if (screenId === 'flexible-tournament-match') {
            phase = 'tournament-wait';
            var ftTurnBoard = typeof getFlexibleCurrentTurn === 'function' ? getFlexibleCurrentTurn() : null;
            var ftsBoard = typeof flexibleTournamentState !== 'undefined' ? flexibleTournamentState : null;
            var ftRoundDone = false;
            if (ftsBoard && ftsBoard.roundTeamIndices && ftsBoard.roundTeamIndices.length && typeof getFlexibleRoundTotalTurns === 'function') {
                var totTurns = getFlexibleRoundTotalTurns();
                if (totTurns > 0 && (ftsBoard.flexibleTurnIndex || 0) >= totTurns) {
                    ftRoundDone = true;
                }
            }
            var matchScores = scrapeFlexibleMatchScores();
            var matchPodium = null;
            if (ftRoundDone && typeof window.buildFlexibleRoundPodium === 'function') {
                matchPodium = window.buildFlexibleRoundPodium(matchScores);
            }
            tournamentBoard = {
                boardTitle: '',
                hallMode: 'flexible-match',
                matchScores: matchScores,
                playerInfo: flexibleMatchPlayerBlock(),
                matchInfo: safeText(document.getElementById('ft-match-info')),
                flexibleNextTeam: ftTurnBoard && ftTurnBoard.team ? ftTurnBoard.team.name : '',
                flexibleNextPlayer: ftTurnBoard ? ftTurnBoard.playerName : '',
                flexibleNextTeamSlot: ftTurnBoard && typeof ftTurnBoard.slot === 'number' ? ftTurnBoard.slot : -1,
                flexibleRoundComplete: ftRoundDone,
                podium: matchPodium
            };
        } else if (screenId === 'game-screen') {
            if (prepVisible) phase = 'prep';
            else if (gs && gs.isPaused) phase = 'paused';
            else if (gs && gs.finalWordPhase) phase = 'final-word';
            else if (gs && gs.isPlaying) phase = 'playing';
            else phase = 'lobby';
        }

        var progress = 100;
        if (gs && gs.timeLimit > 0) progress = (gs.timeRemaining / gs.timeLimit) * 100;

        var competitiveHall = null;
        var flexibleExplainer = null;
        if (screenId === 'game-screen') {
            var sbEl = document.getElementById('competitive-scoreboard');
            var sbVis = !!(sbEl && sbEl.style.display !== 'none');
            if (sbVis) {
                var hall = scrapeCompetitiveHall();
                if (hall && hall.players.length) {
                    competitiveHall = hall;
                }
            }
            try {
                var ftsEx = typeof flexibleTournamentState !== 'undefined' ? flexibleTournamentState : null;
                if (ftsEx && ftsEx.isFlexibleMode && ftsEx.roundTeamIndices && ftsEx.roundTeamIndices.length) {
                    if (typeof getFlexibleCurrentTurn === 'function') {
                        var ftEx = getFlexibleCurrentTurn();
                        if (ftEx && ftEx.team && ftEx.playerName) {
                            flexibleExplainer = { teamName: ftEx.team.name, playerName: ftEx.playerName };
                        }
                    }
                }
            } catch (eFlex) {}
        }

        var wordForHall = safeText(wordEl);
        var wordNumForHall = gs ? gs.currentWordIndex + 1 : 0;
        if (screenId === 'game-screen' && prepVisible) {
            wordForHall = '';
            wordNumForHall = 0;
        }

        var hallScoreboard = null;
        if (screenId === 'game-screen' && typeof buildHallScoreboardForSync === 'function') {
            hallScoreboard = buildHallScoreboardForSync();
        }

        var themeName = '';
        var themeCover = '';
        if (gs && gs.themeName) {
            themeName = String(gs.themeName);
        }
        if (gs && gs.themeCover) {
            themeCover = String(gs.themeCover);
        }
        if (typeof activeThemeId !== 'undefined' && activeThemeId && typeof getThemeById === 'function') {
            var th = getThemeById(activeThemeId);
            if (th) {
                if (screenId === 'pair-lobby' && th.name) themeName = String(th.name);
                else if (!themeName && th.name) themeName = String(th.name);
                if (!themeCover && th.cover) themeCover = String(th.cover);
            }
        }

        var themePicker = null;
        if (screenId === 'theme-picker' && typeof getThemesForHallPicker === 'function') {
            try {
                var titleEl = document.getElementById('theme-picker-title');
                var leadEl = document.getElementById('theme-picker-lead');
                themePicker = {
                    title: titleEl ? safeText(titleEl) : 'Выберите тему',
                    lead: leadEl ? safeText(leadEl) : 'Ведущий выбирает тему',
                    themes: getThemesForHallPicker()
                };
            } catch (eTp) {
                themePicker = null;
            }
        }

        var pairGame = null;
        var pairSwap = null;
        try {
            var pgs = typeof pairGameState !== 'undefined' ? pairGameState : null;
            if (pgs && pgs.mode === 'pair') {
                var turnIdx = pgs.currentLeg || 0;
                var playerNum = (turnIdx % 2) + 1;
                var circlesN = 1;
                if (typeof pairCircleCount === 'function') circlesN = pairCircleCount();
                else if (pgs.circles) circlesN = parseInt(pgs.circles, 10) || 1;
                var totalTurns = typeof pairTotalTurns === 'function' ? pairTotalTurns() : circlesN * 2;
                pairGame = {
                    leg: playerNum,
                    totalLegs: totalTurns,
                    circles: circlesN,
                    circle: Math.floor(turnIdx / 2) + 1,
                    playerLabel: playerNum === 1 ? 'Первый Игрок' : 'Второй Игрок'
                };
                if (screenId === 'pair-swap-screen' && pgs.legs && pgs.legs.length) {
                    var prevIdx = Math.max(0, turnIdx - 1);
                    var legPrev = pgs.legs[prevIdx] || {};
                    var finishedLabel = prevIdx % 2 === 0 ? 'Первый Игрок' : 'Второй Игрок';
                    var nextLabel = turnIdx % 2 === 0 ? 'Первый Игрок' : 'Второй Игрок';
                    var correctSwap = legPrev.correctAnswers != null ? legPrev.correctAnswers : 0;
                    var skippedSwap = legPrev.skippedWords != null ? legPrev.skippedWords : 0;
                    var correctWordsSwap = Array.isArray(legPrev.correctWords)
                        ? legPrev.correctWords.slice()
                        : [];
                    var skippedWordsSwap = Array.isArray(legPrev.skippedWordsList)
                        ? legPrev.skippedWordsList.slice()
                        : [];
                    pairSwap = {
                        nextPlayerLabel: nextLabel,
                        finishedLabel: finishedLabel,
                        leg1Score: legPrev.score != null ? legPrev.score : 0,
                        leg1Correct: correctSwap,
                        leg1Skipped: skippedSwap,
                        leg1Meta: correctSwap + ' угадано, ' + skippedSwap + ' пропущено',
                        correctWords: correctWordsSwap,
                        skippedWords: skippedWordsSwap
                    };
                }
            }
        } catch (ePair) {}

        var prepTitle = '';
        var prepNameOut = safeText(document.getElementById('prep-player-name'));
        var prepCountOut = safeText(document.getElementById('prep-countdown'));
        if (prep) {
            var ptEl = prep.querySelector('.prep-title');
            prepTitle = ptEl ? safeText(ptEl) : '';
        }
        if (screenId === 'pair-lobby') {
            prepTitle = 'Подготовка';
            prepNameOut = 'Первый Игрок';
            prepCountOut = 'Ожидание старта';
        }

        return {
            flash: flash || null,
            state: {
                screenId: screenId,
                phase: phase,
                word: wordForHall,
                timeRemaining: gs ? gs.timeRemaining : 0,
                timeLimit: gs ? gs.timeLimit : 60,
                score: gs ? Math.round(gs.score) : 0,
                wordNumber: wordNumForHall,
                correctCount: gs && gs.correctAnswers != null ? gs.correctAnswers : 0,
                skippedCount: gs && gs.skippedWords != null ? gs.skippedWords : 0,
                prepCountdown: prepCountOut,
                prepName: prepNameOut,
                prepTitle: prepTitle,
                themeName: themeName,
                themeCover: themeCover,
                themePicker: themePicker,
                pairGame: pairGame,
                pairSwap: pairSwap,
                progress: progress,
                results: results,
                tournamentBoard: tournamentBoard,
                competitiveHall: competitiveHall,
                flexibleExplainer: flexibleExplainer,
                hallScoreboard: hallScoreboard,
                skipsRemaining: gs && gs.maxSkipsAllowed > 0 ? gs.skipsRemaining : null,
                maxSkipsAllowed: gs && gs.maxSkipsAllowed > 0 ? gs.maxSkipsAllowed : null,
                awaitingCustomWordPack: !!(gs && gs.awaitingCustomWordPack),
                finalWordPhase: !!(gs && gs.finalWordPhase),
                gongEnabled: typeof isGongSoundEnabled === 'function' ? isGongSoundEnabled() : true,
                gongSeq: typeof getAliasGongSeq === 'function' ? getAliasGongSeq() : 0,
                prepSoundSeq: typeof getAliasPrepSoundSeq === 'function' ? getAliasPrepSoundSeq() : 0,
                prepSoundKind: typeof getAliasPrepSoundKind === 'function' ? getAliasPrepSoundKind() : '',
                idleBgFiles:
                    typeof getHallBgFileList === 'function' ? getHallBgFileList() : [],
                idleBgChoice:
                    typeof getHallBgChoice === 'function' ? getHallBgChoice() : 'random'
            }
        };
    }

    function currentBanner() {
        return typeof loadGameBannerPayload === 'function'
            ? loadGameBannerPayload()
            : { rev: 0, src: '', name: '' };
    }

    function postToDisplayWindow(msg) {
        var dw = window.__aliasStandaloneDisplayWindow;
        if (dw && !dw.closed) {
            try {
                dw.postMessage(msg, '*');
                return true;
            } catch (e2) {}
        }
        return false;
    }

    function sendBannerMedia() {
        if (window.__aliasBannerReady === false && !(currentBanner().src)) return false;
        var banner = currentBanner();
        var msg = {
            type: 'BANNER',
            v: 1,
            _ts: Date.now(),
            _session: hostSession,
            rev: banner.rev || 0,
            src: banner.src || '',
            name: banner.name || ''
        };
        var ok = false;
        if (bc) {
            try {
                bc.postMessage(msg);
                ok = true;
            } catch (e) {}
        }
        if (postToDisplayWindow(msg)) ok = true;
        if (ok) lastBannerRevSentWithSrc = banner.rev || 0;
        return ok;
    }

    function send(flash) {
        var p = buildState(flash);
        var banner = currentBanner();
        p.state.gameBannerRev = banner.rev || 0;
        p.state.gameBannerName = banner.name || '';
        var forceFull = !!window.__aliasBannerForceSync;
        var bannerReady = window.__aliasBannerReady !== false;
        var includeSrc =
            bannerReady && (forceFull || lastBannerRevSentWithSrc !== (banner.rev || 0));
        window.__aliasBannerForceSync = false;
        var cover = p.state.themeCover || '';
        var coverKey = cover ? String(cover.length) + ':' + cover.slice(0, 64) : '';
        if (forceFull || coverKey !== lastThemeCoverSent) {
            lastThemeCoverSent = coverKey;
        } else {
            delete p.state.themeCover;
            p.state.themeCoverKeep = true;
        }
        msgSeq++;
        var liveState = includeSrc
            ? Object.assign({}, p.state, { gameBannerSrc: banner.src || '' })
            : p.state;
        var lsState = Object.assign({}, liveState);
        delete lsState.gameBannerSrc;
        var liveMsg = {
            type: 'STATE',
            v: 1,
            flash: p.flash,
            state: liveState,
            _ts: Date.now(),
            _seq: msgSeq,
            _session: hostSession
        };
        var lsMsg = {
            type: 'STATE',
            v: 1,
            flash: p.flash,
            state: lsState,
            _ts: liveMsg._ts,
            _seq: msgSeq,
            _session: hostSession
        };
        var liveOk = false;
        if (bc) {
            try {
                bc.postMessage(liveMsg);
                liveOk = true;
            } catch (e) {
                try {
                    bc.postMessage(lsMsg);
                    liveOk = true;
                } catch (e3) {}
            }
        }
        try {
            localStorage.setItem(LS_KEY, JSON.stringify(lsMsg));
        } catch (e) {}
        if (postToDisplayWindow(liveMsg)) liveOk = true;
        else if (postToDisplayWindow(lsMsg)) liveOk = true;
        if (includeSrc) {
            if (liveOk) lastBannerRevSentWithSrc = banner.rev || 0;
            else lastBannerRevSentWithSrc = -1;
            sendBannerMedia();
        }
    }

    function forceFullSyncAndSend() {
        window.__aliasBannerForceSync = true;
        lastThemeCoverSent = '';
        send(null);
        sendBannerMedia();
    }

    var pendingGongSeq = 0;
    var gongFallbackTimer = null;

    function clearGongFallback() {
        if (gongFallbackTimer) {
            clearTimeout(gongFallbackTimer);
            gongFallbackTimer = null;
        }
    }

    function playGongOnHost(seq) {
        if (typeof isGongSoundEnabled === 'function' && !isGongSoundEnabled()) return;
        if (!window.AliasGong) return;
        if (!AliasGong.tryClaim(seq)) return;
        if (!AliasGong.isUnlocked()) AliasGong.unlock();
        var ok = AliasGong.isUnlocked() && AliasGong.play();
        if (!ok && typeof AliasGong.releaseClaim === 'function') AliasGong.releaseClaim(seq);
    }

    function scheduleGongFallback(seq) {
        pendingGongSeq = seq;
        clearGongFallback();
        gongFallbackTimer = setTimeout(function () {
            gongFallbackTimer = null;
            if (pendingGongSeq !== seq) return;
            playGongOnHost(seq);
            pendingGongSeq = 0;
        }, 500);
    }

    function onGongAck(d) {
        if (!d || d.type !== 'GONG_ACK') return;
        var seq = Number(d.seq) || 0;
        if (!seq || seq !== pendingGongSeq) return;
        if (d.played) {
            clearGongFallback();
            pendingGongSeq = 0;
            return;
        }
        clearGongFallback();
        pendingGongSeq = 0;
        playGongOnHost(seq);
    }

    /* Звуковые отсчёты подготовки идут коротко, поэтому запасной запуск у ведущего — быстрее гонга. */
    var PREP_FALLBACK_MS = 140;
    var pendingPrepSeq = 0;
    var pendingPrepKind = '';
    var prepFallbackTimer = null;

    function clearPrepFallback() {
        if (prepFallbackTimer) {
            clearTimeout(prepFallbackTimer);
            prepFallbackTimer = null;
        }
    }

    function playPrepOnHost(seq, kind) {
        if (typeof isGongSoundEnabled === 'function' && !isGongSoundEnabled()) return;
        if (!window.AliasGong || typeof AliasGong.playPrepCue !== 'function') return;
        if (!AliasGong.tryClaimPrep(seq)) return;
        if (!AliasGong.isUnlocked()) AliasGong.unlock();
        var ok = AliasGong.isUnlocked() && AliasGong.playPrepCue(kind);
        if (!ok && typeof AliasGong.releasePrepClaim === 'function') AliasGong.releasePrepClaim(seq);
    }

    function schedulePrepFallback(seq, kind) {
        pendingPrepSeq = seq;
        pendingPrepKind = kind;
        clearPrepFallback();
        prepFallbackTimer = setTimeout(function () {
            prepFallbackTimer = null;
            if (pendingPrepSeq !== seq) return;
            playPrepOnHost(seq, kind);
            pendingPrepSeq = 0;
            pendingPrepKind = '';
        }, PREP_FALLBACK_MS);
    }

    function onPrepSoundAck(d) {
        if (!d || d.type !== 'PREP_SOUND_ACK') return;
        var seq = Number(d.seq) || 0;
        if (!seq || seq !== pendingPrepSeq) return;
        var kind = pendingPrepKind;
        clearPrepFallback();
        pendingPrepSeq = 0;
        pendingPrepKind = '';
        if (d.played) return;
        playPrepOnHost(seq, kind);
    }

    window.__aliasStandaloneNotifyGong = function (seq) {
        var n = Number(seq) || 0;
        if (n < 1) return;
        send(null);
        scheduleGongFallback(n);
    };

    window.__aliasStandaloneNotifyPrepSound = function (seq, kind) {
        var n = Number(seq) || 0;
        if (n < 1) return;
        send(null);
        schedulePrepFallback(n, String(kind == null ? '' : kind));
    };

    window.__aliasStandaloneCancelPrepSound = function () {
        clearPrepFallback();
        pendingPrepSeq = 0;
        pendingPrepKind = '';
    };

    if (bc) {
        bc.addEventListener('message', function (ev) {
            var d = ev && ev.data;
            if (!d) return;
            if (d.type === 'GONG_ACK') {
                onGongAck(d);
                return;
            }
            if (d.type === 'PREP_SOUND_ACK') {
                onPrepSoundAck(d);
                return;
            }
            if (d.type !== 'REQUEST_FULL') return;
            forceFullSyncAndSend();
        });
    }

    window.addEventListener('message', function (ev) {
        var d = ev && ev.data;
        if (!d) return;
        if (d.type === 'GONG_ACK') {
            onGongAck(d);
            return;
        }
        if (d.type === 'PREP_SOUND_ACK') {
            onPrepSoundAck(d);
            return;
        }
        if (d.type !== 'REQUEST_FULL') return;
        forceFullSyncAndSend();
    });

    if (window.AliasGong && typeof AliasGong.bindUnlockOnGesture === 'function') {
        AliasGong.bindUnlockOnGesture(document);
    }

    /** Окно зала, открытое с этого же host (нужно для file:// — BroadcastChannel между двумя файлами не работает). */
    window.__aliasStandaloneOpenHallWindow = function () {
        try {
            var w = window.open('display.html', 'aliasStandaloneHall', 'width=1280,height=720');
            if (w) {
                window.__aliasStandaloneDisplayWindow = w;
                forceFullSyncAndSend();
                setTimeout(forceFullSyncAndSend, 150);
                setTimeout(forceFullSyncAndSend, 500);
            }
        } catch (e) {}
    };

    window.__aliasStandaloneHostPush = function (flash) {
        send(flash || null);
    };

    window.__aliasStandaloneHostPushBanner = function () {
        window.__aliasBannerForceSync = true;
        sendBannerMedia();
        send(null);
    };

    function wrapPost(name) {
        var orig = window[name];
        if (typeof orig !== 'function') return;
        window[name] = function () {
            var ret = orig.apply(this, arguments);
            send(null);
            return ret;
        };
    }

    wrapPost('pauseGame');
    wrapPost('resumeGame');

    var origCorrect = window.correctAnswer;
    if (typeof origCorrect === 'function') {
        window.correctAnswer = function () {
            var ret = origCorrect.apply(this, arguments);
            send('correct');
            return ret;
        };
    }

    var origSkip = window.skipWord;
    if (typeof origSkip === 'function') {
        window.skipWord = function () {
            var ret = origSkip.apply(this, arguments);
            send('skip');
            return ret;
        };
    }

    var origEndGame = window.endGame;
    if (typeof origEndGame === 'function') {
        window.endGame = function () {
            var ret = origEndGame.apply(this, arguments);
            send(null);
            return ret;
        };
    }

    var origStartGame = window.startGame;
    if (typeof origStartGame === 'function') {
        window.startGame = function () {
            var ret = origStartGame.apply(this, arguments);
            queueMicrotask(function () { send(null); });
            return ret;
        };
    }

    var origMain = window.showMainMenu;
    if (typeof origMain === 'function') {
        window.showMainMenu = function () {
            var ret = origMain.apply(this, arguments);
            if (typeof reloadHallBgManifestScript === 'function') {
                reloadHallBgManifestScript().then(function () {
                    send(null);
                });
            } else {
                send(null);
            }
            return ret;
        };
    }

    var origNewGame = window.newGame;
    if (typeof origNewGame === 'function') {
        window.newGame = function () {
            var ret = origNewGame.apply(this, arguments);
            queueMicrotask(function () { send(null); });
            return ret;
        };
    }

    ['startSingleGame', 'startPairGame', 'pickThemeAndStart', 'cancelThemePicker'].forEach(function (name) {
        wrapPost(name);
    });

    [
        'continueTournament',
        'startNextPlayer',
        'startTournament',
        'startTournamentMatch',
        'showTournamentSetup',
        'showCompetitiveSetup',
        'endTournament',
        'endCompetitiveGame',
        'showFlexibleTournamentFromMenu',
        'callFlexibleTeams',
        'showFlexibleTournamentSetupFromCall',
        'startFlexibleRoundFromCall',
        'startNextFlexiblePlayer',
        'endFlexibleRound',
        'cancelFlexibleRound',
        'flexibleAfterRoundToSetup',
        'confirmFlexibleTurnContinue',
        'resetFlexibleTournamentPersisted',
        'addFlexibleTeamQuick',
        'addFlexibleTeamFromForm',
        'removeFlexibleTeam',
        'startFlexibleTeamEdit',
        'cancelFlexibleTeamEdit',
        'saveFlexibleTeamEdit',
        'moveFlexibleTeam'
    ].forEach(wrapPost);

    window.addEventListener('load', function () {
        queueMicrotask(function () { send(null); });
    });

    window.addEventListener('beforeunload', function () {
        if (bc) try { bc.close(); } catch (e) {}
    });
})();
