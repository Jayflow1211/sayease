-- SayEase D1 Funnel & Retention Monitoring Queries
-- Run against production D1:
--   cd server && npm run metrics

-- 1) 全量转化漏斗总览：总安装 -> 开口使用 -> 深度使用(>2m) -> 接近/触达付费墙(>20m / >=30m) -> 发起 Checkout -> 付费 Pro
WITH active_installs AS (
  SELECT
    SUBSTR(key, 9) AS install_id,
    SUM(seconds) AS total_seconds
  FROM daily_usage
  WHERE key LIKE 'install:%'
  GROUP BY key
),
checkout_installs AS (
  SELECT DISTINCT install_id
  FROM checkout_events
  WHERE status = 'created'
)
SELECT
  COUNT(i.id) AS total_installs,
  SUM(CASE WHEN COALESCE(a.total_seconds, i.used_seconds) > 0 THEN 1 ELSE 0 END) AS used_any,
  SUM(CASE WHEN COALESCE(a.total_seconds, i.used_seconds) >= 120 THEN 1 ELSE 0 END) AS active_over_2m,
  SUM(CASE WHEN COALESCE(a.total_seconds, i.used_seconds) >= 1200 THEN 1 ELSE 0 END) AS near_paywall_20m,
  SUM(CASE WHEN i.used_seconds >= 1800 OR i.plan = 'pro' THEN 1 ELSE 0 END) AS hit_paywall_or_pro,
  SUM(CASE WHEN c.install_id IS NOT NULL THEN 1 ELSE 0 END) AS started_checkout,
  SUM(CASE WHEN i.plan = 'pro' AND (i.pro_until IS NULL OR i.pro_until > (unixepoch() * 1000)) THEN 1 ELSE 0 END) AS active_pro,
  ROUND(
    100.0 * SUM(CASE WHEN COALESCE(a.total_seconds, i.used_seconds) >= 120 THEN 1 ELSE 0 END)
    / NULLIF(COUNT(i.id), 0),
    1
  ) AS pct_activated_2m,
  ROUND(
    100.0 * SUM(CASE WHEN i.plan = 'pro' AND (i.pro_until IS NULL OR i.pro_until > (unixepoch() * 1000)) THEN 1 ELSE 0 END)
    / NULLIF(COUNT(i.id), 0),
    2
  ) AS pct_paid_conversion
FROM installs i
LEFT JOIN active_installs a ON a.install_id = i.id
LEFT JOIN checkout_installs c ON c.install_id = i.id;

-- 2) 近 14 天每日活跃安装数（DAU，覆盖 Free + Pro）与总录音分钟数
SELECT
  day,
  COUNT(DISTINCT key) AS dau_installs,
  ROUND(SUM(seconds) / 60.0, 1) AS total_minutes,
  ROUND(AVG(seconds) / 60.0, 1) AS avg_minutes_per_active
FROM daily_usage
WHERE key LIKE 'install:%'
  AND day >= date('now', '-14 days')
GROUP BY day
ORDER BY day DESC;

-- 3) Checkout 按套餐统计：发起次数、独立安装数、失败次数、已成功转 Pro 数
SELECT
  ce.plan,
  SUM(CASE WHEN ce.status = 'created' THEN 1 ELSE 0 END) AS checkouts_created,
  SUM(CASE WHEN ce.status = 'failed' THEN 1 ELSE 0 END) AS checkouts_failed,
  COUNT(DISTINCT CASE WHEN ce.status = 'created' THEN ce.install_id END) AS unique_installs,
  COUNT(DISTINCT CASE WHEN i.plan = 'pro' AND (i.pro_until IS NULL OR i.pro_until > (unixepoch() * 1000)) THEN ce.install_id END) AS converted_pro
FROM checkout_events ce
LEFT JOIN installs i ON i.id = ce.install_id
GROUP BY ce.plan
ORDER BY checkouts_created DESC;

-- 4) 高意向未转化列表（已用 >20 分钟 或 发起过 Checkout，但仍为 Free，按创建时间倒序前 20 条）
SELECT
  SUBSTR(i.id, 1, 8) AS install_prefix,
  datetime(i.created_at / 1000, 'unixepoch') AS installed_utc,
  ROUND(i.used_seconds / 60.0, 1) AS free_min_used,
  (SELECT COUNT(*) FROM checkout_events ce WHERE ce.install_id = i.id AND ce.status = 'created') AS checkout_clicks,
  (SELECT MAX(plan) FROM checkout_events ce WHERE ce.install_id = i.id) AS last_plan_clicked
FROM installs i
WHERE i.plan = 'free'
  AND (
    i.used_seconds >= 1200
    OR EXISTS (SELECT 1 FROM checkout_events ce WHERE ce.install_id = i.id)
  )
ORDER BY i.created_at DESC
LIMIT 20;
