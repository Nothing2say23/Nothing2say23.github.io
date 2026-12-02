const registerVisitor = 'INSERT INTO visitors (ip_hash, last_day) VALUES (?, -1) ON CONFLICT (ip_hash) DO NOTHING';
const recordVisit = `
    UPDATE visitors
    SET last_day = (SELECT day FROM stats_day)
    WHERE ip_hash = ? AND last_day < (SELECT day FROM stats_day)
`;
const readTotals = `
    SELECT visitor.last_day AS day, totals.visitors AS totalVisitors, totals.views AS totalViews,
        (SELECT COALESCE(SUM(recent_days.views), 0)
         FROM recent_days
         WHERE recent_days.day BETWEEN visitor.last_day - 6 AND visitor.last_day) AS weekViews
    FROM totals JOIN visitors AS visitor ON visitor.ip_hash = ?
    WHERE totals.id = 1
`;

const encoder = new TextEncoder();

export default {
    async fetch(request, env) {
        if (new URL(request.url).pathname !== '/visit') {
            return new Response(null, { status: 404 });
        }
        if (request.method !== 'POST') {
            return new Response(null, { status: 405, headers: { Allow: 'POST' } });
        }
        const origin = request.headers.get('Origin');
        if (!origin || (origin !== env.BLOG_ORIGIN && origin !== env.PREVIEW_ORIGIN)) {
            return new Response(null, { status: 403 });
        }

        const headers = {
            'Access-Control-Allow-Origin': origin,
            'Cache-Control': 'no-store',
            Vary: 'Origin'
        };
        const ip = request.headers.get('CF-Connecting-IP');
        if (!request.cf || !ip || !env.IP_HASH_KEY || !env.DB) {
            return new Response(null, { status: 503, headers });
        }

        try {
            const key = await crypto.subtle.importKey(
                'raw', encoder.encode(env.IP_HASH_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
            );
            const hash = (await crypto.subtle.sign('HMAC', key, encoder.encode(ip))).slice(0, 16);
            const [, , counts] = await env.DB.batch([
                env.DB.prepare(registerVisitor).bind(hash),
                env.DB.prepare(recordVisit).bind(hash),
                env.DB.prepare(readTotals).bind(hash)
            ]);
            return Response.json(counts.results[0], { headers });
        } catch {
            return new Response(null, { status: 503, headers });
        }
    }
};
