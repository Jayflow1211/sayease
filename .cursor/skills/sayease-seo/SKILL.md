---
name: sayease-seo
description: Run SayEase SEO on sayease.work with the installed RomeoSEO skills. Use when the user asks about SayEase search traffic, Search Console, landing pages, how-to articles, comparison pages, sitemap, indexing, backlinks, or the SEO jobs in crontab.md.
---

# SayEase SEO

Use this skill for SEO work on SayEase. Then read the named RomeoSEO skill and follow it.

The RomeoSEO skills in this project are the Cursor copy of https://github.com/RomeoSEO/seo-skills (MIT, Copyright 2026 Kourosh Ghaffari). License text: [ROMEOSEO-LICENSE.txt](../ROMEOSEO-LICENSE.txt).

## Site facts

- Live site: `https://sayease.work`
- Source pages: `site/`
- Sitemap: `site/sitemap.xml` → `https://sayease.work/sitemap.xml`
- Robots: `site/robots.txt`
- Download page: `/app`
- Schedule: `crontab.md`
- Playbook notes: `seo-playbook-transcript.md`
- Conversion that counts: a Windows download, then a paid plan. Search Console clicks alone do not count.
- Public prices to re-read before changing a comparison: SayEase pages, and Wispr Flow at `https://wisprflow.ai/pricing`.
- Windows is the download available today. Do not claim Mac, Android, or iOS downloads are available.

## Current pages

- `/` homepage
- `/app` download
- `/dictate-in-word` landing page for dictation in Microsoft Word
- `/voice-typing-windows` landing page for Windows voice typing
- `/wispr-flow-alternative` comparison
- `/privacy`, `/terms`, `/refunds`

The how-to article that pairs with `/dictate-in-word` is not written yet. `crontab.md` schedules that article.

## How to work

1. Read `crontab.md` before writing or publishing a page.
2. If the three URLs `/dictate-in-word`, `/voice-typing-windows`, and `/wispr-flow-alternative` are not all indexed, the daily job is indexing only.
3. Pick the RomeoSEO skill that matches the job. Read its `SKILL.md` first.
4. Do not invent search volume, keyword difficulty, rankings, clicks, or conversion numbers. If a number was not checked, say it was not checked.
5. For an important query, keep both a how-to and a landing page, and link the how-to to the landing page.
6. Write pages a person would read: short summary at the top, the real answer, a link to `/app`.
7. Change `site/` only when the user asked for that change. After a publish, the new URL goes in the sitemap.
8. Leave ChatGPT-citation work until the current pages rank. Leave local SEO, ecommerce SEO, and hreflang unless the product actually needs them.

## First route for this new site

1. `seo-start-here` if the next job is unclear.
2. `technical-seo-audit` for crawl, index, canonical, and sitemap basics.
3. `xml-sitemap-check` when URLs are added or removed.
4. `seo-content-brief` → `seo-blog-writer` → `seo-content-qa` for the Word how-to.
5. `on-page-seo-review` for an existing landing page.
6. `backlink-profile-review` when directory listings start.
7. `seo-performance-audit` after Search Console has query data.

## Publishing

SayEase is a static site in `site/`. `cms-publishing-adapter` means writing the HTML file, updating `site/sitemap.xml`, and publishing the same way the rest of `site/` is published. Do not invent a CMS.
