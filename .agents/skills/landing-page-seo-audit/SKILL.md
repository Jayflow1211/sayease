---
name: landing-page-seo-audit
description: Audit one landing page for its two readers, the buyer and Google plus AI answer engines (ChatGPT, Perplexity, AI Overviews, Copilot), section by section, and hand back a scorecard plus exact Before → After fixes. Use for "audit my landing page", "landing page SEO", "is my landing page ready for AI search", "AEO check for this page", "why does ChatGPT get our product wrong", or a product, SaaS or service page that gets visits but few sign-ups.
license: MIT
metadata:
  author: RomeoSEO
  version: "3.0.0"
  homepage: https://romeoseo.com/skills/landing-page-seo-audit
---

# Landing page SEO & AEO audit

A landing page has two readers now. The first is the buyer, who decides in seconds whether to stay. The second is Google and the AI answer engines, which decide whether to show the page, quote it, or describe the product from someone else's page instead. This skill walks one landing page section by section, scores each section once for each reader, checks the few things only machines look at, and hands back a scorecard plus the exact edits that close the gaps.

> **Romeo's rule:** Every section has two readers. If it only works for one of them, it's half done.

## Use this when

- A product, SaaS, feature or service landing page gets visits but few sign-ups, and you want to know which section is losing people.
- A landing page doesn't rank for the search it was built for, or ranks but never gets quoted in AI answers.
- ChatGPT, Perplexity or Google's AI Overviews describe your product wrongly: old prices, missing features, the wrong audience.
- A landing page is about to launch or be redesigned and you want a check before it ships.
- Someone asks "is this page ready for AI search?" and you need a plain answer with fixes.

## Don't use this for

- Writing the page or filling empty sections → `landing-page-writer`.
- A deep review of one page against one search query, with a full content gap check against the ranking pages → `on-page-seo-review`.
- Rewriting passages so AI engines can quote them → `ai-citable-pages`.
- Site-wide crawling, rendering, indexing or speed problems → `technical-seo-audit`.
- Setting up robots.txt and AI crawler access for the whole site → `ai-agent-readiness`.
- Writing the structured data itself → `schema-markup`.

## What you need

### Required

- The landing page URL, or its full HTML if it isn't live yet.
- What the product is and who it's for, in one sentence from the owner. The audit checks whether the page says the same thing.
- The page's one main action (start a trial, book a demo, buy, get a quote).
- The target market: country and language.

### Helpful

- The search the page should rank for. If the owner doesn't know, take the query with the most impressions for this URL in Search Console and confirm it.
- Search Console data for the URL: queries, clicks, impressions, CTR and average position for the last 3 months.
- Conversion data: visits and sign-ups for the page, ideally split by mobile and desktop.
- The 2 or 3 competitors buyers compare it with.
- Current prices and plan names, so price checks use facts, not the page's own claims.
- Field speed data from PageSpeed Insights or the Chrome UX Report.

### No tools?

All of this works with a browser. Open the page at phone width and at desktop width. Open view-source:URL (or `curl -s URL`) to see the raw HTML a crawler gets before any JavaScript runs. Read robots.txt at the site root. Run the URL through Google's Rich Results Test for structured data and PageSpeed Insights for speed. Ask ChatGPT, Perplexity and Google the AI questions in step 13 in a private window. Anything you couldn't see is "not checked", never guessed.

## Ground rules

- One page, one product, one main action. If the page sells two products to two audiences, that is the first finding.
- Score each section twice: once for the buyer (does it help a person decide?) and once for Google and AI (can a machine read it, trust it and quote it?). Use `Pass`, `Partial`, `Fail` or `Missing` for each. No points, no percentages.
- A section the page doesn't need is `Not needed`, not `Missing`. A one-price tool doesn't need a three-tier pricing table; a service with custom quotes may not show prices, but it should say how pricing works.
- Raw HTML first. Google runs JavaScript, but most AI crawlers (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot) read only the HTML the server sends. Text that appears only after scripts run, inside images, or behind tabs that load on click is invisible to them.
- Facts must agree everywhere. The product name, one-line description, prices, plan names and free trial terms should match across the page, its title, its structured data and the pricing page. AI answers repeat whichever version they find.
- Speed and trust help both readers. Don't file them as "for Google only": a slow page loses buyers before it loses rankings.
- Write fixes in the site's voice, using only facts you have. If a fix needs a price, a number or a claim you don't have, use a placeholder like `[confirm: starting price]` and say who must fill it in.
- No FAQ rich result promises, keyword density targets or word counts. Google no longer shows FAQ rich results in search; an FAQ is still worth having for buyers and for AI answers.

## Steps

1. **Confirm the page can be found at all.**
   - Status 200, no redirect chain, no `noindex` in the robots meta tag or the `X-Robots-Tag` header, and a self-referencing canonical (or a deliberate one).
   - robots.txt doesn't block the URL for Googlebot or Bingbot (Bing's index feeds Copilot and other AI answers).
   - robots.txt doesn't block the AI search crawlers the owner wants to appear in: OAI-SearchBot (ChatGPT search), PerplexityBot, Claude-SearchBot. Blocking GPTBot or ClaudeBot only opts out of model training; note it, but it's the owner's choice.
   - Any of these failing is `Fix now`. Report it first; the rest of the audit still runs, but nothing else matters until this is fixed.
