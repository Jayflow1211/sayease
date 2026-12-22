# SayEase vs Typeless dictation comparison

Date of this review: 21 December 2026  
Source file: `sayease-vs-typeless.txt`

## How this test was run

The **original** blocks are the reading material. The speaker read that material aloud, saved the recording, and played the same audio into each dictation app. Each app’s output is stored under that passage.

This review scores what the apps wrote. It does not re-run the audio.

## What this test can and cannot show

| Item | Status |
| --- | --- |
| Passages | 2 short English paragraphs |
| Audio | Same recording played into both apps |
| Accuracy, names, numbers, meaning | Scored from the written output |
| Polish, punctuation, paragraphing | Scored from the written output |
| Context and domain terms | Scored from the written output |
| Speed / time-to-text | **Not recorded** in the source file |
| Live microphone, accents, noise, long sessions | **Not in this test** |

Speed is left unscored. A later run should record start time, first-text time, and finish time for each app.

## Scoreboard

Scale: **10** means the output is safe to paste as-is. **1** means the output changes facts a reader would trust.

| Dimension | SayEase | Typeless | Why the scores differ |
| --- | ---: | ---: | --- |
| Accuracy | 3.0 | 7.5 | Both missed the name **Kourosh** and turned **16k** into **6k**. SayEase also broke several later facts. |
| Context-awareness | 3.0 | 7.0 | Typeless kept **he**, **Search Console**, and **clicks**. SayEase switched to **it / we** and replaced domain terms. |
| Polish | 4.0 | 8.5 | Typeless added currency, thousands separators, and paragraph breaks. SayEase left raw ASR spacing. |
| Number safety | 2.0 | 6.0 | Typeless kept `$12,000 a month`, `25,000 to 30,000`, and `240,000 clicks`. SayEase lost `$`, `a month`, and turned clicks into keywords. |
| Completeness | 4.5 | 9.0 | Typeless kept both passages. SayEase passage 2 dropped **since January** and **tripled**, and rewrote that sentence. |
| Speed | — | — | Not measured. |
| **Overall for this test** | **3.5** | **7.5** | Typeless is the safer paste. SayEase needs a correction pass before the text can be trusted. |

## Verdict

On these two passages, **Typeless is the better dictation result**. It still made two serious mistakes: the speaker’s name and the **16k** figure. After those two errors, the rest of the text stays close to the reading material and is formatted for reading.

**SayEase kept the general topic**, then changed names, numbers, and one whole sentence. Passage 2 is the weaker result: **Search Console** became **search council**, **240,000 clicks** became **240 keywords**, and **Voicey search traffic tripled** became **avoids a search traffic treatment**.

## Passage 1

### Reading material

The method has three steps. First, give the agent real inputs: keyword and difficulty data from an API such as DataForSEO, the product and website, the actual customer, Google Search Console, and conversion metrics. Second, run a loop of research, writing, audit, and improvement. Content is not limited to blog posts. Third, stay consistent for at least three months, and preferably six, because SEO does not go viral. A new site also needs backlinks, starting with directories such as Product Hunt. He recommends doing solid SEO before chasing citations in ChatGPT.

### SayEase output

The method has three steps. First, give the agent real inputs, keywords, and difficulties that are from an API such as Dataport SEO: the product and website, the actual customer, the Google Search Console, and the conversion metrics. Second, run a loop of research, writing, audit, and improvement. Content is not limited to blog posts. Third, stay consistent for at least three months, and preferably six, because SEO does not go viral. A new site also needs backlinks, starting with directories such as Product Hunt. He recommends doing solid SEO before chasing SetaIshus in Charged PD.

### Typeless output

The method has three steps:

1. Give the agent real inputs: keywords and difficulty data from an API such as DataForSEO, the product and website, the actual customer, Google Search Console, and conversion metrics.
2. Run a loop of research, writing, audit, and improvement. Content is not limited to blog posts.
3. Stay consistent for at least 3 months, and preferably 6, because SEO does not go viral. A new site also needs backlinks, starting with directories such as Product Hunt.

He recommends doing solid SEO before chasing citations in ChatGPT.

### Reading material

> Kourosh, a product manager who builds apps on the side, says he grows products with SEO rather than TikTok, slideshows, or influencers. He says his two apps are around 16k MRR, and the dictation app Voicey is around $12,000 a month in the video title and description. Those figures are his claims in the interview. They were not independently checked here.

### SayEase output

> Rush, a product manager who builds apps on the site, has grown products with SEO rather than TikTok, Slashers, or influencers. He said his two apps are around 6 kmm and the dictation app Voicy is around 12 000 in the video titles and descriptions. Those figures are his claims in the interview. They were not independently checked.

### Typeless output

> Rush, a product manager who builds apps on the side, says he grows products with SEO rather than TikTok, hashtags, or influencers.
>
> He said his two apps are around $6K MRR, and the dictation app Voicy is around $12,000 a month in the video titles and descriptions. Those figures are his claims in the interview; they were not independently checked here.

### Passage 1 mistakes

| Original | SayEase | Typeless | Severity |
| --- | --- | --- | --- |
| Kourosh | Rush | Rush | High. The person’s name is wrong in both apps. |
| on the side | on the site | on the side | Medium for SayEase. The meaning changes from “spare time” to “website”. |
| says he grows | has grown | says he grows | Low. Tense change. |
| slideshows | Slashers | hashtags | High. Both apps missed the word. SayEase’s replacement is farther from the source. |
| 16k MRR | 6 kmm | $6K MRR | High. Both dropped the leading **1**. SayEase also lost **MRR**. |
| Voicey | Voicy | Voicy | Low. Spelling only. |
| $12,000 a month | 12 000 | $12,000 a month | High for SayEase. The amount and the monthly unit are gone. |
| title and description | titles and descriptions | titles and descriptions | Low. |
| checked here | checked | checked here | Low for SayEase. |

