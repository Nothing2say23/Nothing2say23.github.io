# 博客访问统计

GitHub Pages 负责提供静态页面。Cloudflare Worker 接收浏览器异步发出的 `POST /visit` 请求，通过 Cloudflare 提供的客户端 IP 计算 HMAC-SHA-256，截取 16 字节存入 D1。接口返回统计日期和三个汇总值。

| 页脚项目 | 统计口径（北京时间） |
| --- | --- |
| 访问总人数 | 从启用统计起，每个 IP 计一次 |
| 浏览总量 | 从启用统计起，每个 IP 每个自然日最多计一次 |
| 网站运行时间 | 从 Hexo 配置的上线日零点计算 |
| 近一周访问量 | 今天和之前六个自然日的每日去重浏览量之和 |

`visitors` 用二进制哈希做主键，每个 IP 保存一条记录和最后访问日。`totals` 保存一行累计数据，`recent_days` 循环复用七个槽位。写入和读取在同一 D1 事务中完成，读取汇总时无需扫描访客表。共享出口 IP 会合并计数，同一人在更换 IP 后可能被计为新访客。

## 接通统计接口

在 `stats-worker` 目录中使用拥有 Workers 和 D1 权限的 Cloudflare 账户执行以下操作。

1. 执行 `npx wrangler d1 create blog-visit-stats`，把返回的数据库 ID 填入 `wrangler.jsonc`。如有自定义域名，将 `BLOG_ORIGIN` 改为该站点的实际来源（协议加域名）。
2. 对新库执行一次 `npx wrangler d1 execute blog-visit-stats --remote --file=./schema.sql`，然后执行 `npx wrangler deploy`。
3. 把随机密钥设为 Worker Secret。保管同一密钥，直接更换会使已有 IP 被重新算成新访客。

   ```powershell
   node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" | npx wrangler secret put IP_HASH_KEY
   ```

4. 将部署后得到的 HTTPS URL 加上 `/visit`，填入 `themes/Fan/_config.yml` 的 `footer.stats.endpoint`，重新生成并发布博客。

同一标签页当天会沿用首次成功加载的三个统计值，跳转或刷新时不会闪回占位符。跨过北京时间零点后，下次打开页面会加载新一天的数据。接口未配置，或当日尚无缓存且暂时不可用时，页脚计数显示 `—`，本地计时继续运行。旧计数没有可用于这个口径的 IP 哈希明细，新统计从接入后开始累计。