2. **Read the raw HTML.**
   - Fetch the page without JavaScript (view-source or curl). Check that the headline, the subheadline, the feature names, the prices and the FAQ answers are all in it as text.
   - Anything that only appears after scripts run is `Fail` for Google and AI on every section it affects.
3. **Check the search snippet.**
   - Title: says what the product is and who it's for, uses the main search in natural form near the start, and matches the headline's promise. Brand once, at the end.
   - Meta description: one specific sentence on what the buyer gets, plus the main proof or offer.
   - URL: short and readable, with the main term (`/invoicing-software`, not `/product-v2`).
   - If a target search is known, look at what ranks for it. If the top results are a different kind of page (lists, guides, comparison pages), say so and route to `search-intent-match`: no section fix makes a landing page rank for a list query.
4. **Section 1: the headline.**
   - Buyer: a stranger gets what it is and who it's for in 5 seconds, from the headline and subheadline alone, at phone width. Clever slogans that need the second paragraph to make sense are `Fail`.
   - Google + AI: one plain sentence in the H1 or right under it that defines the product in "X for Y" form ("Invoicing software for freelancers"). This is the sentence AI answers lift when someone asks "what is <product>?". It matches the owner's one-sentence description.
5. **Section 2: the main button.**
   - Buyer: one main action in the first screen, the same action repeated further down, and a risk remover next to it ("No card needed", "Cancel any time"). Competing buttons of equal weight are `Partial`.
   - Google + AI: the offer is stated in text near the button: free trial length, free plan, card or no card, demo or self-serve. AI answers get asked "does <product> have a free trial?" and quote this.
6. **Section 3: the product shot.**
   - Buyer: the real product is visible (a screenshot or a short video), not an abstract illustration or stock photo.
   - Google + AI: the image is an `<img>` with alt text that names the product and what the screen shows, and a caption or nearby sentence says the same. The main image isn't `loading="lazy"` and has a width and height set.
7. **Section 4: benefits and features.**
   - Buyer: about three benefits written as outcomes ("Get paid 2x faster"), then the features behind them. A wall of feature names with no outcome is `Partial`.
   - Google + AI: every feature name is written in HTML text, ideally as a heading or list item. Features that live only in images, icons or animated demos are `Fail`: crawlers can't read them, and AI answers to "does <product> do X?" will say no or guess.
8. **Section 5: proof.**
   - Buyer: testimonials with a real name, role, photo and a number ("+31% paid on time"), from customers who look like the buyer. Logos alone are `Partial`.
   - Google + AI: the proof is in text, not baked into images. The page links to the product's review profiles (G2, Capterra, Trustpilot, app stores) where they exist: AI answers often lean on third-party reviews more than on the brand's own page. Don't add review markup to testimonials about your own company: Google doesn't show stars for reviews a business publishes about itself.