### Passage 1 scores

| Dimension | SayEase | Typeless |
| --- | ---: | ---: |
| Accuracy | 4.0 | 7.0 |
| Context-awareness | 4.5 | 7.5 |
| Polish | 4.0 | 8.5 |
| Completeness | 7.0 | 9.0 |

## Passage 2

### Reading material

> He did SEO by hand for about a year on Voicey. After the product reached roughly 5k to 6k MRR, he stopped having time for manual work, tried AI SEO products, and then automated the process. He says that since January he has not written a blog post or done keyword research by hand, that Voicey search traffic tripled, and that the site gets about 25,000 to 30,000 visitors a month from that system. On screen he points to Search Console figures of about 240,000 clicks and 36.7 million impressions.

### SayEase output

> It did SEO by hand for about a year on Voicy. After the product reached roughly 5 k to 6 k MRR, it stopped handling many tasks manually, tried AI SEO products, and then automated the process. It says that it seems generally it has not written a blog post or done keyword research by hand that avoids a search traffic treatment, and that the site gets about 25 000 to 30 000 visitors from that system. On screen, we point to a search council figure of about 240 keywords and 36.7 million impressions.

### Typeless output

> He did SEO by hand for about a year on Voicy. After the product reached roughly $5,000 to $6,000 MRR, he stopped having time for manual work, tried AI SEO products, and then automated the process.
>
> He says that since January, he has not written a blog post or done keyword research by hand, that Voicy's search traffic tripled, and that the site gets about 25,000 to 30,000 visitors a month from that system. On screen, he points to Search Console figures of about 240,000 clicks and 36.7 million impressions.

### Passage 2 mistakes

| Original | SayEase | Typeless | Severity |
| --- | --- | --- | --- |
| He | It | He | High for SayEase. The speaker disappears. |
| Voicey | Voicy | Voicy | Low. |
| 5k to 6k MRR | 5 k to 6 k MRR | $5,000 to $6,000 MRR | Low. Both kept the range. Typeless formatted it. |
| stopped having time for manual work | stopped handling many tasks manually | stopped having time for manual work | Medium for SayEase. The reason changed. |
| since January | it seems generally | since January | High for SayEase. The time marker is gone. |
| Voicey search traffic tripled | avoids a search traffic treatment | Voicy's search traffic tripled | High for SayEase. This clause was replaced. |
| visitors a month | visitors | visitors a month | Medium for SayEase. The monthly unit is gone. |
| he points | we point | he points | Medium for SayEase. |
| Search Console | search council | Search Console | High for SayEase. The product name is wrong. |
| 240,000 clicks | 240 keywords | 240,000 clicks | High for SayEase. Both the number and the unit changed. |
| 36.7 million impressions | 36.7 million impressions | 36.7 million impressions | None. Both kept this figure. |

### Passage 2 scores

| Dimension | SayEase | Typeless |
| --- | ---: | ---: |
| Accuracy | 2.0 | 8.5 |
| Context-awareness | 2.0 | 8.0 |
| Polish | 3.5 | 8.5 |
| Completeness | 2.5 | 9.5 |

## What each app did well

### SayEase

- Passage 1 still follows the same topic: SEO, TikTok, influencers, two apps, interview claims.
- Passage 1 kept the closing claim sentence almost intact.
- Passage 2 kept **AI SEO products**, **automated the process**, **25,000 to 30,000**, and **36.7 million impressions**.

### Typeless

- Kept **on the side**, **slideshows** missed but the rest of that list stayed readable.
- Kept **$12,000 a month**, **since January**, **tripled**, **a month**, **Search Console**, and **240,000 clicks**.
- Formatted money and large numbers so the paragraph is easier to scan.
- Split long speech into paragraphs.

## What needs work

### SayEase — fix first

1. **Names.** `Kourosh` became `Rush`. A personal dictionary or name hint should protect this.
2. **Numbers.** `16k MRR` became `6 kmm`. `240,000 clicks` became `240 keywords`. `$12,000 a month` became `12 000`.
3. **Domain terms.** `slideshows` became `Slashers`. `Search Console` became `search council`.
4. **Speaker tracking.** Passage 2 changed **He** to **It** and **we**.
5. **Sentence rewrite.** `since January … search traffic tripled` became `it seems generally … avoids a search traffic treatment`. That is a meaning change, and a reader cannot recover the original claim from the output.
6. **Polish.** Numbers stayed as `6 kmm`, `12 000`, and `5 k to 6 k`. Currency and thousands separators would make the text usable.

### Typeless — fix first

1. **Names.** `Kourosh` became `Rush`, same as SayEase.
2. **The 16k figure.** `16k MRR` became `$6K MRR`. The polish makes the wrong number look official.
3. **slideshows.** Became `hashtags`.
4. **Minor polish drift.** `title and description` became plural. That is harmless.

## Scoring notes

- A wrong name or a wrong headline number costs more than a plural or a comma.
- A rewritten clause costs more than a spelling variant such as `Voicey` / `Voicy`.
- Polish raises the score only when the facts stay intact. Typeless formatting `$6K MRR` is clean and still wrong.
- These scores cover two playback passages only. They are a reading of this file, and they are a full product ranking.

## Suggested next recordings

To make the next comparison stronger, add:

1. Time from audio start to final text, for both apps.
2. One passage with the speaker’s own name and product names.
3. One passage with prices, dates, and percentages.
4. One live-microphone take, in addition to the played recording.
5. The same passage after adding `Kourosh`, `Voicey`, and `Search Console` to each app’s dictionary, if the app has one.
