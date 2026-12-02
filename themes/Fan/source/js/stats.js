/**
 * 页脚统计：本地计时，异步读取全站计数。
 */
(function () {
    var cfg = (window.GLOBAL_CONFIG && window.GLOBAL_CONFIG.stats) || {};
    var sinceDate = (window.GLOBAL_CONFIG && window.GLOBAL_CONFIG.sinceDate) || '';
    if (!cfg.enable) return;

    // 网站已运行时间（实时计时）
    function pad(n) { return n < 10 ? '0' + n : '' + n; }

    function tickUptime() {
        var el = document.getElementById('site-uptime');
        if (!el || !sinceDate) return;
        var start = new Date(sinceDate + 'T00:00:00+08:00');
        var now = new Date();
        var diff = now.getTime() - start.getTime();
        if (isNaN(diff) || diff < 0) {
            el.textContent = '—';
            return;
        }
        var days = Math.floor(diff / 86400000);
        var hours = Math.floor((diff % 86400000) / 3600000);
        var mins = Math.floor((diff % 3600000) / 60000);
        var secs = Math.floor((diff % 60000) / 1000);
        el.textContent = days + '天 ' + pad(hours) + ':' + pad(mins) + ':' + pad(secs);
    }

    if (sinceDate) {
        tickUptime();
        setInterval(tickUptime, 1000);
    }

    var maxDisplayCount = 100000;
    var counters = {
        totalVisitors: document.getElementById('site-total-visitors'),
        totalViews: document.getElementById('site-total-views'),
        weekViews: document.getElementById('site-week-visits')
    };
    var shownSnapshot;

    function currentDay() {
        return Math.floor((Date.now() + 8 * 3600000) / 86400000);
    }

    function isSnapshot(stats, day) {
        return stats && stats.day === day && Object.keys(counters).every(function (name) {
            return Number.isSafeInteger(stats[name]) && stats[name] >= 0;
        });
    }

    function readSnapshot(day) {
        if (isSnapshot(shownSnapshot, day)) return shownSnapshot;
        try {
            var cached = JSON.parse(sessionStorage.getItem(cacheKey));
            if (isSnapshot(cached, day)) return cached;
        } catch (e) {
            // Some browsers disable session storage.
        }
    }

    function showSnapshot(stats) {
        shownSnapshot = stats;
        Object.keys(counters).forEach(function (name) {
            if (counters[name]) {
                counters[name].textContent = stats ? Math.min(stats[name], maxDisplayCount).toLocaleString() : '—';
            }
        });
    }

    if (['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname)) {
        var previewMode = new URLSearchParams(window.location.search).get('stats-preview');
        try {
            if (previewMode === null) previewMode = sessionStorage.getItem('blog_stats_preview');
            else sessionStorage.setItem('blog_stats_preview', previewMode);
        } catch (e) {
            // The explicit URL parameter still works without session storage.
        }
        if (previewMode === '1' || previewMode === 'max') {
            showSnapshot(previewMode === 'max'
                ? { totalVisitors: 100000, totalViews: 120000, weekViews: 110000 }
                : { totalVisitors: 98765, totalViews: 99999, weekViews: 87654 });
            return;
        }
    }

    if (typeof cfg.endpoint !== 'string' || !cfg.endpoint.startsWith('https://')) return;
    var cacheKey = 'blog_daily_stats:' + cfg.endpoint;

    function refreshStats() {
        showSnapshot(readSnapshot(currentDay()));

        // Keep the daily display stable, but let the server detect changes of IP.
        fetch(cfg.endpoint, {
            method: 'POST',
            credentials: 'omit',
            signal: AbortSignal.timeout(5000)
        }).then(function (response) {
            if (!response.ok) throw new Error('Visit statistics unavailable');
            return response.json();
        }).then(function (stats) {
            var day = currentDay();
            if (!isSnapshot(stats, day)) return;
            var cached = readSnapshot(day);
            var snapshot = cached || stats;
            if (snapshot !== shownSnapshot) showSnapshot(snapshot);
            if (cached) return;
            try {
                sessionStorage.setItem(cacheKey, JSON.stringify(snapshot));
            } catch (e) {
                // The current page can still display the result.
            }
        }).catch(function () {
            // Keep the available counts without interrupting the page.
        });
    }

    refreshStats();
    window.addEventListener('pageshow', function (event) {
        if (event.persisted) refreshStats();
    });
})();
