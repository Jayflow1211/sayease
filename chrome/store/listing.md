# SayEase: Chrome Web Store submission text (Unlisted Beta)

Copy each block into the matching field of the Chrome Web Store Developer Dashboard.

- Contact email: support@sayease.work
- Privacy policy: https://gist.github.com/Jayflow1211/92a0f569f464f60836f8415a4b46e81b
- Server host: sayease-api.sayease-jxs.workers.dev

## Package

- File: `release/sayease-<version>.zip`, built with `npm run package` (needs `config.release.json` filled in)
- Name (from the manifest): SayEase
- Summary (from the manifest, 132 characters max): Tap the mic next to web text boxes, speak, tap again. Your words are typed right in. 30 free minutes, no sign-up.

## Store listing tab

**Description**

```text
SayEase lets you speak instead of type in standard text boxes across the web.

How it works
1. Click into a text box. A small green dot appears to its left.
2. Hover the dot. A microphone appears.
3. Tap the microphone and speak. It turns red while it listens.
4. Tap again. The microphone turns grey for a moment, then your words appear where your cursor is, with punctuation.
5. To open settings on the page, keep the pointer on the microphone for about 5 seconds (after you hover the dot). Tap the settings gear that appears to open the side panel—same as clicking the toolbar icon.

Built for people who find typing slow
- Tap to start and tap to stop. No holding keys down, and long pauses don't cut you off.
- Text goes in at your cursor and never replaces what you already wrote.
- Works in standard web text boxes and search boxes: search bars, forms, comment boxes, and simple chat boxes.

Free beta, no sign-up
Install it and start talking. You get 30 free minutes of dictation during this beta, with no account and no API key. Click the SayEase icon—or the settings gear on the microphone after a 5-second hover—to open the side panel to see remaining minutes, toggle SayEase on/off for the current site, or record directly from the panel.

Privacy
Audio is sent to the SayEase server only while you record, transcribed by Groq's Whisper, and not stored. Transcripts stay on your computer. No analytics, no ads.

Limits
- Up to 60 seconds per recording.
- Rich text editors, such as the Gmail message body, Google Docs, or Notion, are not supported yet.
- Needs an internet connection.
```

- Category: Productivity > Tools
- Language: English
- Store icon (128x128): `static/icons/icon128.png`
- Screenshots (1280x800): `store/screenshot-1-open.png`, `store/screenshot-2-recording.png`, `store/screenshot-3-written.png`, `store/screenshot-4-panel.png`
- Small promo tile (440x280): `store/promo-small-440x280.png`
- Official URL / homepage: leave empty
- Support URL: leave empty, or `https://github.com/Jayflow1211/sayease/issues`

## Privacy tab

**Single purpose**

```text
SayEase types what you say into the web text box you are using: tap the microphone next to the text box, speak, tap again, and the transcript is inserted at the cursor.
```

**Permission justifications**

| Permission | Justification |
|---|---|
| `storage` | Saves a random install ID, usage tier, the sites where the user turned SayEase off, and the 30 most recent transcripts in local extension storage on the user's computer. |
| `offscreen` | Records microphone audio in an extension-owned offscreen document after the user taps the microphone. This keeps the microphone away from the website, so websites never get audio access and the user grants the permission only once. |
| `sidePanel` | The toolbar icon and the on-page settings gear (shown after hovering the microphone for about 5 seconds) both open the same side panel: free minutes left, the on/off switch for the current site, recent transcripts, and a record button. |
| Host permission `https://sayease-api.sayease-jxs.workers.dev/*` | Sends the recording the user just made to the SayEase server, which transcribes it and counts the user's free minutes. This is the only server the extension talks to. |
| Content script on all sites (`<all_urls>`, `all_frames: true`) | Users dictate into text boxes on any website (including embedded frames), so the extension must be able to show its microphone next to whichever text box the user focuses and type the transcript into it. The script does not read, store, or send page content; it only reacts to the focused text field and reports the site name to the side panel's on/off switch. |

**Remote code**

```text
No, I am not using remote code.
```

**Data usage**: check these boxes

- Personal communications: the voice recording the user makes on purpose is sent to the SayEase server and Groq to be transcribed. It is not stored.

Leave every other category unchecked. This Unlisted beta has no in-app purchases and does not collect payment details. Tick all three certifications:

- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL**: https://gist.github.com/Jayflow1211/92a0f569f464f60836f8415a4b46e81b

## Distribution tab

- Payments: leave unchecked (free Unlisted beta, no in-app purchases).
- Visibility: **Unlisted**
- Regions: all regions

## Test instructions tab

```text
This is a free Unlisted beta with no sign-up and no in-app purchases. Every install gets 30 free minutes.

1. After installing, a "Microphone" setup page opens. Click "Allow microphone" and grant permission.
2. Open any page with a standard text box, for example https://www.bing.com.
3. Click into the search box. A small green dot appears to its left. Hover the dot, tap the microphone, say a short sentence, and tap again to stop. The transcribed text appears in the box.
4. Open the side panel by clicking the SayEase toolbar icon (or hovering the microphone for about 5 seconds and clicking the settings gear).
5. The side panel shows remaining free minutes, an on/off toggle for the current site, recent transcripts, and a Start Recording button.

Note: Complex custom/rich-text editors such as Google Docs, Notion, and the Gmail compose body are not supported in this beta.
```
