/**
 * 页脚统计：网站已运行时间 + 近一周访问量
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
        var start = new Date(sinceDate.replace(/-/g, '/') + ' 00:00:00');
        var now = new Date();
        var diff = now.getTime() - start.getTime();
        if (isNaN(diff) || diff < 0) {
            el.textContent = '--';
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

    // 近一周访问量（localStorage 按天计数，只统计最近 7 天）
    var KEY = 'blog_weekly_visits';

    function toDayKey(d) {
        var y = d.getFullYear();
        var m = pad(d.getMonth() + 1);
        var day = pad(d.getDate());
        return y + '-' + m + '-' + day;
    }

    function weekVisits() {
        try {
            var raw = localStorage.getItem(KEY);
            var data = raw ? JSON.parse(raw) : {};
            var now = new Date();
            var dayKey = toDayKey(now);
            var cutoff = now.getTime() - 7 * 86400000;
            var kept = {};
            var total = 0;
            Object.keys(data).forEach(function (key) {
                var t = new Date(key.replace(/-/g, '/') + ' 00:00:00').getTime();
                if (!isNaN(t) && t >= cutoff) {
                    kept[key] = data[key];
                    total += data[key];
                }
            });
            kept[dayKey] = (kept[dayKey] || 0) + 1;
            total += 1;
            localStorage.setItem(KEY, JSON.stringify(kept));
            var el = document.getElementById('site-week-visits');
            if (el) el.textContent = total;
        } catch (e) {
            var el2 = document.getElementById('site-week-visits');
            if (el2) el2.textContent = '0';
        }
    }

    weekVisits();
})();
