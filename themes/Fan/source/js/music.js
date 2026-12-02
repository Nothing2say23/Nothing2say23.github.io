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

    // 点击「下一首」：无论循环模式都跳下一首
    function manualNext() {
        var n = current + 1;
        if (n >= playlist.length) n = 0;
        playIndex(n);
    }

    // 播放结束：按循环模式决定下一曲
    function onEnded() {
        if (loopMode === 2) { // 单曲循环：重播本曲
            audio.currentTime = 0;
            var p1 = audio.play();
            if (p1 && p1.catch) p1.catch(function () {});
            return;
        }
        if (loopMode === 3) { // 随机播放：随机选一首不同的
            var next = current;
            if (playlist.length > 1) {
                do {
                    next = Math.floor(Math.random() * playlist.length);
                } while (next === current);
            }
            playIndex(next);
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
    el.prevBtn.addEventListener('click', function () { playIndex(current - 1); });
    el.nextBtn.addEventListener('click', manualNext);
    if (el.loopBtn) {
        el.loopBtn.addEventListener('click', function () {
            loopMode = (loopMode + 1) % LOOP_MODES.length;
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

    // ===== 右侧栏宽度：拖动右边缘调宽（最宽到博文栏右缘，最窄可完全收起） =====
    var RS_STORE_KEY = 'blog_rs_width';
    var RS_DEFAULT = 204; // 默认宽度
    var RS_SNAP = 40;     // 拖得比这更窄就直接收起到 0（完全隐藏）
    var RS_COLUMN = 900;  // 博文栏最大宽度：右边缘拖到这里时，侧栏左边缘正好贴住博文栏右缘
    var RS_MAX = 1000;
    var sidebar = document.getElementById('right-sidebar');
    var edgeHandle = document.getElementById('sidebar-resizer');

    // 最大宽度：右边缘左移到博文栏最右端为止（再往左正文就开始被压窄了）
    function rsMax() {
        var vw = document.documentElement.clientWidth || window.innerWidth;
        return Math.max(240, Math.min(RS_MAX, vw - RS_COLUMN));
    }

    function applySidebarWidth(w, persist) {
        if (!sidebar) return RS_DEFAULT;
        w = Math.round(Math.min(rsMax(), Math.max(0, w)));
        if (w < RS_SNAP) w = 0;
        document.documentElement.style.setProperty('--rs-width', w + 'px');
        if (document.body) document.body.classList.toggle('rs-collapsed', w === 0);
        if (persist) {
            try { localStorage.setItem(RS_STORE_KEY, String(w)); } catch (e) {}
        }
        return w;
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

    window.addEventListener('pagehide', saveState);
    window.addEventListener('beforeunload', saveState);

    // 初始化
    initSidebarWidth();
    initEdgeResizer();
    saved = restoreState();
    updateLoopUI();
    updateVolumeUI();
    load(current);
    if (cfg.autoplay && !saved) {
        var p = audio.play();
        if (p && p.catch) p.catch(function () {});
    }
})();
