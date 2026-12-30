# SayEase 30-day SEO foundation plan

Based on [The Complete SEO & AI SEO Course for 2026 (Full Beginner's Guide)](https://www.youtube.com/watch?v=7DRO4rEIHDk) (Surfer Academy, 50:46). Timestamps are from the full manual English (UK) transcript, 0:00–50:42.

Prepared 2026-12-26. Revised 2026-12-29 (America/Los_Angeles) after the owner's plan review. Plan days run from Sat 2026-12-26 (Day 1) to Sun 2027-01-24 (Day 30).

The plan follows the video's own 30-day plan at 47:30–49:31: Week 1 foundation, Week 2 the most important money page, Week 3 the first funnel, Week 4 promote and monitor. It is fitted to where sayease.work actually is today. Older notes and superseded details are in the **Progress Log** at the end.

**Status words used in this plan**

- **Completed:** the work is finished (research, checks, or setup).
- **Live:** the change is deployed on sayease.work and verified there.
- **Drafted / Local only — pending deploy:** the change exists only on the box or in the local repo. It is not live.

## Current status (updated 2026-12-29, America/Los_Angeles)

**Live site.** `https://sayease.work/sitemap.xml` lists 10 URLs, and all 10 returned HTTP 200 on 2026-12-29.

| Page | Role | Google index status (latest record) |
| --- | --- | --- |
| `/` | Core money page | Indexed (URL Inspection, Dec 28) |
| `/app` | Second core money page, download and setup | Not indexed (URL Inspection, Dec 28) |
| `/voice-typing-for-seniors` | Cluster 1 hub | Not indexed (URL Inspection, Dec 28) |
| `/voice-typing-for-arthritis` | Cluster 1 spoke | Not indexed (URL Inspection, Dec 28) |
| `/dictate-in-word` | Later cluster (everyday writing) | Not inspected individually |
| `/voice-typing-windows` | Later cluster (built-in tools) | Not inspected individually |
| `/wispr-flow-alternative` | Later cluster (comparisons) | Not inspected individually |
| `/privacy`, `/terms`, `/refunds` | Trust pages | Not inspected individually |

- **Google Search Console (`sc-domain:sayease.work`):** Signed in via browser. Sitemaps shows `Success` (owner confirmed Dec 29). The Dec 25 indexing report showed 2 indexed and 7 not indexed. Dec 28 URL Inspection: `/` indexed; `/app`, `/voice-typing-for-seniors`, and `/voice-typing-for-arthritis` not indexed. The exact non-indexed reason for each of those three has not been recorded yet (see the Indexing Action Plan). *(Optional: the Grok Bot Search Console connector is still not signed in, so GSC figures are read in the browser.)*
- **Bing Webmaster Tools:** Sitemap submitted and crawled Dec 28 (`Success`, 0 errors, 10 URLs discovered).
- **Local repo (`D:\workspace\indie\sayease`):**
  - `site/app.html` (FAQPage schema + unsigned-installer note in Step 1) is committed locally on `main` as `a0e77d7`. **Not pushed or deployed.**
  - `site/index.html` (FAQPage schema) is edited locally. **Not committed or deployed.**
  - Live check on Dec 29: neither `/` nor `/app` has FAQPage markup yet, which confirms the Week 2 changes are not live.
- **Supported systems, live wording:** `/app` already says "The download available today is for Windows 10 and 11 (x64). Mac, Android, and iOS are not available to download yet." The seniors and arthritis FAQs say "SayEase is available as a desktop app today. Check the download page for current platform details."
- **Installer:** The live `/app` says the beta build is unsigned and tells visitors to choose **More info**, then **Run anyway**. Code signing is not done.
- **Images:** No live page has an `<img>` tag yet. Add descriptive alt text when screenshots are added.
- **Cluster 1** (seniors, accessibility, caregivers) has 2 pages live and is not finished.

## Immediate priority order (fix first)

1. **Approve, commit, and deploy the Week 2 drafts.** Review and commit `site/index.html`, then push `main` so the `/app` and `/` updates go live. Then verify both live pages.
2. **Indexing Action Plan (weekly).** In Search Console, record the exact non-indexed reason for `/app`, `/voice-typing-for-seniors`, and `/voice-typing-for-arthritis`. Click **Request indexing** for each one, and recheck every week. New pages will not compound until Google indexes what is already live.
3. **Trust and system-requirements gate.** Code-sign the Windows installer (`SayEase-Setup-*.exe`) before pushing caregiver and senior pages hard. Asking older adults to click **More info**, then **Run anyway**, is a major trust blocker, because people are often told never to bypass that warning. Keep supported systems crystal clear on `/app` and every setup page: "The download available today is for Windows 10 and 11 (x64). Mac, Android, and iOS are not available to download yet." General product descriptions stay "desktop" or "computer" voice typing, per the owner rule.
4. **Publish 3 high-specificity Cluster 1 pages,** not 6 thin ones. Each one must add real specifics: real screenshots, tested setup notes, or a real caregiver walkthrough.

## Indexing Action Plan

| URL | Last known status | Reason shown by Search Console | Request indexing clicked? | Next recheck |
| --- | --- | --- | --- | --- |
| `/` | Indexed (Dec 28) | — | Not needed | Weekly |
| `/app` | Not indexed (Dec 28) | Not recorded yet | Not confirmed | Weekly |
| `/voice-typing-for-seniors` | Not indexed (Dec 28) | Not recorded yet | Not confirmed | Weekly |
| `/voice-typing-for-arthritis` | Not indexed (Dec 28) | Not recorded yet | Not confirmed | Weekly |
| Each new Cluster 1 page, once live | Not published yet | Record after publishing | After it is live and in the sitemap | Weekly |

Steps, repeated weekly:

1. Open URL Inspection for each URL above and copy the exact status and reason (for example "Discovered – currently not indexed" or "Crawled – currently not indexed"). Record only what Search Console shows.
2. If a URL is not indexed, click **Request indexing** once. Do not resubmit the same URL every day.
3. Confirm the sitemap still shows `Success` and lists every live URL.
4. Add a row to the Weekly Measurement table with the date and the indexed count.
5. If a URL stays unindexed for several weeks, check its internal links, canonical, and sitemap entry before writing more pages.

## Standing rules for every day

- **Audience:** older adults (seniors), people with disabilities, and family members or caregivers helping them.
- **Product description:** Describe SayEase as a desktop or computer voice-typing app. Do not use "Windows" or "Mac" as the general product description. Naming Microsoft's built-in tools (Win+H, Voice Access) in a factual comparison is fine.
- **Supported systems:** On `/app` and every setup page, state plainly: "The download available today is for Windows 10 and 11 (x64). Mac, Android, and iOS are not available to download yet." Never imply Mac, Android, or iOS downloads exist.
- **Installer size:** Never mention installer file size.
- **Sign-in:** The desktop app requires Google or email sign-in. Say so wherever sign-in comes up.
- **Internal links, new pages:** Use natural contextual links in the body text (to `/voice-typing-for-seniors`, one or two close siblings, and `/app`), plus a topical **Related pages** list. Use descriptive page-name anchors, never "Read more".
- **Internal links, existing pages:** Add new links only in the **Guides and comparisons** or **Related pages** lists. Do not rewrite existing hero or body paragraphs without approval.
- **FAQs and schema:** Keep visible FAQs, because they help older adults, caregivers, and AI answers. There is no fixed FAQ count: use the real questions people ask. Do not expect Google FAQ rich-result snippets from FAQPage markup. `SoftwareApplication` will not earn Google star-rating rich results without genuine ratings or reviews, and reviews or ratings are never invented.
- **Honesty:** Never invent search volumes, traffic, rankings, impressions, or reviews. Demand, difficulty, and any metric without a source stay "unknown". No medical, WCAG, or ADA compliance claims.
- **Specificity bar:** Publish a new page only when it adds something specific and verifiable, such as real screenshots with descriptive alt text, tested setup steps, or a real user or caregiver walkthrough. Never publish condition-swapped template copy.
- **Approval:** Every change is a local draft for review. Nothing is committed, pushed, or deployed without approval. No outreach, listings, sign-ups, or posts without approval.

## The 30 days at a glance

| Week | Days | Dates | Video's week | SayEase focus |
| --- | --- | --- | --- | --- |
| 1 | 1–7 | Dec 26 – Jan 1 | Foundation (47:30) | Search Console, Bing, keyword list, intent checks, money-page check — **completed** |
| 2 | 8–14 | Jan 2 – Jan 8 | Most important money page (48:01) | Polish `/app` and `/` — **drafted / local only, pending deploy**; deploy and verify live before Week 3 |
| 3 | 15–21 | Jan 9 – Jan 15 | First funnel (48:30) | Deploy gate, indexing diagnosis, trust and systems gate, then 3 high-specificity Cluster 1 pages and a link pass |
| 4 | 22–30 | Jan 16 – Jan 24 | Promote and monitor (49:00) | Crawl check, genuine listings follow-up, AI visibility checks, Search Console signals, review |

## Week 1 · Setup, indexing and keyword foundation (Days 1–7) — completed

Video: "set up Google Search Console it's free and it's essential. Set up Surfer or choose your tools and do some keyword research. Find 10 to 15 target keywords using the Keyword Sweet Spot framework. Analyze search intent for your top five keywords. Use the 30 second intent test. Identify your Money Pages" (47:30–48:01).

- [x] **Day 1 · Sat Dec 26 · Record the baseline.** Completed Dec 28. Saved the 10 live sitemap URLs with each title, meta description, and H1 in `/workspace/sayease-seo/baseline-2026-12-28.md`.
- [x] **Day 2 · Sun Dec 27 · Sign in to Google Search Console.** Completed. `sc-domain:sayease.work` confirmed in the browser; the Dec 25 report showed 2 indexed and 7 not indexed.
- [x] **Day 3 · Mon Dec 28 · Submit the sitemap to Google and inspect key pages.** Completed. URL Inspection on Dec 28: `/` indexed; `/app`, `/voice-typing-for-seniors`, and `/voice-typing-for-arthritis` not indexed. Owner confirmed GSC Sitemaps `Success` on Dec 29. Recording the non-indexed reasons and requesting indexing continues in the Indexing Action Plan.
- [x] **Day 4 · Tue Dec 29 · Submit the sitemap in Bing Webmaster Tools.** Completed Dec 28: `Success`, 0 errors, 10 URLs discovered. The video does not name Bing Webmaster Tools, but it says ChatGPT uses Bing's index and Perplexity leans on it (1:00–1:30).
- [x] **Day 5 · Wed Dec 30 · Collect keyword ideas.** Completed Dec 28. 160 unique ideas saved in `/workspace/sayease-seo/day-05-keyword-ideas.md`.
- [x] **Day 6 · Thu Dec 31 · Choose 10–15 target keywords.** Completed Dec 29. 15 keywords saved in `/workspace/sayease-seo/day-06-target-keywords.md`, mapped one primary keyword per URL. Demand and difficulty unknown. The Week 3 revision below changes which planned spokes become pages; the keyword mapping itself stays.
- [x] **Day 7 · Fri Jan 1 · Intent test and money pages.** Completed Dec 29. Live top-five intent check on the top five keywords and a money-page audit of `/` and `/app`, saved in `/workspace/sayease-seo/day-07-intent-and-money-pages.md`. Winning format: practical step-by-step guides with an answer-first summary, setup steps, honest limits, and an FAQ.

## Week 2 · Core money pages and on-page foundation (Days 8–14) — drafted / local only, pending deploy

Video: "Write and publish your single most important Money page or optimize an existing one." Apply the on-page checklist: title, meta, headers, internal links, images. "Additional Money Pages are an ongoing priority" (48:01–48:30).

None of Days 8–14 is live. Audit notes: `/workspace/sayease-seo/week-02-money-pages/week-02-audit.md`.

- [ ] **Day 8 · Sat Jan 2 · Audit `/app`. — Drafted / Local only — pending deploy.** Audited Dec 29. `/app` passes on title (39 characters), meta description (152), self-canonical, one H1, required Google or email sign-in, desktop phrasing, prices matching `/refunds`, and the arthritis link in **Related pages**. Gaps found: no FAQPage JSON-LD for the 6 visible FAQs, and the unsigned-installer note sat outside the numbered steps.
- [ ] **Day 9 · Sun Jan 3 · Draft the `/app` polish. — Drafted / Local only — pending deploy.** `site/app.html` adds FAQPage JSON-LD matching the 6 visible FAQs and puts the unsigned-installer note (**More info**, then **Run anyway**) in Step 1. Hero, body, and **Related pages** unchanged; Privacy Policy stays in **Related pages**. **Committed locally on `main` as `a0e77d7`; not pushed or deployed.**
- [ ] **Day 10 · Mon Jan 4 · On-page checklist on `/app`. — Drafted / Local only — pending deploy.** Title, meta, canonical, H1, and H2/H3s pass. No metadata change needed.
- [ ] **Day 11 · Tue Jan 5 · Review `/` as the main money page. — Drafted / Local only — pending deploy.** `/` passes on title (35), meta (155), canonical, one H1, and a clear download path. **Guides and comparisons** lists both live Cluster 1 pages. Hero and body unchanged.
- [ ] **Day 12 · Wed Jan 6 · Internal links and structured data. — Drafted / Local only — pending deploy.** `site/index.html` adds FAQPage JSON-LD matching the 4 visible homepage FAQs; the body is unchanged. **Edited locally; not committed or deployed.** Both money pages are reachable from the guide pages. FAQPage markup is kept for machine readability, but no Google FAQ rich result is expected from it.
- [ ] **Day 13 · Thu Jan 7 · Images and trust details. — Drafted / Local only — pending deploy.** 0 `<img>` tags on `/` and `/app`, so alt text does not apply yet. Prices and the no-refund wording are consistent with `/refunds`. Still open: code-sign the installer, and keep the supported-systems sentence on `/app` and setup pages.
- [ ] **Day 14 · Fri Jan 8 · Week 2 check and Deploy & Verify Live gate. — Drafted / Local only — pending deploy.** The caregiver guide outline is saved in `/workspace/sayease-seo/week-02-money-pages/day-14-parent-setup-outline.md` (title 51 characters, meta 157, answer-first summary, 8 setup steps, honest limits, FAQs, schema, Related pages). It now feeds the merged Caregiver Guide on Days 15–16.

  **Deploy & Verify Live gate (must pass before Week 3 publishing):**
  1. Owner reviews the local `site/app.html` commit `a0e77d7` and the local `site/index.html` edit.
  2. Commit `site/index.html` (only with approval).
  3. Push `main` (only with approval) so Cloudflare Pages deploys.
  4. Re-fetch live `/` and `/app`: confirm both FAQPage blocks are present and valid, `/app` Step 1 shows the installer note, and nothing else changed.
  5. Only then mark Days 8–14 as Live.

## Week 3 · Deploy, indexing, trust, and 3 high-specificity Cluster 1 pages (Days 15–21)

Video: "Pick one topical cluster connected to your Money page. Publish a mid funnel or top of funnel piece that supports it internally. Link it to your Money page and other related pages." Update pages already on page two or three rather than only adding new ones (48:30–49:00). Finish one cluster before starting the next (22:01).

**Revised Cluster 1 scope (3 new pages instead of 6):**

| Earlier plan | Revised plan | URL |
| --- | --- | --- |
| Day 15 parent setup + Day 20 caregivers | One strong Caregiver Guide: setup plus ongoing day-to-day help for family members | `/set-up-voice-typing-for-parent` |
| Day 16 tremors | Keep; Parkinson's covered as a section | `/voice-typing-for-tremors` |
| Day 17 carpal tunnel / RSI | Keep; RSI covered as a section | `/voice-typing-for-carpal-tunnel` |
| Day 18 typing fatigue + Day 19 limited hand mobility | Hold. Do not publish separate pages. Fold practical points into `/voice-typing-for-seniors` or `/voice-typing-for-arthritis` only if needed, and wait until real Search Console queries justify dedicated URLs. | None for now |

Each new page: live intent check, read the top five results (24:30), outline, draft with first-hand detail, on-page checklist, contextual body links plus a Related pages list, links from existing pages' list sections, add to the sitemap. Follow the Cluster 1 Page Template Checklist below.

- [ ] **Day 15 · Sat Jan 9 · Deploy gate, indexing diagnosis, and Caregiver Guide outline.** First confirm the Week 2 Deploy & Verify Live gate passed. Run the Indexing Action Plan: record the Search Console reason for `/app`, `/voice-typing-for-seniors`, and `/voice-typing-for-arthritis`, and request indexing for each. Then outline the merged Caregiver Guide (`/set-up-voice-typing-for-parent`) from the Day 14 outline: setup for a parent, plus ongoing help (a note by the screen with Right Alt, dictionary names for family members, where to get the download, what to do if something stops working). Include the required Google or email sign-in, the supported-systems sentence, and an honest note about the installer prompt.
- [ ] **Day 16 · Sun Jan 10 · Caregiver Guide draft with real screenshots.** Draft the guide with real screenshots (download, installer prompt, sign-in, Right Alt, dictionary) and descriptive alt text, plus tested setup steps or a real caregiver walkthrough. Prefer publishing after the installer is code-signed; if it is not signed yet, keep the installer note factual and do not push the page hard. Local draft for review only.
- [ ] **Day 17 · Mon Jan 11 · Indexing recheck, trust gate, and early genuine product listings.** Recheck indexing in Search Console and update the measurement table. Check code-signing status for `SayEase-Setup-*.exe`. Draft a short list of a few genuine, relevant product listings or directories (for example software directories or assistive-technology resource lists) so Google has outside paths to discover sayease.work. Nothing is submitted without owner approval.
- [ ] **Day 18 · Tue Jan 12 · Voice typing for tremors: intent check and outline.** `/voice-typing-for-tremors`, with Parkinson's as a section. Live top-five intent check. Practical and respectful; say SayEase does not treat a tremor. Explain one press of Right Alt versus holding a key or pressing two keys.
- [ ] **Day 19 · Wed Jan 13 · Voice typing for tremors: draft with specifics.** Draft with real screenshots or tested notes that show one-press start and stop. Contextual body links to the seniors hub, arthritis, and `/app`, plus Related pages. Local draft for review only.
- [ ] **Day 20 · Thu Jan 14 · Dictation for carpal tunnel / RSI.** `/voice-typing-for-carpal-tunnel`, with RSI as a section. Practical steps only, with real specifics. Do not say voice typing relieves pain, and do not write remedy or exercise advice. The FAQ can include whether a family member can help set it up.
- [ ] **Day 21 · Fri Jan 15 · Cluster 1 link pass and Search Console review.** Hub-and-spoke pass with `/voice-typing-for-seniors` as the hub. Each live spoke links to the hub, at least one sibling, and `/app`, in body text and in Related pages. On `/` and `/app`, add links to new live Cluster 1 pages only in **Guides and comparisons** or **Related pages**. Weekly indexing recheck and measurement-table update. If Search Console shows a page on page two or three, improve that page (49:00). Decide whether fatigue or limited-mobility queries justify their own pages; otherwise keep them folded in. Do not open Cluster 2 until Cluster 1 is finished and linked.

## Week 4 · Technical check, authority, AI visibility and review (Days 22–30)

Video: "Start responding to journalist queries on source of sources or featured.com 15 minutes a day. Check your AI visibility, either manually or with Surfer's AI Tracker. Review Google Search Console for early signals... Plan your next cluster, not your next random topic." (49:00–49:31). Technical SEO for a small site is a basic check (40:01–41:00).

- [ ] **Day 22 · Sat Jan 16 · Basic crawl check.** Screaming Frog SEO Spider is free for up to 500 URLs (40:01); a manual check of the sitemap works too. Look for broken links, missing or duplicate titles, redirect chains, and images without alt text. Also flag a missing canonical, titles over 60 characters, truncated meta descriptions, pages with no Related pages list, sitemap URLs missing lastmod, and accidental links to `/checkout` or `/open-app`. Weekly indexing recheck.
- [ ] **Day 23 · Sun Jan 17 · Fix what the crawl found.** Local drafts only. Confirm robots.txt and canonical tags are unchanged and correct. On existing pages, limit fixes to list links and metadata unless the owner approves body edits.
- [ ] **Day 24 · Mon Jan 18 · Review genuine listings and count strong pages.** Check which approved listings from Day 17 are live and whether they link to sayease.work. Count live, indexed Cluster 1 pages plus the money pages. Keep quality over quantity.
- [ ] **Day 25 · Tue Jan 19 · Prepare link opportunities, do not send.** Draft a short list for Source of Sources (free, 37:00) or featured.com (49:00), plus senior and assistive-technology resource pages. Do not copy a public backlink-directory page. Nothing is signed up for or sent without approval.
- [ ] **Day 26 · Wed Jan 20 · Manual AI visibility check.** In an incognito window (43:00), ask ChatGPT and Perplexity a few buying questions an older adult or caregiver might ask, such as an easy voice-typing app for a parent. Record which brands and sources are named. Note whether cited pages give a short answer, setup steps, and an FAQ. Do not invent visibility.
- [ ] **Day 27 · Thu Jan 21 · Extend the AI check.** Repeat on Gemini or Google AI Mode if useful. Note "best of" roundups that AI answers cite (46:00). Search Console cannot see visits from AI assistants (44:00).
- [ ] **Day 28 · Fri Jan 22 · Search Console early signals.** Look for rising impressions even without clicks, new queries, and positions moving up (49:00–49:31). Check whether seniors, arthritis, caregiver, tremor, carpal tunnel, fatigue, or limited-mobility queries appear, and whether any justify a held page. Update the Weekly Measurement table. Anything Search Console does not show stays unknown.
- [ ] **Day 29 · Sat Jan 23 · Plan the next cluster.** Cluster 2 is everyday writing tasks (email, letters, messages, Word, Outlook), and only if Cluster 1 is finished (49:31). If it is finished, later pages can borrow an app-specific guide pattern (how to, built-in comparison, FAQ) or a comparison pattern (answer-first verdict, who each fits, related comparisons). Keep desktop or computer phrasing for SayEase.
- [ ] **Day 30 · Sun Jan 24 · 30-day review.** Index coverage in Google and Bing, the non-indexed reasons and whether requests worked, installer signing status, money-page conversion path and download clicks, Cluster 1 specificity and internal links, AI visibility notes, the Weekly Measurement table, and the next 30 days. The video says results may not show within 30 days (49:31).

## Weekly measurement

Track these once a week, on the same day. Record only figures read from Search Console, Bing, or site analytics. Anything not available stays "unknown". No targets are set until there is a real baseline of impressions and clicks.

| Date | Indexed pages (GSC) | GSC impressions | GSC clicks | Top queries | Download clicks | Next action |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-25 (baseline) | 2 indexed, 7 not indexed | unknown | unknown | unknown | unknown | Record non-indexed reasons; request indexing |
| 2026-12-28 | `/` indexed; `/app`, seniors, arthritis not indexed (inspection) | unknown | unknown | unknown | unknown | Deploy Week 2 drafts |
| Next weekly recheck | | | | | | |
| Next weekly recheck | | | | | | |

Download clicks stay "unknown" until a download-click measurement is set up and confirmed.

## Cluster 1 Page Template Checklist

Use this before a new Cluster 1 draft is called ready. It applies to the 3 revised Week 3 pages.

1. One primary query, confirmed with a live top-five intent check. Record which page types rank. Demand and difficulty stay unknown.
2. **Specificity bar:** the page adds something specific and verifiable, such as real screenshots with descriptive alt text, tested setup steps, or a real user or caregiver walkthrough. It is not a condition-swapped copy of another page.
3. Title of 60 characters or fewer, with the audience phrase. If a device word is needed in the general description, use desktop or computer.
4. Meta description about 150–160 characters, a complete sentence, and no installer size.
5. One H1 that matches the query in plain language.
6. An answer-first summary or key takeaways near the top of the **new** page: what the person can do, that Right Alt is pressed once to start and once to stop, and that Google or email sign-in is required before dictation.
7. Setup steps a family member can follow, including Google or email sign-in and the installer prompt if it is part of setup. State the supported systems plainly: "The download available today is for Windows 10 and 11 (x64). Mac, Android, and iOS are not available to download yet."
8. Right Alt one-press framing: press once to start, press once to stop. No holding a key and no two-key shortcut.
9. A caregiver setup note where the query is about helping a parent or where a family member may do the setup.
10. Honest limits: no medical, WCAG, or ADA claims, and no unverified accuracy figures. If pain or a condition is named, say SayEase does not treat it.
11. Visible FAQs using the real questions older adults and caregivers ask. No fixed count. FAQPage JSON-LD may match the visible FAQs, but do not expect Google FAQ rich results from it.
12. Schema: SoftwareApplication, FAQPage, and BreadcrumbList. Add HowTo only if the visible steps match. Do not add Review or AggregateRating; SoftwareApplication will not earn star-rating rich results without genuine ratings or reviews.
13. Links on the new page: natural contextual body links to the Cluster 1 hub (`/voice-typing-for-seniors`), one or two siblings, and `/app`, plus a topical Related pages list. Include `/refunds` when pricing is discussed. Use descriptive anchors.
14. Add the new URL to the sitemap with a real lastmod, then request indexing once it is live.
15. On existing pages, add the new link only in Guides and comparisons or Related pages. Do not edit hero or body paragraphs without approval.

## Skip For Now (Guardrails)

Skip these for the rest of this 30-day plan:

- Translations, hreflang, and a help center.
- A comparison hub or a set of third-party vs pages. Comparisons are a later cluster. The existing Wispr Flow page is enough for now.
- Free tools, a glossary, and calculators.
- A disability-discount page. SayEase does not offer one. Do not invent it.
- Review schema, AggregateRating, and any invented ratings or reviews.
- Separate pages for typing fatigue or limited hand mobility, until real Search Console queries justify them.
- Thin or condition-swapped pages published only to hit a daily count.
- Paid links, link schemes, copied backlink-directory pages, and any listing or outreach without approval. A few genuine product listings are allowed early, with approval.
- Medical, exercise, remedy, or "is X a disability" articles, and medical or unverified accuracy claims.
- Titles over 60 characters.
- Platform names in general product descriptions. SayEase is a desktop or computer voice-typing app; the supported-systems sentence on `/app` and setup pages is the place to state Windows 10 and 11 (x64). Naming Win+H or Voice Access in a factual comparison is fine.
- Indexing thank-you pages and blog pagination.

## Progress Log

History only. The sections above are the current plan.

| Date | Entry |
| --- | --- |
| 2026-12-26 | Plan prepared from the Surfer Academy video. Live sitemap had 10 URLs. Search Console connector not signed in; Bing submission not confirmed. |
| Before plan | Homepage `/` updated; `/voice-typing-for-seniors` and `/voice-typing-for-arthritis` live. |
| 2026-12-28 | Days 1–5 completed. Baseline saved. GSC in browser: 2 indexed, 7 not indexed (Dec 25 report). URL Inspection: `/` indexed; `/app`, seniors, arthritis not indexed. Bing sitemap `Success`, 0 errors, 10 URLs. |
| 2026-12-28 | Day 1 correction: the live `/wispr-flow-alternative` meta description is intact at 161 characters and ends "December 20, 2026." The baseline table had recorded 124 characters because the parser stopped at the apostrophe in "product's". `baseline-2026-12-28.md` was corrected on Dec 29. |
| 2026-12-28 | Voicy sitemap review (`/workspace/sayease-seo/voicy-sitemap-deep-dive.md`) and `/ai-speech-to-text/` review (`/workspace/sayease-seo/voicy-ai-speech-to-text-blueprint.md`) added planning notes: Cluster 1 template, whitespace for tremors, Parkinson's, stroke, and caregiver setup. Planning notes only. |
| 2026-12-28 | `/app` **Related pages** did not list `/voice-typing-for-arthritis`. |
| 2026-12-29 | `/app` **Related pages** now lists `/voice-typing-for-arthritis` (live). Owner confirmed GSC Sitemaps `Success`; some URLs still not indexed. |
| 2026-12-29 | Days 6–7 completed: 15 target keywords and live top-five intent checks. "speech to text for disabled" mostly returned captioning and accommodation pages, so "voice to text for disabled" was preferred. |
| 2026-12-29 | Week 2 drafted in `/workspace/sayease-seo/week-02-money-pages/`. `site/app.html` then updated and committed locally as `a0e77d7` (FAQPage schema + installer note in Step 1). `site/index.html` edited locally (FAQPage schema), not committed. Nothing pushed or deployed. |
| 2026-12-29 | Earlier versions of this plan ticked Days 8–14 as done and still said Search Console needed sign-in. Both were corrected in this revision. |
| 2026-12-29 | Owner plan review adopted: fix indexing first, separate drafted from live, code-sign the installer, state supported systems, publish 3 high-specificity Cluster 1 pages instead of 6, drop the 6–12 FAQ quota, allow contextual body links on new pages, allow a few early genuine listings with approval, add weekly measurement, move history into this log. Earlier plan: Day 15 parent setup, Day 16 tremors, Day 17 carpal tunnel, Day 18 typing fatigue, Day 19 limited hand mobility, Day 20 caregivers. |

## Tools, platforms, and services mentioned in the video

Extracted from the full manual transcript. "Not stated" means the video gives no price or free/paid status. No prices were added from outside the video.

### Search engines and Google features

| Tool | Timestamps | What the video uses it for | Free / paid | SayEase use |
| --- | --- | --- | --- | --- |
| Google (search) | 0:00, 6:32, 8:30, 15:01 | Main search engine; the 30-second intent test; source of suggestions | Free | Yes. Manual intent checks before every draft. |
| Bing | 1:00, 1:30, 41:30, 42:01 | Index behind ChatGPT search; Perplexity leans on it; joked about as a search engine | Not stated | Yes. Get indexed in Bing so AI assistants can find the pages. |
| Google AI Overviews | 0:30, 3:31, 9:00, 50:00 | AI summary at the top of results, now on commercial and buying searches too | Free feature | Yes. Go deeper than the summary; answer questions directly under clear headings. |
| Google AI Mode | 42:01 | Listed among AI search engines | Not stated | Optional. Include in manual AI visibility checks. |
| Google Search Console | 15:01, 44:00, 47:30, 49:00 | Best source of keyword ideas; Week 1 setup; Week 4 early signals. Cannot see ChatGPT or Perplexity visits. | Free and essential (47:30) | Yes, first priority. Sign in, submit the sitemap, read queries and impressions. |
| Google search suggestions | 15:01 | Keyword ideas from what Google suggests as you type | Free | Yes. |
| People Also Ask | 3:31, 15:01 | SERP feature; keyword and question ideas | Free | Yes. Use for FAQ questions in plain language. |
| People also search for | 15:30 | Related searches at the bottom of results | Free | Yes. |
| Google Business Profile | 40:30 | Local SEO for businesses with a physical location | Not stated | No. SayEase has no local storefront angle. |

### AI assistants and AI coding tools

| Tool | Timestamps | What the video uses it for | Free / paid | SayEase use |
| --- | --- | --- | --- | --- |
| ChatGPT | 1:00, 15:30, 26:00, 42:30, 43:00, 44:00, 50:00 | Uses Bing's index; sitemap gap analysis; drafting outlines; AI visibility checks in incognito | Not stated | Yes. Gap checks, outlines, and manual visibility checks. |
| Perplexity | 1:30, 41:30, 44:00, 44:30, 50:00 | AI search engine with its own crawler that leans on Bing; visibility checks | Not stated | Yes. Manual visibility checks. |
| Claude | 26:00, 42:01 | Drafting outlines from research notes; listed as an AI search engine | Not stated | Optional. Outlines only; the human edit stays. |
| Gemini | 41:30, 44:30 | AI search engine; tracked by Surfer's AI Tracker | Not stated | Optional. Manual visibility checks. |
| Copilot | 42:01 | AI search engine, noted as owned by Microsoft | Not stated | Optional. |
| Grok | 42:01 | Listed among AI search engines | Not stated | Optional. |
| OpenAI | 44:30 | Holds data on what people type into AI assistants and does not share it | Not stated | Context only. |
| Claude Code | 38:02, 38:31 | Vibe-coding a small browser tool as a linkable asset | Not stated | Later, optional. Only after the content foundation. |
| Codex | 38:02 | Same use as Claude Code | Not stated | Later, optional. |
| AI coding tool (unnamed) | 17:32 | DIY keyword validation by connecting an SEO data API | Not stated | Optional. Not needed now. |
| SEO data API (unnamed) | 17:32 | Pulls search volume, difficulty, and intent; "the cheapest option" for people comfortable tinkering | Cheapest option; no price given | Optional. Until one is connected, demand and difficulty stay unknown. |

### Surfer products

| Tool | Timestamps | What the video uses it for | Free / paid | SayEase use |
| --- | --- | --- | --- | --- |
| Surfer | 25:30, 26:00, 47:30, 50:31 | The platform; Week 1 says set up Surfer or choose your tools; outline in one click | Not stated | Optional. The video says to choose your tools. |
| Keyword Surfer (Chrome extension) | 16:00, 50:31 | Search volume, CPC, and related ideas inside Google | Completely free (16:00) | Optional. Useful for rough volume hints; treat figures as third-party estimates. |
| Chrome | 16:00 | Browser for the Keyword Surfer extension | Not stated | Only if the extension is used. |
| Surfer keyword validation | 17:32 | Volume, difficulty, and intent in one screen | Not stated | Optional. |
| Surfer Keyword Research | 18:01 | Automated clustering from a seed topic | Not stated | Optional. Clusters can be grouped by hand. |
| Surfer Content Editor | 25:30, 28:01, 33:31, 45:30 | Analyzes top pages; content score 0–100; auto internal links; AI search score. The 33:31 caption reads "Server's content editor". | Not stated | Optional. Do the top-five review by hand first, as the video recommends (25:01). |
| Surfer AI | 26:31 | Search-informed first draft | Not stated | Optional. Add first-hand detail; avoid generic AI copy. |
| Surfer AI Tracker | 44:30, 47:00, 49:00 | Tracks brand mentions across ChatGPT, Gemini, and Perplexity | Not stated | Optional. Manual checks cover this for now. |
| Surfer mention gap report | 46:30 | Finds queries and articles where competitors are cited and you are not | Not stated | Later, optional. |

### Other SEO tools and site platforms

| Tool | Timestamps | What the video uses it for | Free / paid | SayEase use |
| --- | --- | --- | --- | --- |
| Ahrefs | 28:31 | Cited for a study: over 96% of pages get zero Google traffic | Not stated | No tool use needed. |
| Screaming Frog SEO Spider | 40:01, 40:30 | Crawls the site and lists technical issues | Free for up to 500 URLs (40:01) | Yes, for the Week 4 crawl check. The site is far under 500 URLs. |
| WordPress | 39:30 | Example CMS that is usually fine technically | Not stated | No. SayEase is a custom static site. |
| Webflow | 39:30 | Example CMS | Not stated | No. |
| Shopify | 39:30 | Example CMS | Not stated | No. |

### Link building and research sources

| Tool | Timestamps | What the video uses it for | Free / paid | SayEase use |
| --- | --- | --- | --- | --- |
| Source of Sources | 37:00, 49:00 | Journalist queries; respond with expert quotes to earn links | Free (37:00) | Later, and only with approval. A few genuine product listings can come earlier (see Day 17). |
| HARO (Help a Reporter Out) | 37:00 | Named as the earlier service from the founder of Source of Sources | Not stated | Historical mention only. |
| featured.com | 49:00 | Alternative journalist-query platform in Week 4 | Not stated | Later, same approval rule. |
| Reddit (subreddits) | 15:30 | Read how customers describe their problems | Not stated | Yes, for wording research. No posting without approval. |
| YouTube | 8:30, 11:31, 27:32 | Videos ranking in results; source of expert quotes | Not stated | Optional. Only if results for a keyword are mostly videos. |
| Instagram | 4:01 | Example of ads interrupting people, contrasted with search intent | Not stated | No SEO use. |
| Wikipedia | 36:32 | Example of a site that references strong content | Not stated | No action. |
| WikiHow | 36:32 | Example of a site linking to a thorough guide | Not stated | No action. |

### Mentioned, but not tools to adopt

- Schema markup (44:00): a technique, not a product.
- WebP (34:30): an image format.
- Incognito browser (43:00): a browser mode for unbiased AI checks.
- Custom CMS (39:30): a generic category.

### Named in the brief but not in the transcript

Bing Webmaster Tools, Semrush, Sitebulb, Google Autocomplete (the video says "start typing your topic into Google and watch what it suggests"), Connectively, Qwoted, Yoast, Rank Math, and Google Analytics are not mentioned anywhere in the manual transcript, so they are not counted as video tools. Bing Webmaster Tools is still in the plan as a SayEase step, because the video ties AI assistants to Bing's index.
