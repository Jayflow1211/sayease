# SayEase Privacy Policy

Last updated: December 15, 2026

The current policy for the Windows desktop app and the Chrome extension is published at [https://sayease.work/privacy](https://sayease.work/privacy). This note is the Chrome extension summary.

SayEase is a Chrome extension that turns your speech into text in the text box you are typing in. A separate Windows desktop app is also available.

## What the extension handles

- **Your voice, only while you record.** Recording starts when you tap the SayEase microphone or Start Recording in the side panel, and stops when you stop it, or after 3 minutes. SayEase does not record in the background.
- **Transcripts.** The text is typed into the text box you chose and shown in the side panel. The 30 most recent transcripts are kept in Chrome's local extension storage on your computer.
- **Sites you switch off.** If you turn SayEase off for a site, that site's hostname is stored in Chrome's local extension storage.

## Where data goes

- **Recordings.** Each recording is sent once, over HTTPS, to the SayEase server, which forwards it to Groq's speech-to-text API and returns the text. Groq's handling of that request is covered by the [Groq Privacy Policy](https://groq.com/privacy-policy/). The SayEase server does not save the audio or the transcript, does not write them to logs, and does not use them to train AI models.
- **Usage counts.** The SayEase server stores your install ID, how many seconds you have recorded, and your usage tier. To limit abuse of free minutes, it also stores a daily count of free seconds per network, keyed by a one-way hash of your IP address. The raw IP address is not stored.
- **Payments.** Paid plans are processed by Paddle.com, the Merchant of Record. The extension does not collect or store your card number.
- The extension does not read, collect, or send the content of the web pages you visit. It looks at which text box is focused so it can place the microphone and type the transcript, and at the current site's hostname so the side panel can offer a per-site switch.

## What SayEase does not do

- It does not sell your data or use it for advertising.
- It does not use your data for profiling, creditworthiness, or lending.
- It does not use your data for any purpose other than turning speech into text, managing usage limits, and verifying paid access.

## Your control

- Uninstalling the extension deletes the install ID, saved transcripts, and site settings from that browser profile.
- To ask for deletion of the server-side usage or license record, email support@sayease.work.
- You can revoke the microphone permission in Chrome under Settings > Privacy and security > Site settings > Microphone.

## Contact

Questions about this policy: support@sayease.work
