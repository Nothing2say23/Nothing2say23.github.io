/**
 * 自定义 HTML5 音乐播放器（右侧栏）
 * 仅播放功能：上一首 / 播放暂停 / 下一首 + 循环模式 + 进度 + 音量 + 歌单
 * 通过 localStorage 持久化状态，实现跨页面导航时尽量连续播放
 */
(function () {
    var cfg = (window.GLOBAL_CONFIG && window.GLOBAL_CONFIG.music) || {};
    if (!cfg.enable) return;
    var playlist = cfg.playlist || [];
    if (!playlist.length) return;

    var root = document.getElementById('music-player');
    if (!root) return;

    var STORE_KEY = 'blog_music_state';

    var audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = (typeof cfg.volume === 'number' && cfg.volume >= 0 && cfg.volume <= 1) ? cfg.volume : 0.6;

    // 循环模式：0 顺序播放 / 1 列表循环 / 2 单曲循环 / 3 随机播放
    var LOOP_MODES = [
        { icon: 'fa-arrow-right', title: '顺序播放' },
        { icon: 'fa-retweet', title: '列表循环' },
        { icon: 'fa-redo-alt', title: '单曲循环', single: true },
        { icon: 'fa-random', title: '随机播放' }
    ];

    var current = 0;
    var playing = false;
    var loopMode = 0;
    var restored = false;
    var lastSave = 0;
    var saved = null;

    var el = {
        disc: root.querySelector('.music-disc'),
        title: root.querySelector('.music-track-title'),
        artist: root.querySelector('.music-track-artist'),
        prevBtn: root.querySelector('.music-prev'),
        playBtn: root.querySelector('.music-play'),
        nextBtn: root.querySelector('.music-next'),
        loopBtn: root.querySelector('.music-loop'),
        progress: root.querySelector('.music-progress'),
        fill: root.querySelector('.music-progress-fill'),
        cur: root.querySelector('.music-time-cur'),
        total: root.querySelector('.music-time-total'),
        volume: root.querySelector('.music-volume-slider'),
        muteBtn: root.querySelector('.music-volume-toggle'),
        playlistToggle: root.querySelector('.music-playlist-toggle'),
        playlist: root.querySelector('.music-playlist'),
        list: root.querySelector('.music-track-list')
    };

    function fmtTime(s) {
        if (!isFinite(s)) s = 0;
        s = Math.max(0, Math.floor(s));
        var m = Math.floor(s / 60);
        var sec = s % 60;
        return m + ':' + (sec < 10 ? '0' : '') + sec;
    }

    function setPlayIcon(isPlaying) {
        var icon = el.playBtn.querySelector('i');
        if (icon) {
            icon.className = isPlaying ? 'fas fa-pause' : 'fas fa-play';
        }
        el.playBtn.title = isPlaying ? (cfg.pauseText || '暂停') : (cfg.playText || '播放');
        if (el.disc) {
            el.disc.classList.toggle('playing', isPlaying);
        }
    }

    function updateLoopUI() {
        if (!el.loopBtn) return;
        var icon = el.loopBtn.querySelector('i');
        var m = LOOP_MODES[loopMode];
        if (icon) icon.className = 'fas ' + m.icon;
        el.loopBtn.title = m.title;
        el.loopBtn.classList.toggle('single-track', m.single === true);
    }

    function updateListHighlight() {
        if (!el.list) return;
        var items = el.list.querySelectorAll('.music-track-item');
        for (var k = 0; k < items.length; k++) {
            items[k].classList.toggle('active', k === current);
        }
    }

    function load(i) {
        current = (i + playlist.length) % playlist.length;
        var t = playlist[current];
        audio.src = t.src;
        audio.load();
        if (el.title) el.title.textContent = t.title;
        if (el.artist) el.artist.textContent = t.artist;
        if (el.fill) el.fill.style.width = '0%';
        if (el.cur) el.cur.textContent = '0:00';
        if (el.total) el.total.textContent = '0:00';
        updateListHighlight();
    }

    function saveState() {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify({
                index: current,
                time: audio.currentTime || 0,
                playing: playing,
                volume: audio.volume,
                muted: audio.muted,
                loopMode: loopMode
            }));
        } catch (e) {}
    }

    function restoreState() {
        var s = null;
        try {
            s = JSON.parse(localStorage.getItem(STORE_KEY));
        } catch (e) {}
        if (s) {
            if (typeof s.index === 'number' && s.index >= 0 && s.index < playlist.length) current = s.index;
            if (typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 1) audio.volume = s.volume;
            audio.muted = s.muted === true;
            if (typeof s.loopMode === 'number' && s.loopMode >= 0 && s.loopMode < LOOP_MODES.length) loopMode = s.loopMode;
        }
        return s;
    }

    function togglePlay() {
        if (audio.paused) {
            var p = audio.play();
            if (p && p.catch) p.catch(function () {});
        } else {
            audio.pause();
        }
    }

    function playIndex(i) {
        load(i);
        var p = audio.play();
        if (p && p.catch) p.catch(function () {});
    }

    // ===== 随机播放：随机因子取自当天日期，每轮把整个曲单随机播一遍 =====
    // 规则：一轮内每首恰好播放一次；一轮结束后重新洗牌，从随机一首开始下一轮。
    var shuffle = { order: [], pos: 0, round: 0, active: false };

    function dateFactor() {
        var d = new Date();
        return (d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()) >>> 0;
    }

    // mulberry32：由种子复现的轻量随机数；种子 = 当天日期 + 轮次
    function seededRandom(seed) {
        var a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = Math.imul(t ^ (t >>> 7), 61 | t) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function makeShuffleOrder(seed, firstIndex) {
        var order = [];
        for (var i = 0; i < playlist.length; i++) order.push(i);
        var rand = seededRandom(seed);
        for (var j = order.length - 1; j > 0; j--) {
            var k = Math.floor(rand() * (j + 1));
            var tmp = order[j];
            order[j] = order[k];
            order[k] = tmp;
        }
        if (typeof firstIndex === 'number' && order.length) {
            var at = order.indexOf(firstIndex);
            if (at > 0) {
                order.splice(at, 1);
                order.unshift(firstIndex);
            }
        }
        return order;
    }

    // 开始新的一轮：firstIndex 固定为本轮第一首；avoidIndex 避免新一轮开头重复上一轮结尾
    function startShuffleRound(firstIndex, avoidIndex) {
        var seed = (dateFactor() ^ Math.imul(shuffle.round + 1, 0x9E3779B1)) >>> 0;
        var order = makeShuffleOrder(seed, firstIndex);
        if (typeof avoidIndex === 'number' && order.length > 1 && order[0] === avoidIndex) {
            var swapAt = 1 + Math.floor(seededRandom(seed ^ 0x85EBCA6B)() * (order.length - 1));
            var tmp = order[0];
            order[0] = order[swapAt];
            order[swapAt] = tmp;
        }
        shuffle.order = order;
        shuffle.pos = 0;
        shuffle.round++;
        shuffle.active = true;
        return order.length ? order[0] : current;
    }

    // 本轮顺序与当前曲单/当前曲目不匹配时，从当前曲目重新开一轮
    function ensureShuffleRound() {
        var order = shuffle.order;
        if (!shuffle.active || order.length !== playlist.length || order[shuffle.pos] !== current) {
            startShuffleRound(current, null);
        }
    }

    function restartCurrent() {
        audio.currentTime = 0;
        var p = audio.play();
        if (p && p.catch) p.catch(function () {});
    }

    // 随机播放的「下一首」：沿本轮顺序往下；一轮播完则重新洗牌再开一轮
    function shuffleNext() {
        ensureShuffleRound();
        if (shuffle.pos + 1 < shuffle.order.length) {
            shuffle.pos++;
            playIndex(shuffle.order[shuffle.pos]);
        } else {
            playIndex(startShuffleRound(null, current));
        }
    }

    // 随机播放的「上一首」：回到本轮上一首；已是本轮第一首则重播当前
    function shufflePrev() {
        ensureShuffleRound();
        if (shuffle.pos > 0) {
            shuffle.pos--;
            playIndex(shuffle.order[shuffle.pos]);
        } else {
            restartCurrent();
        }
    }

    // 点击「下一首」：随机模式按洗牌顺序，其余模式顺序前进
    function manualNext() {
        if (loopMode === 3) {
            shuffleNext();
            return;
        }
        var n = current + 1;
        if (n >= playlist.length) {
            if (loopMode === 1) { // 列表循环：回到第一首
                n = 0;
            } else { // 顺序 / 单曲：最后一首不再往后
                return;
            }
        }
        playIndex(n);
    }

    // 点击「上一首」
    function manualPrev() {
        if (loopMode === 3) {
            shufflePrev();
            return;
        }
        var p = current - 1;
        if (p < 0) {
            if (loopMode === 1) {
                p = playlist.length - 1;
            } else {
                restartCurrent();
                return;
            }
        }
        playIndex(p);
    }

    // 播放结束：按循环模式决定下一曲
    function onEnded() {
        if (loopMode === 2) { // 单曲循环：重播本曲
            restartCurrent();
            return;
        }
        if (loopMode === 3) { // 随机播放：本轮顺序里的下一首
            shuffleNext();
            return;
        }
        var n = current + 1;
        if (n < playlist.length) {
            playIndex(n);
        } else if (loopMode === 1) { // 列表循环：回到第一首
            playIndex(0);
        } else { // 顺序播放：播完停止
            playing = false;
            setPlayIcon(false);
            saveState();
        }
    }

    el.playBtn.addEventListener('click', togglePlay);
    el.prevBtn.addEventListener('click', manualPrev);
    el.nextBtn.addEventListener('click', manualNext);
    if (el.loopBtn) {
        el.loopBtn.addEventListener('click', function () {
            loopMode = (loopMode + 1) % LOOP_MODES.length;
            if (loopMode === 3) {
                // 切到随机播放：以当前曲目为本轮第一首，其余曲目重新洗牌
                shuffle.active = false;
                ensureShuffleRound();
            } else {
                shuffle.active = false;
            }
            updateLoopUI();
            saveState();
        });
    }
    if (el.playlistToggle && el.playlist) {
        el.playlistToggle.addEventListener('click', function () {
            var isOpen = el.playlist.classList.toggle('open');
            el.playlistToggle.setAttribute('aria-expanded', String(isOpen));
            if (isOpen) el.playlist.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        });
    }
    if (el.list) {
        el.list.addEventListener('click', function (e) {
            var item = e.target.closest('.music-track-item');
            if (!item) return;
            var idx = parseInt(item.getAttribute('data-index'), 10);
            if (!isNaN(idx) && idx >= 0 && idx < playlist.length) {
                playIndex(idx);
                if (loopMode === 3) {
                    // 点选曲目：从它开始继续本轮；不在本轮里则重开一轮
                    if (!shuffle.active || shuffle.order.indexOf(idx) < 0) {
                        startShuffleRound(idx, null);
                    } else {
                        shuffle.pos = shuffle.order.indexOf(idx);
                    }
                }
            }
        });
    }

    audio.addEventListener('play', function () { playing = true; setPlayIcon(true); saveState(); });
    audio.addEventListener('pause', function () { playing = false; setPlayIcon(false); saveState(); });

    audio.addEventListener('timeupdate', function () {
        if (audio.duration && el.fill) {
            var pct = (audio.currentTime / audio.duration) * 100;
            el.fill.style.width = pct + '%';
        }
        if (el.cur) el.cur.textContent = fmtTime(audio.currentTime);
        var now = Date.now();
        if (now - lastSave > 1000) {
            lastSave = now;
            saveState();
        }
    });

    audio.addEventListener('loadedmetadata', function () {
        if (el.total) el.total.textContent = fmtTime(audio.duration);
        // 首次加载完成后恢复进度并在需要时续播
        if (!restored) {
            restored = true;
            if (saved && typeof saved.time === 'number' && saved.time > 0) {
                audio.currentTime = saved.time;
            }
            if (saved && saved.playing) {
                var p = audio.play();
                if (p && p.catch) p.catch(function () {});
            }
        }
    });

    audio.addEventListener('ended', onEnded);

    el.progress.addEventListener('click', function (e) {
        if (!audio.duration) return;
        var rect = el.progress.getBoundingClientRect();
        if (rect.width <= 0) return;
        var ratio = (e.clientX - rect.left) / rect.width;
        ratio = Math.min(1, Math.max(0, ratio));
        audio.currentTime = ratio * audio.duration;
    });

    function updateVolumeUI() {
        if (el.volume) el.volume.value = audio.volume;
        if (el.muteBtn) {
            el.muteBtn.setAttribute('aria-pressed', String(audio.muted));
            el.muteBtn.querySelector('i').className = audio.muted ? 'fas fa-volume-off' : 'fas fa-volume-up';
        }
    }

    if (el.volume) {
        el.volume.addEventListener('input', function () {
            audio.volume = parseFloat(el.volume.value);
            audio.muted = false;
            updateVolumeUI();
            saveState();
        });
    }
    if (el.muteBtn) {
        el.muteBtn.addEventListener('click', function () {
            audio.muted = !audio.muted;
            updateVolumeUI();
            saveState();
        });
    }

    // ===== 右侧栏宽度：拖动右边缘调宽（最宽到博文栏右缘，一直拖到 0 即完全收起） =====
    var RS_STORE_KEY = 'blog_rs_width';
    var RS_DEFAULT = 204; // 默认宽度
    var RS_COLUMN = 900;  // 博文栏最大宽度：右边缘拖到这里时，侧栏左边缘正好贴住博文栏右缘
    var RS_MAX = 1000;
    // 侧栏收窄时的内容淡出区间：宽度从 RS_FADE_START 降到 RS_FADE_END 时内容渐隐，最后只剩霓虹边条
    var RS_FADE_START = 140;
    var RS_FADE_END = 20;
    var sidebar = document.getElementById('right-sidebar');
    var edgeHandle = document.getElementById('sidebar-resizer');

    // 最大宽度：右边缘左移到博文栏最右端为止（再往左正文就开始被压窄了）
    function rsMax() {
        var vw = document.documentElement.clientWidth || window.innerWidth;
        return Math.max(240, Math.min(RS_MAX, vw - RS_COLUMN));
    }

    function rsFade(w) {
        if (w >= RS_FADE_START) return 1;
        if (w <= RS_FADE_END) return 0;
        return (w - RS_FADE_END) / (RS_FADE_START - RS_FADE_END);
    }

    function applySidebarWidth(w, persist) {
        if (!sidebar) return RS_DEFAULT;
        w = Math.round(Math.min(rsMax(), Math.max(0, w)));
        if (w < 1) w = 0;
        document.documentElement.style.setProperty('--rs-width', w + 'px');
        document.documentElement.style.setProperty('--rs-fade', rsFade(w).toFixed(3));
        if (document.body) document.body.classList.toggle('rs-collapsed', w === 0);
        if (persist) {
            try { localStorage.setItem(RS_STORE_KEY, String(w)); } catch (e) {}
        }
        syncHeaderFit();
        return w;
    }

    // ===== 播放器标题自适应：侧栏太窄时「音乐」两个字隐藏，歌单按钮文字被边框逐字盖住 =====
    var headerEl = root.querySelector('.music-player-header');
    var titleEl = root.querySelector('.music-player-title');
    var toggleEl = root.querySelector('.music-playlist-toggle');
    var musicIconEl = headerEl ? headerEl.querySelector('.fa-music') : null;
    var titleNeed = 0;  // 「音乐」两字的自然宽度
    var toggleNeed = 0; // 歌单按钮的完整宽度（含边框）

    function measureHeaderParts() {
        if (!headerEl || !titleEl || !toggleEl) return;
        headerEl.classList.remove('title-collapsed');
        var range = document.createRange();
        range.selectNodeContents(titleEl);
        var rect = range.getBoundingClientRect();
        titleNeed = rect.width || titleEl.scrollWidth || 0;
        var prevFlex = toggleEl.style.flex;
        toggleEl.style.flex = '0 0 auto';
        toggleNeed = toggleEl.getBoundingClientRect().width;
        toggleEl.style.flex = prevFlex;
    }

    function syncHeaderFit() {
        if (!headerEl || !titleEl || !toggleEl || !musicIconEl) return;
        if (!titleNeed || !toggleNeed) measureHeaderParts();
        if (!titleNeed || !toggleNeed) return;
        var iconStyle = window.getComputedStyle(musicIconEl);
        var iconW = musicIconEl.getBoundingClientRect().width + (parseFloat(iconStyle.marginRight) || 0);
        var avail = headerEl.clientWidth - iconW - toggleNeed;
        // 放不下「音乐」就整段隐藏；加宽到放得下再显示
        headerEl.classList.toggle('title-collapsed', avail < titleNeed - 0.5);
    }

    function initHeaderFit() {
        if (!headerEl || !titleEl || !toggleEl) return;
        measureHeaderParts();
        syncHeaderFit();
        // 像素字体异步加载完成后重新量一次，避免用回退字体算出的宽度
        if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
            document.fonts.ready.then(function () {
                measureHeaderParts();
                syncHeaderFit();
            });
        }
        window.addEventListener('resize', syncHeaderFit);
    }

    function currentSidebarWidth() {
        var v = parseFloat(document.documentElement.style.getPropertyValue('--rs-width'));
        if (!isFinite(v) || v < 0) {
            v = parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--rs-width'));
        }
        if (!isFinite(v) || v < 0) v = RS_DEFAULT;
        return v;
    }

    // 窄屏（<1200px）侧栏是抽屉：只有抽屉打开时才显示拖拽热区
    function syncEdgeHandle() {
        if (!edgeHandle || !sidebar) return;
        var wide = window.innerWidth >= 1200;
        var open = sidebar.classList.contains('open');
        // 窄屏抽屉打开时侧栏若被拖到 0 宽，先恢复默认宽度，否则抽屉是空的
        if (!wide && open && currentSidebarWidth() === 0) {
            applySidebarWidth(RS_DEFAULT, false);
        }
        edgeHandle.hidden = !(wide || open);
    }

    function initSidebarWidth() {
        if (!sidebar) return;
        var stored = NaN;
        try { stored = parseFloat(localStorage.getItem(RS_STORE_KEY)); } catch (e) {}
        applySidebarWidth(isFinite(stored) && stored >= 0 ? stored : RS_DEFAULT, false);
        syncEdgeHandle();
        window.addEventListener('resize', function () {
            applySidebarWidth(currentSidebarWidth(), false);
            syncEdgeHandle();
        });
        if (window.MutationObserver) {
            new MutationObserver(syncEdgeHandle).observe(sidebar, { attributes: true, attributeFilter: ['class'] });
        }
    }

    function initEdgeResizer() {
        if (!edgeHandle || !sidebar) return;
        var dragging = false;
        var startX = 0;
        var startW = 0;
        var width = 0;

        edgeHandle.addEventListener('mouseenter', function () {
            sidebar.classList.add('edge-hover');
        });
        edgeHandle.addEventListener('mouseleave', function () {
            if (!dragging) sidebar.classList.remove('edge-hover');
        });

        edgeHandle.addEventListener('pointerdown', function (e) {
            if (typeof e.button === 'number' && e.button !== 0) return;
            dragging = true;
            startX = e.clientX;
            startW = currentSidebarWidth();
            width = startW;
            sidebar.classList.add('resizing', 'edge-hover');
            edgeHandle.classList.add('resizing');
            if (edgeHandle.setPointerCapture) {
                try { edgeHandle.setPointerCapture(e.pointerId); } catch (err) {}
            }
            e.preventDefault();
        });

        edgeHandle.addEventListener('pointermove', function (e) {
            if (!dragging) return;
            // 鼠标往左 → startX - clientX 为正 → 侧栏变宽
            width = applySidebarWidth(startW + (startX - e.clientX), false);
            e.preventDefault();
        });

        function stopDrag(e) {
            if (!dragging) return;
            dragging = false;
            sidebar.classList.remove('resizing');
            edgeHandle.classList.remove('resizing');
            if (!edgeHandle.matches(':hover')) sidebar.classList.remove('edge-hover');
            applySidebarWidth(width, true);
            if (edgeHandle.releasePointerCapture && e && typeof e.pointerId === 'number') {
                try { edgeHandle.releasePointerCapture(e.pointerId); } catch (err) {}
            }
        }

        edgeHandle.addEventListener('pointerup', stopDrag);
        edgeHandle.addEventListener('pointercancel', stopDrag);

        // 双击热区：恢复默认宽度
        edgeHandle.addEventListener('dblclick', function (e) {
            e.preventDefault();
            applySidebarWidth(RS_DEFAULT, true);
        });
    }

    // ===== 音乐电台：曲目 API =====

    // 与构建脚本一致的“文件名 → 标题 / 歌手”推断
    function parseAudioName(name) {
        var base = String(name || '').replace(/\.[^.]+$/, '').trim();
        var m = /^(.+?)\s*[「『](.+?)[」』]\s*$/.exec(base);
        if (m) return { artist: m[1].trim(), title: m[2].trim() };
        m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(base);
        if (m) return { artist: m[1].trim(), title: m[2].trim() };
        var pretty = base.replace(/[_.]+/g, ' ').replace(/\s*[-–—]\s*/g, ' ').split(/\s+/).filter(Boolean)
            .map(function (w) { return /^[a-z]/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w; })
            .join(' ');
        return { title: pretty || base, artist: '' };
    }

    function renderTrackItem(track, idx) {
        if (!el.list) return;
        var node = document.createElement('div');
        node.className = 'music-track-item';
        node.setAttribute('data-index', String(idx));

        var indexEl = document.createElement('span');
        indexEl.className = 'music-track-index';
        indexEl.textContent = String(idx + 1).padStart(2, '0');

        var info = document.createElement('div');
        info.className = 'music-track-info';

        var titleEl = document.createElement('div');
        titleEl.className = 'music-track-title';
        titleEl.textContent = track.title || '';

        var artistEl = document.createElement('div');
        artistEl.className = 'music-track-artist';
        artistEl.textContent = track.artist || '';

        info.appendChild(titleEl);
        info.appendChild(artistEl);
        node.appendChild(indexEl);
        node.appendChild(info);
        el.list.appendChild(node);
    }

    function addTrack(track) {
        playlist.push(track);
        renderTrackItem(track, playlist.length - 1);
        // 曲单变化后本轮随机顺序作废，按当前曲目重开一轮（把新曲目纳入本轮）
        if (shuffle.active && loopMode === 3) startShuffleRound(current, null);
        return playlist.length - 1;
    }

    function snapshotTracks() {
        return playlist.map(function (t) {
            return { title: t.title, artist: t.artist, src: t.src };
        });
    }

    var changeCbs = [];

    function fireChange() {
        changeCbs.forEach(function (cb) { try { cb(); } catch (err) {} });
    }

    // 本页临时试听：把选中的文件加进当前播放器（只存在于本次会话；正式保存由上传接口提交到仓库）
    function addUpload(file) {
        var parsed = parseAudioName(file && file.name);
        return addTrack({
            title: parsed.title,
            artist: parsed.artist,
            src: URL.createObjectURL(file)
        });
    }

    window.BlogMusic = {
        addUpload: function (file) {
            var track = addUpload(file);
            fireChange();
            return track;
        },
        stop: function () { try { audio.pause(); } catch (err) {} },
        pause: function () { try { audio.pause(); } catch (err) {} },
        getAll: snapshotTracks,
        isPlaying: function () { return !!playing; },
        onReady: function (cb) { if (typeof cb === 'function') { try { cb(); } catch (err) {} } },
        onChange: function (cb) { if (typeof cb === 'function') changeCbs.push(cb); }
    };

    window.addEventListener('pagehide', saveState);
    window.addEventListener('beforeunload', saveState);

    // 初始化
    initHeaderFit();
    initSidebarWidth();
    initEdgeResizer();
    saved = restoreState();
    updateLoopUI();
    updateVolumeUI();
    load(current);
    if (loopMode === 3) ensureShuffleRound();
    if (cfg.autoplay && !saved) {
        var p = audio.play();
        if (p && p.catch) p.catch(function () {});
    }
})();
