# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
- 2026-12-19 · 后续所有网站设计与优化遵循 AgentReady（面向 AI 代理可读）标准：语义 HTML、结构化数据、llms.txt、完整元信息、清晰无障碍交互 — owner's words: "后续用 AgentReady 标准网站设计并优化" — why: 业主指定后续设计优化的长期标准 (from dijiang:turn_e22ff50e0cf146038a6a)
- 2026-12-15 · Owner 希望收款渠道用 Creem（creem.io）；当前平台收款只接了已验证的 Waffo，需说明限制。 — owner's words: "收款用creem把" — examples, not rules: 收款用creem把 — why: Owner 指定网站收款走 Creem。 (from dijiang:turn_0e287626f66049e1bc0c)

## Never do
_(none yet)_

## Product decisions
- 2026-12-16 · 站点域名改为不带连字符的 taptempo.me（平台已记录为 $SHIPSITE_SITE_DOMAIN，RDAP 确认未注册）；放弃 tap-tempo.org；taptempo.org/.com/.app 均已被注册，备选 taptempo.co、taptempo.tools、taptempo.site。 — why: Owner 2026-12 域名要求：不要带连字符的域名（orq_r13lnuwafi 换不带连字符的域名）；RDAP 查询证实 taptempo.me 可注册且为关键词精确匹配。 (from run_008d11c9-bb4)

## Open issues
- 2026-12-26 · Owner request orq_r18v06psh5 (switch payments to Stripe, test, then live setup) waits on the owner's Stripe keys: SHIPSITE_SECRET_NAMES has no Stripe field, PAYMENT_PROVIDER=waffo, and both Workers hold only Waffo keys;  — why: The owner said test keys were entered, but no Stripe key names exist in the environment or on either Worker as of 2026-12-26; building a Stripe checkout without them would put placeholders on the Worker, which is refused. Re-check the secret names first on the (from run_5353971d-89c)
- 2026-12-26 · preview_shares_production_database is still open: fixing it needs a second D1 (tap-tempo-events-preview) but the account is on Workers Free with the 10-database limit full (error 7406); the other 9 databases belong to ot — why: wrangler d1 create failed 2026-12-26 with "System limit reached: databases per account (10)" and Cloudflare's message points at the Workers Free plan upgrade (dash 34cac18dcd90fc90276470c6476bc07f/workers/plans). Next run: retry d1 create first; if it succeeds (from run_5353971d-89c)
- 2026-12-20 · On the owner's runner/network *.workers.dev DNS is poisoned (resolves to a Facebook IP, TLS handshake closed), so QA's site-outcome probe and curl on the preview's workers.dev host fail with ERR_CONNECTION_CLOSED althoug — why: 2026-12-21 B1: curl connected to 31.13.94.37 for tap-tempo-preview.1356864775.workers.dev; via Cloudflare's real IPs (DoH: 172.67.212.99, 104.21.61.173) the same URL and Playwright load returned 200 with no JS errors; taptempo.me loads fine. Check DNS before t (from run_bc91fb23-fd6)
- 2026-12-18 · Resolved: preview Worker now has PAYMENT_TEST_MERCHANT_ID/PAYMENT_TEST_PRIVATE_KEY (check_site_setup present-list, /api/pay/status keysBound:true mode:test) — the old "owner hasn't added PAYMENT_TEST_*" open issue and ch — why: check_site_setup 2026-12-18T21:00Z: preview secrets missing=[], payments status=ready; curl of preview /api/pay/status answered {"keysBound":true,"mode":"test","project":"prj_d620e88b-242","products":{"pro-pass":"PROD_3DZp11XD63LEBW4uMU3WfZ"}}. (from run_2b1d8205-a40)
- 2026-12-18 · QA keeps finding: commerce:google-sign-in: the Google sign-in control is on the page but never visible to a visitor — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_242c6006-007-infra-qa)
- 2026-12-18 · Open owner ask (check_site_setup S1): owner has not added PAYMENT_TEST_MERCHANT_ID / PAYMENT_TEST_PRIVATE_KEY to the preview Worker; site stays free-first (no checkout control) until they do — nothing for a code run to f (from run_aa532210-e74)

## Lessons
- 2026-12-20 · Never comma-join several cookies into one set-cookie header value in the Worker: build a Headers object and headers.append("set-cookie", …) per cookie. — why: Comma-joined values made browsers store one malformed cookie, so the Google OAuth state was lost, the callback failed and the owner saw Sign in again after signing in (twice reported). (from run_caedf87d-12c)
- 2026-12-15 · tap-tempo's D1 binding DB (database_name "tap-tempo-events") uses the placeholder id 00000000-0000-0000-0000-000000000000 on purpose: the owner's account is at the free-plan limit of 10 D1 databases (all held by other si — why: wrangler deploy --env preview succeeded uploading but failed on the binding; d1 list shows winter-post-db, scrollingtext-events, ai-song-splitter-duet-production, ai-song-splitter-auth-staging, scrollingtext-production, melondrop-db, jizhang-db, bookmark-clean (from run_aace57cc-8c2)
- 2026-12-15 · migrations/0002's three CREATE INDEX lines lacked "ON pay_orders" again after the 2026-12-15 fix was lost from the tree — recheck every migration's CREATE INDEX for the ON clause before applying; the chain stops at the f — why: Local `wrangler d1 migrations apply` failed at offset 47 ("near \")\": syntax error") again in this run until 0002 was re-fixed; all 7 apply cleanly since. (from run_64a95c32-6b7)
- 2026-12-15 · SQLite CREATE INDEX in migrations/ must include ON <table> — 0002's three index lines lacked it and every `wrangler d1 migrations apply` failed at offset 47 ("near \"(\": syntax error") until fixed 2026-12-15. — why: The chain stops at the first failing migration, so a broken early file silently blocked later migrations (0006 shipsite_events included); all 7 now apply cleanly. (from run_bbb81f1b-c6e)
- 2026-12-14 · visual_recipe.css 禁用 data: URI 背景图（如 select 自绘箭头）；改用组件规格里的伪元素三角或无箭头方案，url() 只允许本站文件或 SVG url(#id)。 — why: 本站（Tap Tempo）的 recipe 因 data: URI select 箭头被平台静默移除，导致设计稿与实际渲染不一致；check_design 以 advice 提示。 (from run_a3ca2a2c-002-design)
