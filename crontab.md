# SayEase schedule

Times are Asia/Shanghai (UTC+8). This file is the reminder list. Nothing here runs by itself.

Do the daily job every day. If a weekly or monthly job falls on the same day, do the daily job first, then the longer one.

## Daily — 09:00

About 10 minutes.

1. Open [Search Console](https://search.google.com/search-console) for `sayease.work`.
2. Inspect these three URLs and write down whether each one says it is indexed:
   - `https://sayease.work/dictate-in-word`
   - `https://sayease.work/voice-typing-windows`
   - `https://sayease.work/wispr-flow-alternative`
3. If a URL is not indexed, request indexing once. Do not request the same URL again the same day.
4. Stop. Do not write a new page on a daily check.

Until all three say they are indexed, this daily check is the only SEO job.

## Weekly — Monday 09:30

About 45 minutes. Start this on Monday, December 21, 2026, and only after the three pages are indexed.

1. In Search Console, open Performance for the last 7 days. Note clicks, impressions, and the queries that showed a SayEase page.
2. For each of the three pages, note the average position. If a page has been indexed for 6 weeks and is still past position 20, rewrite that page. Keep the short summary, the real answer, and the link to `/app`.
3. If a page already gets clicks, update it anyway when a competitor page is clearer. Do not change a price or a platform claim unless you re-read the source that day.
4. From `server/`, run `npm run metrics`. Write down downloads are not in that command unless the output shows them. Record checkout starts and paid plans if the output includes them.
5. If a page was rewritten, publish `site/`, then request indexing for that URL only.
6. Pair an important query with both pages. `/dictate-in-word` is the landing page for “how to dictate in Microsoft Word.” The matching how-to article does not exist yet. Write that how-to, link it to `/dictate-in-word`, add the new URL to `site/sitemap.xml`, publish `site/`, and request indexing for the how-to URL. After that pair exists, do the same pairing for the next important query that already has a landing page and no how-to.

## Monthly — 1st of the month, 10:00

About 45 minutes. First run: January 1, 2027.

1. Open `https://sayease.work/sitemap.xml` and `https://sayease.work/robots.txt`. Both must still return the sitemap and the robots file, not the homepage.
2. Re-read [Wispr Flow pricing](https://wisprflow.ai/pricing) and [Wispr Flow](https://wisprflow.ai/). If a price or platform on the comparison page is no longer true, update `site/wispr-flow-alternative.html` and the sitemap `lastmod`, then publish.
3. Open [Groq Billing → Plans](https://console.groq.com/settings/billing/plans). If Developer can be bought, decide then. If the button is still unavailable, leave the account on Free and do not retry that day.
4. Open [Paddle hosted checkouts](https://vendors.paddle.com/settings/hosted-checkouts). If access has been granted, set the default payment link to `https://sayease.work/checkout`. Do not open a second support ticket while the current one is still in progress.
5. From `server/`, run `npm run metrics` and compare it with last month. Clicks that did not become a download or a paid plan do not count as growth.

## What not to schedule

- Do not add a new SEO page in the first month unless the three current pages are indexed. The Word how-to that pairs with `/dictate-in-word` is the first allowed new page.
- Do not treat Search Console clicks as paid users.
- Do not run these jobs from a cron on this computer. The checks need your Search Console, Groq, and Paddle logins.

## Reminder text

Use this exact reminder when the time arrives.

**Daily, 09:00:** Check whether the three SayEase pages are indexed. Request indexing only for a URL that is not indexed, and only once today.

**Monday, 09:30:** Review Search Console for the last 7 days, rewrite one weak page if needed, run `npm run metrics` in `server/`, and write the Word how-to that links to `/dictate-in-word` if that article is still missing.

**1st of the month, 10:00:** Check the live sitemap, Wispr Flow’s public prices, Groq’s plan page, and Paddle hosted checkout access. Then compare this month’s metrics with last month.
