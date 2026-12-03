/**
 * 音乐电台页面
 *  - 上传音乐：把本机音频提交到仓库 source 分支的 source/music/（本页可先试听）
 *  - 调制音乐：8 频段均衡器试听，不影响播放器原曲，也不保存
 * 依赖 /js/music.js 暴露的 window.BlogMusic
 */
(function () {
    'use strict';

    var BlogMusic = window.BlogMusic || null;

    var BANDS = [
        { freq: 60, label: '60', color: '#ff4757' },
        { freq: 120, label: '120', color: '#ff7b00' },
        { freq: 250, label: '250', color: '#ffd60a' },
        { freq: 500, label: '500', color: '#00ff9f' },
        { freq: 1000, label: '1k', color: '#00f0ff' },
        { freq: 2000, label: '2k', color: '#4cc9f0' },
        { freq: 4000, label: '4k', color: '#8b5cf6' },
        { freq: 8000, label: '8k', color: '#ff2e97' }
    ];

    var MID_POS = 0.5;   // 滑动条中间
    var MID_DB = -20;    // 中间位置 = -20 dBFS
    var TOP_DB = 0;      // 顶部 = 0 dBFS
    var FLOOR_DB = -120; // 底部（-∞）实际施加的增益值

    // ---------------------------------------------------------------- 数值映射

    function posToDb(p) {
        if (p >= MID_POS) { // 中间 → 顶部：-20 dBFS → 0 dBFS 线性
            return MID_DB + (p - MID_POS) * ((TOP_DB - MID_DB) / (1 - MID_POS));
        }
        if (p <= 0.0005) return -Infinity; // 触底 = -∞
        // 中间 → 底部：-20 dBFS 按对数趋近 -∞
        return MID_DB - 20 * Math.log2(MID_POS / p);
    }

    function dbText(db) {
        if (!isFinite(db)) return '−∞';
        return (db > 0 ? '+' : '') + db.toFixed(1);
    }

    // ---------------------------------------------------------------- 状态

    var sliders = [];
    var eqAudio = null;
    var audioCtx = null;
    var filters = [];
    var currentTrack = null;
    var autoLoaded = false;

    function $(id) { return document.getElementById(id); }

    function setStatus(text) {
        var el = $('radio-eq-status');
        if (el) el.textContent = text;
    }

    function trackLabel(t) {
        if (!t) return '';
        return (t.artist ? t.artist + ' — ' : '') + t.title;
    }

    // ---------------------------------------------------------------- 滑杆

    function applyGain(s) {
        if (!filters.length) return;
        var f = filters[Number(s.col.getAttribute('data-band'))];
        if (!f) return;
        var g = s.db;
        f.gain.value = isFinite(g) ? Math.max(g, FLOOR_DB) : FLOOR_DB;
    }

    function applyAllGains() {
        sliders.forEach(applyGain);
    }

    function setPos(s, p) {
        p = Math.max(0, Math.min(1, p));
        s.p = p;
        var db = posToDb(p);
        s.db = db;

        var pct = (p * 100).toFixed(2) + '%';
        s.knob.style.bottom = pct;
        s.fill.style.height = pct;
        s.val.textContent = dbText(db);
        s.col.setAttribute('aria-valuenow', String(Math.round(p * 100)));
        s.col.setAttribute('aria-valuetext', dbText(db) + ' dBFS');
        s.col.classList.toggle('is-mid', Math.abs(p - MID_POS) < 0.004);
        applyGain(s);
    }

    function buildSliders() {
        var host = $('radio-eq-sliders');
        if (!host) return;

        BANDS.forEach(function (band, i) {
            var col = document.createElement('div');
            col.className = 'radio-slider';
            col.setAttribute('data-band', String(i));
            col.setAttribute('tabindex', '0');
            col.setAttribute('role', 'slider');
            col.setAttribute('aria-label', band.label + ' Hz');
            col.setAttribute('aria-valuemin', '0');
            col.setAttribute('aria-valuemax', '100');
            col.style.setProperty('--c', band.color);

            var val = document.createElement('div');
            val.className = 'radio-slider-value';

            var track = document.createElement('div');
            track.className = 'radio-slider-track';
            var fill = document.createElement('div');
            fill.className = 'radio-slider-fill';
            var knob = document.createElement('div');
            knob.className = 'radio-slider-knob';
            track.appendChild(fill);
            track.appendChild(knob);

            var freq = document.createElement('div');
            freq.className = 'radio-slider-freq';
            freq.textContent = band.label;

            col.appendChild(val);
            col.appendChild(track);
            col.appendChild(freq);
            host.appendChild(col);

            var s = { col: col, track: track, fill: fill, knob: knob, val: val, db: MID_DB, p: MID_POS };
            sliders.push(s);
            bindSlider(s);
            setPos(s, MID_POS);
        });
    }

    function bindSlider(s) {
        var dragging = false;

        function updateFromEvent(e) {
            var rect = s.track.getBoundingClientRect();
            if (rect.height <= 0) return;
            setPos(s, 1 - (e.clientY - rect.top) / rect.height);
        }

        s.col.addEventListener('pointerdown', function (e) {
            if (typeof e.button === 'number' && e.button !== 0) return;
            dragging = true;
            s.col.classList.add('dragging');
            if (s.col.setPointerCapture) {
                try { s.col.setPointerCapture(e.pointerId); } catch (err) {}
            }
            updateFromEvent(e);
            e.preventDefault();
        });

        s.col.addEventListener('pointermove', function (e) {
            if (!dragging) return;
            updateFromEvent(e);
            e.preventDefault();
        });

        function stopDrag(e) {
            if (!dragging) return;
            dragging = false;
            s.col.classList.remove('dragging');
            if (s.col.releasePointerCapture && e && typeof e.pointerId === 'number') {
                try { s.col.releasePointerCapture(e.pointerId); } catch (err) {}
            }
        }
        s.col.addEventListener('pointerup', stopDrag);
        s.col.addEventListener('pointercancel', stopDrag);

        s.col.addEventListener('keydown', function (e) {
            var step = e.shiftKey ? 0.05 : 0.02;
            if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { setPos(s, s.p + step); e.preventDefault(); }
            else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { setPos(s, s.p - step); e.preventDefault(); }
            else if (e.key === 'Home') { setPos(s, MID_POS); e.preventDefault(); }
        });

        s.col.addEventListener('dblclick', function () { setPos(s, MID_POS); });
    }

    function resetAll() {
        sliders.forEach(function (s) { setPos(s, MID_POS); });
    }

    // ---------------------------------------------------------------- 音频图

    function ensureEqAudio() {
        if (eqAudio) return true;
        try {
            eqAudio = new Audio();
            eqAudio.preload = 'metadata';
            eqAudio.addEventListener('play', function () { setPlaying(true); });
            eqAudio.addEventListener('pause', function () { setPlaying(false); });
            eqAudio.addEventListener('ended', function () { setPlaying(false); });
            eqAudio.addEventListener('error', function () {
                setStatus('音频加载失败，可能是浏览器不支持该格式（如 iOS 上的 flac/ogg）');
            });
            return true;
        } catch (err) {
            setStatus('音频初始化失败：' + err.message);
            return false;
        }
    }

    function ensureGraph() {
        if (!ensureEqAudio()) return false;
        if (audioCtx) return true;
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) {
            setStatus('当前浏览器不支持 Web Audio，无法调制');
            return false;
        }
        try {
            audioCtx = new Ctx();
            var node = audioCtx.createMediaElementSource(eqAudio);
            filters = BANDS.map(function (band) {
                var f = audioCtx.createBiquadFilter();
                f.type = 'peaking';
                f.frequency.value = band.freq;
                f.Q.value = 1.0;
                f.gain.value = MID_DB;
                return f;
            });
            filters.forEach(function (f) { node.connect(f); node = f; });
            node.connect(audioCtx.destination);
            applyAllGains();
            return true;
        } catch (err) {
            audioCtx = null;
            filters = [];
            setStatus('音频初始化失败：' + err.message);
            return false;
        }
    }

    function setPlaying(on) {
        var btn = $('radio-eq-play');
        if (!btn) return;
        btn.innerHTML = on
            ? '<i class="fas fa-pause"></i> 暂停'
            : '<i class="fas fa-play"></i> 播放';
    }

    function loadSelected() {
        var sel = $('radio-eq-track');
        if (!sel) return;
        var all = BlogMusic ? BlogMusic.getAll() : [];
        var track = all[Number(sel.value)];
        if (!track) { setStatus('播放器里还没有可用的曲目'); return; }
        if (!ensureEqAudio()) return;

        if (BlogMusic && BlogMusic.pause) BlogMusic.pause(); // 停止博客自身音乐
        resetAll();
        currentTrack = track;
        eqAudio.pause();
        eqAudio.src = track.src;
        eqAudio.load();
        setPlaying(false);
        setStatus('已载入：' + trackLabel(track));
    }

    function togglePlay() {
        if (!currentTrack) { setStatus('请先选择一首曲目'); return; }
        if (!ensureGraph()) return;
        if (audioCtx.state === 'suspended' && audioCtx.resume) audioCtx.resume();
        applyAllGains();
        if (BlogMusic && BlogMusic.pause) BlogMusic.pause();
        if (eqAudio.paused) {
            var p = eqAudio.play();
            if (p && p.catch) {
                p.catch(function () { setStatus('浏览器拦截了自动播放，请再点一次播放'); });
            }
        } else {
            eqAudio.pause();
        }
    }

    function refreshTrackSelect() {
        var sel = $('radio-eq-track');
        if (!sel) return;
        var all = BlogMusic ? BlogMusic.getAll() : [];
        var prev = sel.value;
        sel.innerHTML = '';
        if (!all.length) {
            var empty = document.createElement('option');
            empty.value = '';
            empty.textContent = '播放器暂无曲目';
            sel.appendChild(empty);
            return;
        }
        all.forEach(function (t, i) {
            var opt = document.createElement('option');
            opt.value = String(i);
            opt.textContent = trackLabel(t);
            sel.appendChild(opt);
        });
        if (prev !== '' && all[Number(prev)]) sel.value = prev;
        if (!autoLoaded) {
            autoLoaded = true;
            loadSelected();
        }
    }

    // ---------------------------------------------------------------- 上传

    var AUDIO_RE = /\.(mp3|m4a|aac|ogg|oga|opus|flac|wav|weba|mp4)$/i;

    // 上传目标：仓库 source 分支的 source/music/（提交后由 GitHub Actions 自动构建部署）
    var GH_REPO = 'Nothing2say23/Nothing2say23.github.io';
    var GH_BRANCH = 'source';
    var GH_TOKEN_KEY = 'blog_github_token';

    function ghToken() {
        try { return localStorage.getItem(GH_TOKEN_KEY) || ''; } catch (e) { return ''; }
    }

    function setUploadStatus(text) {
        var el = $('radio-upload-status');
        if (el) el.textContent = text;
    }

    function ghFileName(name) {
        var n = String(name || 'track.mp3').replace(/[\\/:*?"<>|]/g, '_').replace(/^\.+/, '').trim();
        if (n.length > 120) {
            var dot = n.lastIndexOf('.');
            n = dot > 0 ? n.slice(0, 110) + n.slice(dot) : n.slice(0, 120);
        }
        return n || 'track.mp3';
    }

    function readBase64(file) {
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () {
                var s = String(reader.result || '');
                var comma = s.indexOf(',');
                resolve(comma >= 0 ? s.slice(comma + 1) : '');
            };
            reader.onerror = function () { reject(reader.error || new Error('读取文件失败')); };
            reader.readAsDataURL(file);
        });
    }

    function ghErrorMessage(status, body) {
        var msg = '';
        try { msg = (JSON.parse(body) || {}).message || ''; } catch (e) {}
        if (status === 401) return 'GitHub Token 无效或已过期';
        if (status === 403) return 'Token 权限不足（需要 Contents 读写）' + (msg ? '：' + msg : '');
        if (status === 404) return '仓库或分支不存在（404）' + (msg ? '：' + msg : '');
        return '提交失败 HTTP ' + status + (msg ? '：' + msg : '');
    }

    function commitToGitHub(file, title, artist) {
        var token = ghToken();
        if (!token) return Promise.reject(new Error('未配置 GitHub Token'));
        var base = ghFileName(file.name);
        var message = '上传了《' + (title || base.replace(/\.[^.]+$/, '')) + '》' + (artist ? '（' + artist + '）' : '');
        return readBase64(file).then(function (content) {
            var attempt = 0;
            function put(name) {
                var url = 'https://api.github.com/repos/' + GH_REPO + '/contents/source/music/' + encodeURIComponent(name);
                return fetch(url, {
                    method: 'PUT',
                    headers: {
                        'Authorization': 'Bearer ' + token,
                        'Accept': 'application/vnd.github+json',
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ message: message, content: content, branch: GH_BRANCH })
                }).then(function (res) {
                    if (res.ok) return res.json();
                    return res.text().then(function (body) {
                        // 同名文件已存在：自动加序号，避免覆盖
                        if (res.status === 422 && /already exists/i.test(body) && attempt < 20) {
                            attempt += 1;
                            var dot = base.lastIndexOf('.');
                            var stem = dot > 0 ? base.slice(0, dot) : base;
                            var ext = dot > 0 ? base.slice(dot) : '';
                            return put(stem + '-' + attempt + ext);
                        }
                        throw new Error(ghErrorMessage(res.status, body));
                    });
                });
            }
            return put(base);
        });
    }

    function renderUploadRow(t) {
        var host = $('radio-upload-list');
        if (!host) return null;
        var row = document.createElement('div');
        row.className = 'radio-upload-item';

        var icon = document.createElement('i');
        icon.className = 'fas fa-music';
        icon.setAttribute('aria-hidden', 'true');

        var title = document.createElement('span');
        title.className = 'radio-upload-title';
        title.textContent = t.title;

        row.appendChild(icon);
        row.appendChild(title);

        if (t.artist) {
            var artist = document.createElement('span');
            artist.className = 'radio-upload-artist';
            artist.textContent = t.artist;
            row.appendChild(artist);
        }

        var state = document.createElement('span');
        state.className = 'radio-upload-state';
        state.textContent = '上传中…';
        row.appendChild(state);

        host.appendChild(row);
        host.scrollTop = host.scrollHeight;
        return state;
    }

    function handleFiles(list) {
        var files = Array.prototype.slice.call(list || []);
        var audio = files.filter(function (f) {
            return f && (AUDIO_RE.test(f.name) || /^audio\//.test(f.type || ''));
        });
        if (!audio.length) {
            setUploadStatus('没有识别到音频文件');
            return;
        }
        if (!BlogMusic || !BlogMusic.addUpload) {
            setUploadStatus('播放器尚未就绪，请刷新页面后重试');
            return;
        }
        if (!ghToken()) {
            setUploadStatus('请先在下方保存 GitHub Token，才能上传到仓库');
            var box = $('radio-gh-token');
            if (box) box.focus();
            return;
        }

        var left = audio.length;

        audio.forEach(function (f) {
            var track;
            try {
                track = BlogMusic.addUpload(f); // 本页先能试听
            } catch (err) {
                left -= 1;
                setUploadStatus('加入播放器失败：' + err.message);
                return;
            }
            var state = renderUploadRow(track);
            setUploadStatus('正在上传《' + track.title + '》…');

            commitToGitHub(f, track.title, track.artist).then(function (info) {
                var path = info && info.content && info.content.path;
                if (state) state.textContent = '已提交';
                if (path) console.log('[音乐电台] 已提交到仓库：' + path);
                setUploadStatus('已上传' + (left > 1 ? '，剩余 ' + (left - 1) + ' 首' : '') + '，Actions 自动部署中（约 1 分钟）');
            }).catch(function (err) {
                if (state) { state.textContent = '失败'; state.classList.add('is-error'); }
                setUploadStatus('《' + track.title + '》上传失败：' + err.message);
            }).then(function () {
                left -= 1;
            });
        });
    }

    function initUpload() {
        var input = $('radio-file');
        var drop = document.querySelector('.radio-drop');
        var again = $('radio-upload-again');
        if (!input) return;

        input.addEventListener('change', function () {
            handleFiles(input.files);
            input.value = '';
        });

        if (again) {
            again.addEventListener('click', function () { input.click(); });
        }

        if (drop) {
            ['dragenter', 'dragover'].forEach(function (ev) {
                drop.addEventListener(ev, function (e) {
                    e.preventDefault();
                    drop.classList.add('is-drag');
                });
            });
            ['dragleave', 'dragend'].forEach(function (ev) {
                drop.addEventListener(ev, function () {
                    drop.classList.remove('is-drag');
                });
            });
            drop.addEventListener('drop', function (e) {
                e.preventDefault();
                drop.classList.remove('is-drag');
                if (e.dataTransfer) handleFiles(e.dataTransfer.files);
            });
        }
    }

    function initGithub() {
        var input = $('radio-gh-token');
        var save = $('radio-gh-save');
        if (!input || !save) return;
        if (ghToken()) input.placeholder = '已保存 GitHub Token（可替换）';
        save.addEventListener('click', function () {
            var v = input.value.trim();
            try {
                if (v) localStorage.setItem(GH_TOKEN_KEY, v);
                else localStorage.removeItem(GH_TOKEN_KEY);
            } catch (e) {
                setUploadStatus('浏览器禁用了本地存储，无法保存 Token');
                return;
            }
            input.value = '';
            input.placeholder = v ? '已保存 GitHub Token（可替换）' : '粘贴 GitHub Token（仅保存在本机浏览器）';
            setUploadStatus(v ? '已保存 GitHub Token' : '已清除 GitHub Token');
        });
        input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); save.click(); }
        });
    }

    // ---------------------------------------------------------------- 初始化

    function initEqControls() {
        var sel = $('radio-eq-track');
        var playBtn = $('radio-eq-play');
        var resetBtn = $('radio-eq-reset');

        if (sel) sel.addEventListener('change', loadSelected);
        if (playBtn) playBtn.addEventListener('click', togglePlay);
        if (resetBtn) {
            resetBtn.addEventListener('click', function () {
                resetAll();
                setStatus('已复位为 -20 dBFS');
            });
        }
    }

    function init() {
        buildSliders();
        initUpload();
        initGithub();
        initEqControls();

        if (BlogMusic) {
            BlogMusic.onReady(refreshTrackSelect);
            BlogMusic.onChange(refreshTrackSelect);
            refreshTrackSelect();
        } else {
            setStatus('播放器模块未加载，请刷新页面');
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