9. **Section 6: why you, not them.**
   - Buyer: the page answers "why this and not the obvious alternative?", in a comparison table, a short "vs" section, or a "built for" statement. Buyers make this comparison anyway.
   - Google + AI: the comparison is an HTML table or list with honest rows (including what the product doesn't do), and the biggest competitors each get a dedicated "<product> vs <competitor>" page linked from here. AI answers to "X vs Y" questions pull from comparison pages and review sites, so a fair table gives them something accurate to use. If the vs pages don't exist, route to `comparison-page-writer`.
10. **Section 7: pricing.**
    - Buyer: the price, or at least a starting price, is on the page or one click away, with what's included. "Contact us" for everything on a self-serve product is `Fail`.
    - Google + AI: prices are in text with a currency, plan names match the pricing page, and the page says how billing works (monthly, yearly, per seat). If prices aren't on the site, AI answers to "how much is <product>?" quote old or third-party numbers.
11. **Section 8: questions and objections.**
    - Buyer: the FAQ covers the real reasons people don't sign up (setup time, switching, security, contracts, support), not "What is <product>?" filler.
    - Google + AI: each question is a heading, written the way people ask it, with a 2 to 4 sentence answer that makes sense on its own and states facts (numbers, names, limits). Answers hidden behind JavaScript accordions that load on click are `Fail`; native `<details>` elements are fine.
12. **Section 9: the footer and trust.**
    - Buyer: a way to reach a real human (contact, support, chat), plus about, privacy, terms and security pages linked.
    - Google + AI: the company name, about page and contact details show a real business behind the product, and they match the Organization structured data. Its `sameAs` links point to the brand's real profiles (LinkedIn, X, GitHub, review sites).
13. **Ask the AI engines.** (Optional but recommended.)
    - In a private window, ask ChatGPT (with search on), Perplexity and Google: "What is <product>?", "How much does <product> cost?", "Does <product> have a free trial?" and "<product> vs <main competitor>".
    - Note what each answer gets wrong or leaves out, and which sources it cites. Every wrong answer points back to a section above: missing text, a fact that differs between pages, or a third-party page with old facts.
    - AI answers change between runs and between users. Treat this as a spot check: report what you saw, with the date, and don't call one answer a ranking.
14. **Behind the scenes.**
    - Speed: field data (PageSpeed Insights or Chrome UX Report) at the 75th percentile, mobile first. LCP 2.5 s or less, INP 200 ms or less, CLS 0.1 or less. Say whether it's URL-level or site-level data. Lab-only scores are low-confidence. A slow page is `Fix next` for both readers.
    - Structured data: Organization (on this page or the homepage), plus SoftwareApplication for software or Product or Service for other offers, with name, description and offers matching the visible page. Values that disagree with the page are `Fix now`. Rich results for software need ratings or reviews, so don't promise stars.
    - Mobile: no sideways scrolling, readable text, tap targets that work, no popup covering the page right after arriving from search.
    - Internal links: the homepage, navigation and related blog posts link to this page with descriptive anchor text. A landing page nothing links to rarely ranks; propose 3 source pages and their anchor text.
15. **Write the scorecard and the fixes.**
    - Fill in the scorecard: one row per section, a score for each reader, and one line on the main problem.
    - Then the fixes, ordered by priority: `Fix now` (stops the page being found or misstates facts), `Fix next` (costs sign-ups or AI mentions), `Worth doing`, `Leave it`.
    - Each fix: section, reader, Before (exact current text, or "missing"), After (exact replacement), and why, in one plain sentence. Keep the main list to about 12 fixes.

## What to hand back

Fill in this template. Quote Before text exactly as it appears on the page.

```markdown
# Landing page audit: <URL> (<country, language>, <date>)

**What I found:** <one plain-English sentence>
**Biggest problem for buyers:** <one sentence>
**Biggest problem for Google and AI:** <one sentence>
**Fix first:** <one sentence>

## Can it be found?
- Status <code> · indexable yes / no · canonical self / <URL>
- robots.txt: Googlebot <ok / blocked> · Bingbot <ok / blocked> · OAI-SearchBot <ok / blocked> · PerplexityBot <ok / blocked> · Claude-SearchBot <ok / blocked>
- Raw HTML: headline <yes / no> · features <yes / no> · prices <yes / no> · FAQ answers <yes / no>

## Scorecard

| # | Section | Buyer | Google + AI | Main problem |
|---|---|---|---|---|
| 1 | Headline | Pass / Partial / Fail / Missing | ... | <one line> |
| 2 | Main button | ... | ... | ... |
| 3 | Product shot | ... | ... | ... |
| 4 | Benefits and features | ... | ... | ... |
| 5 | Proof | ... | ... | ... |
| 6 | Why you, not them | ... | ... | ... |
| 7 | Pricing | ... | ... | ... |
| 8 | Questions | ... | ... | ... |
| 9 | Footer and trust | ... | ... | ... |
| – | Search snippet (title, meta, URL) | ... | ... | ... |
| – | Speed, mobile, structured data, internal links | ... | ... | ... |

## Fixes

### 1. <Section> · <Buyer / Google + AI / both> · `Fix now`
- Before → After: "<exact current text or 'missing'>" → "<exact replacement>"
- Why: <plain-English reason tied to what you saw>

### 2. ...

## What AI says about the product (<date>)
- "<question>" · <engine>: <what it said, what's wrong, which sources it cited>

## Leave it
- <thing that looks wrong>: <why it isn't worth changing>

## What I could not check
- <item>: <what would verify it>
```

## Stop and flag if

- The page is noindexed, canonicalised elsewhere, redirected or returning an error. Report that first and route to `technical-seo-audit`.
- The owner's one-sentence description and the page disagree about what the product is or who it's for. That's the main finding; don't polish sections of a page that sells the wrong thing.
- The top results for the target search are a different kind of page. Route to `search-intent-match` before any section fixes.
- A fix needs facts you don't have, or makes health, money or legal claims. Use placeholders and name who must confirm.
- The output contains generic advice ("improve your copy", "add more keywords"), a fix without exact Before text, or a promise of rankings or AI mentions. Rewrite it.
- You're asked to change the live page, robots.txt or the CMS. Draft the changes; change nothing without explicit permission for that change.

## Next step

- Empty or weak sections → `landing-page-writer` with the scorecard and the fixes list.
- Passages AI should quote but can't → `ai-citable-pages` with the sections scored `Fail` for Google + AI.
- Missing "vs" pages → `comparison-page-writer` for each main competitor.
- AI answers repeat wrong facts from other sites → `ai-brand-facts` to find and correct the sources.
- Structured data missing or wrong → `schema-markup` with the facts from the page.
- Before shipping the fixes → `seo-change-monitor` to snapshot the page and compare 28 days after Google recrawls it.

---
Part of the free RomeoSEO skill library: https://romeoseo.com/skills
