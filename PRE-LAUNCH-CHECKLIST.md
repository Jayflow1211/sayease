# SayEase Pre-Launch Checklist (Master Go-Live Gate)

> Single source of truth for every critical action required before opening **SayEase** (Desktop + Chrome Extension + Paid Billing) to public users. Review every **P0 Blocker** before launching publicly.

---

## 1. Authentication & Security (P0)

- [x] **Publish Google OAuth App to Production** *(Critical — otherwise strangers get `403: access_denied`)*
  - Confirmed 2026-12-14 on project `quiet-platform-401514`: Publishing status **In production**, user type **External**. The desktop client is `SayEase Desktop` (`317632331992-4v1ud29pn7f65b0vlf5nvvbhf2ar0l28`).
  - Because SayEase only requests non-sensitive scopes (`openid email profile`), no lengthy security review is needed.
- [ ] **Complete Google OAuth Branding**
  - Saved 2026-12-14: app domain `https://sayease.work`, privacy `https://sayease.work/privacy`, terms `https://sayease.work/terms`, authorized domain `sayease.work`.
  - Branding verification is still pending. The updated privacy page is live at `https://sayease.work/privacy`.
  - [ ] **Check Google branding verification** — Open [Branding](https://console.cloud.google.com/auth/branding?project=quiet-platform-401514). If the issues are still open after Search Console verification has been in place for 24 hours, choose **I have fixed the issues** and resubmit. After approval, click **Publish** within 7 days.
- [x] **Rotate Exposed Google OAuth Client Secret** *(if the secret previously pasted in `wrangler.toml` was ever pushed/shared)*
  - Confirmed 2026-12-16: the Google OAuth client secret was reset and the live Worker was updated with `npx wrangler secret put GOOGLE_CLIENT_SECRET`.
- [x] **Audit Local & Repo Secrets**
  - Confirmed 2026-12-16: `.gitignore` excludes `site/downloads/`, `desktop/bin/`, `desktop/models/`, `desktop/release/`, `desktop/sayease.log`, and `.dev.vars`. No API keys, tokens, or secrets are committed in `git log` or `wrangler.toml`. Paddle keys in local `mcp.json` were checked.

---

## 2. Payments & Billing — Paddle Live Go-Live (P0 before charging)

- [x] **Confirm Production Worker Secrets** (from `server/`):
  - Confirmed 2026-12-15: `PADDLE_API_KEY` and `PADDLE_WEBHOOK_SECRET` are set on the live Worker. Do not delete or recreate the live notification destination `ntfset_01m8p10qya5qrdtn5x89v8cj5f`.
- [ ] **Complete Paddle Business Verification**
  - Still `pending`. Open [Paddle](https://vendors.paddle.com/), then **Get started → Verify your account**. An account administrator has to finish this. Status is `completed` only when the onboarding verification says so. What Paddle checks: [Business identification](https://www.paddle.com/help/start/account-verification/what-is-business-verification).
- [ ] **Website Approval & Default Payment Link**
  - [x] `sayease.work` and `sayease.pages.dev` are Checkout approved (2026-12-14).
  - [ ] Hosted checkout access is still in progress. Paddle replied 2026-12-15 that `327411586@qq.com` was not on the account. That address is now a verified team member, and the same ticket was updated. Do not open a second ticket. After access is granted, set the default payment link to `https://sayease.work/checkout` under [Hosted checkouts](https://vendors.paddle.com/settings/hosted-checkouts). Do not use `/app`; that page does not open checkout.
- [x] **Payout Bank Details**
  - Confirmed 2026-12-16: the payout bank account is saved under **Business account → Payouts → Payout settings**.
- [x] **End-to-End Live Smoke Test** (after verification + domain approval)
  - [x] One live cancellation and one live refund were completed on 2026-12-15. Both revoked Pro through the webhook.
  - SayEase does not offer refunds. The user-facing action is cancel-at-period-end, tracked in section 8.
  - [x] Confirmed 2026-12-16: live `GET https://api.paddle.com/ips` (`request_id` `cda8b1ab-f43f-4d10-bf94-faed90b68aab`) returns `34.237.3.244/32`, `34.195.105.136/32`, `34.232.58.13/32`, `35.155.119.135/32`, `34.212.5.7/32`, `52.11.166.252/32`. Production webhooks (`PADDLE_ENV=production`) allow only `CF-Connecting-IP` values inside that list. The Worker fetches the list; it does not store a separate copy.
- [ ] **Cross-Platform Account Entitlements** *(when launching paid Desktop Pro)*
  - Add `users` table in Cloudflare D1 linking `google_sub` / `email` ↔ `install_id` ↔ Paddle `customer_id` / `subscription_id` so one Pro subscription unlocks Chrome + Windows + macOS + future Mobile.

---

## 3. Desktop App Release & Distribution (Windows & macOS)

### Windows (`x64`)
- [x] **Thin Installer (< 15 MB)** — `SayEase-Setup-0.1.0.exe` (`10.27 MB`, NSIS LZMA, zero UAC prompt, installs to `%LOCALAPPDATA%\SayEase`).
- [x] **End-to-End Flow Verified** — Google Sign-In, Light/Dark Theme, Mic Check, Right Alt Key Check, Slack/Gmail Playground, Transactional Clipboard Paste.
- [ ] **Windows Code Signing (Authenticode / EV or Trusted Signing)** *(P1 — removes Windows SmartScreen "Unknown publisher" warning)*
  - Recommended lowest-cost option for indie founders: **Azure Trusted Signing** (~$9.99/mo) or DigiCert/Sectigo OV cert.
- [x] **Single-Instance Lock** — Named Windows mutex (`Local\SayEaseDesktopSingleInstance`) prevents duplicate tray instances.
- [x] **Start on Windows Login Toggle** — 1-click toggle in Settings (`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`).
- [x] **Main Dashboard Window** — Left sidebar (`History / Dictionary / Settings`) with local recent dictation history, word/time-saved stats, and 1-click Copy.
- [ ] **Auto-Updater** *(P1 before scaling)* — Wire signed auto-updates (MyGo updater + Cloudflare R2 release manifest).
- [ ] **App Icon (`.ico`) Embedded in `SayEase.exe` & Installer** *(P1)*
  - Replace the default generic window/exe icon with the branded SayEase teal waveform icon.

### macOS (`arm64` Apple Silicon — Phase 4)
- Build and test path from a Windows PC: [MAC-CLOUD-AGENT-PLAYBOOK.md](MAC-CLOUD-AGENT-PLAYBOOK.md)
- [ ] **Apple Developer Program ($99/year)**
  - Obtain `Developer ID Application` certificate for direct `.dmg` distribution (recall: Mac App Store Sandbox prohibits global `Right Option` hooks & auto-paste, so direct `.dmg` + Notarization is the industry standard).
- [ ] **macOS Native Adapters**
  - Implement `holdkey_darwin.go` (`CGEventTap`), `paste_darwin.go` (`org.nspasteboard.TransientType` + `CGEventPost Cmd+V`), `NSPanel` fullscreen overlay, and Mic + Accessibility onboarding cards.
- [ ] **Sign, Notarize & Staple `.dmg`**
  - Sign `SayEase.app` + bundled `.dylib`s with Hardened Runtime, notarize via `xcrun notarytool`, staple ticket, and publish via GitHub Actions `macos-14` runner.

---

## 4. Speech & AI Pipeline Readiness (P0/P1)

- [x] **Hybrid Switchable Router (`core/pipeline.go`)** — `cloud_first` (Groq Whisper + LLM smart formatting) with silent offline local fallback (`sherpa-onnx`), hidden from consumer UI.
- [x] **Language & Email Formatting Fix** — `X-SayEase-Language` forwarded to Whisper; LLM prompt enforces self-correction & multi-paragraph email formatting.
- [ ] **Groq Production Quota & Billing Guardrails** *(P0 before public launch)*
  - Checked 2026-12-12 at [Billing → Plans](https://console.groq.com/settings/billing/plans): the current plan is **Free**. The **Developer** upgrade was temporarily unavailable ("due to high demand"). Open that page again before a public launch and upgrade only if the button is there. Do not keep retrying while it is absent. Current limits for this account are on [Limits](https://console.groq.com/settings/limits).
  - On the Free plan, `whisper-large-v3-turbo` is about **20 requests/minute** and **2,000 requests/day**. Launch traffic above that returns `429`.
  - Deliver those failures by email through `alerts@sayease.work`. Email Routing forwards that address to the private inbox. `OPS_ALERT_EMAIL` in `server/wrangler.toml` is `alerts@sayease.work`, not a secret and not `support@sayease.work`. The Worker sends from and to `alerts@sayease.work` when transcription, format, rewrite, or Paddle checkout fails, and on an unhandled 500. It does not fire when token use crosses a quota. Redeploy from `server/` after changing the address. `OPS_ALERT_WEBHOOK_URL` remains optional for a chat webhook.
- [ ] **Custom Model CDN (Cloudflare R2)** *(P1 — if bundling or offering optional offline packs)*
  - Host `.tar.zst` weights & Windows/Mac installers on Cloudflare R2 (`cdn.sayease.app`, zero egress fees) with SHA-256 checksums.

---

## 5. Website, Legal, Branding & Global Positioning (P0)

- [ ] **Custom Domain Setup** *(P0 for Paddle approval & US market trust)*
  - Bind custom domain (e.g., `sayease.app` / `sayease.work`) to Cloudflare Pages and update all links in `site/`, Google OAuth Branding, Chrome Web Store, and Paddle Website Approval.
  - Set up branded support email (e.g., `support@sayease.app` via Cloudflare Email Routing) to replace personal Gmail on public pages.
- [ ] **Reminder — after `sayease.work` is Active, do these steps in order**
  - `https://sayease.work`, `https://www.sayease.work`, `/privacy`, and `/terms` returned 200 on 2026-12-14. `support@sayease.work` forwards to Gmail. Paddle has already approved `sayease.pages.dev`. Keep that approval until `sayease.work` is approved.
  1. [x] `sayease.work` is Active, including `www.sayease.work`.
  2. [x] `sayease.work` and `sayease.pages.dev` are both **Checkout approved** and **Apple Pay approved** (confirmed 2026-12-14 at [Website approval](https://vendors.paddle.com/settings/website-approval)).
  3. [ ] **Waiting on Paddle access** — Emailed the Paddle team on 2026-12-14 requesting access. When they grant it, set **Default payment link** to `https://sayease.work/checkout` under [Hosted checkouts](https://vendors.paddle.com/settings/hosted-checkouts). Do not remove the `sayease.pages.dev` approval.
  4. [x] Google Auth Platform branding home, privacy, and terms URLs point at `https://sayease.work`. Verification of that branding is still pending.
- [ ] **Legal Pages Compliance Audit**
  - Verify `/terms`, `/privacy`, and `/refunds` all return `200 OK`, name **Paddle.com** as Merchant of Record, accurately describe **Zero Audio Retention** (Groq processing + no training), and reflect current free/paid limits.
  - Sync updated Chrome Privacy Policy Gist if Chrome Web Store still points to it.
- [ ] **Global-First / Zero Regional Footprint Check**
  - Audit all shipped UI copy, installer strings, error messages, and docs for 100% idiomatic US English, no Chinese comments/strings in binaries, and no region-specific mirrors.

---

## 6. Chrome Web Store & Go-To-Market (P1)

- [ ] **Chrome Extension Listing Update**
  - Upload latest `chrome/release/sayease-1.1.5.zip` (with white-bg green waveform pill, streamlined side panel, and `Get App` desktop funnel).
  - Switch visibility from **Unlisted** → **Public** once ready.
- [ ] **36s Facecam Demo Video (`chrome/store/sayease-demo-facecam-1080p.mp4`)**
  - Record live facecam walkthrough following `demo-recording-script.md`, upload to YouTube, and attach to Chrome Web Store Slot #1.
- [ ] **Waitlist & Beta Outreach**
  - Query D1 `waitlist` table (`SELECT email, os FROM waitlist`) and email Windows signups the live `https://sayease.pages.dev/app` download link.
  - Post launch threads on `r/SideProject`, `r/productivity`, `r/chrome_extensions`, X, and Product Hunt.

---

## 7. Future Roadmap Gates (Post-MVP)

- [ ] **P0 — Voice wake instead of the hotkey** — Say a wake phrase to start dictation instead of pressing `Right Alt`. Detection stays on device, and ambient audio is not streamed. A stop phrase or `Esc` ends the session. Keep the hotkey as a fallback until false triggers are acceptable, then make it optional in Settings. This is the highest-priority feature and comes before the items below.
- [ ] **P0 — Desktop subscribe and unsubscribe** *(blocks paid desktop scaling; plan in `desktop-marketing.md` §5)*
  - **Subscribe:** Settings → Account and the sidebar Upgrade start the same in-app checkout as onboarding (`POST /v1/checkout` → browser → poll until Pro). A Google account that is already Pro on the extension is Pro on desktop with no second charge.
  - **Unsubscribe:** Settings → Account → Manage subscription opens the Paddle Customer Portal. Cancel-at-period-end keeps Pro until the renewal date and the UI says `Pro until <date>`. An approved refund or cancel-now drops Pro on the next status refresh. Free minutes already used stay used.
  - Done when one desktop install completes a monthly subscribe and a period-end cancel that still shows Pro until the date already paid for.
- [ ] **Main Dashboard Window** — Left sidebar (`Home / History / Dictionary / Settings`) with 1-click copy of recent local dictation history.
- [x] **Subtle Start/Stop/Processing Audio Chimes** — Soft synthesized chimes for app ready, recording start, processing loop, and completion resolve (toggleable in Settings).
- [ ] **Phase B — Ask Anything (`Right Alt + Space`)** — Voice Q&A + voice commands on selected text.
- [ ] **Phase C — Instant Voice Translation (`Right Alt + Right Shift`)** — Speak in native language, insert directly in target language.
- [ ] **Phase D — Mobile Apps (iOS / Android)** — Cloud-backed dictation sharing the same Google account, Personal Dictionary, and Paddle Pro subscription.

---

## 8. Next sprint

- [ ] **Cancel at the end of the billing period.** SayEase does not offer refunds. A subscriber who is unsatisfied cancels. Paddle Billing `POST /subscriptions/{subscription_id}/cancel` accepts `effective_from: "next_billing_period"`, which keeps the subscription `active` and sets `scheduled_change.action` to `cancel`. Paddle sends `subscription.canceled` when the period ends. The Worker ignores `subscription.updated` and revokes Pro only on `subscription.canceled`, so this already keeps Pro until that event. Next sprint: the user-facing cancel must call `effective_from: "next_billing_period"` and the app must show `Pro until <date>`. Do not add a refund action.

---

## 9. Subscription, quota, and account gates

Source for the first item: [Paddle seller handbook](https://www.paddle.com/seller-guides/seller-handbook), reviewed 2026-12-22.

- [x] **Review the subscription implementation against the Paddle seller handbook**
  - Reviewed 2026-12-22 against the live Terms, Cancellation, Privacy, and pricing pages, plus `server/src/app.ts`, `server/src/paddle.ts`, `site/checkout.html`, and the desktop checkout launch.
  - **What already matches the handbook**
    - Checkout runs on `https://sayease.work/checkout` through Paddle.js. SayEase does not collect or store card numbers.
    - Terms name Paddle.com as Merchant of Record.
    - Pricing shows Monthly `$8.49`, Yearly `$82`, and Lifetime `$260`, and says Monthly and Yearly renew until canceled.
    - HTTPS is on for the site and checkout.
    - A completed payment grants Pro from the signed Paddle webhook. The success page tells the buyer to return to SayEase.
    - Production webhooks check the Paddle signature and the published Paddle IP list.
  - **Required handbook gaps — fix before public charging**
    - Terms must use the handbook sentence: “Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns.” The live Terms currently say only “Paddle provides customer service for orders.”
    - The website must list buyer support email **and** a phone number. Only `support@sayease.work` is listed.
    - Terms must include the company name, or the sole proprietor’s legal name. The live Terms use the brand name SayEase only.
    - The buyer must accept the Terms and the refund/cancellation policy before paying. SayEase checkout does not show that acceptance. Confirm whether the Paddle checkout itself requires it; if it does not, add it.
    - Cancel is email-only. There is no in-app cancel and no Paddle Customer Portal link. Section 8 still owns the period-end cancel button.
    - After payment, Paddle sends the receipt. SayEase does not send its own fulfillment email with Terms, cancellation policy, support, and a Paddle.net link.
  - **Recommended handbook items, not hard requirements**
    - The handbook recommends at least a 30-day money-back guarantee. SayEase currently says it does not offer refunds. That is a policy decision, and Paddle must be told if the refund policy changes.
    - The handbook recommends a complaint policy with a turnaround time.
  - **Implementation gaps that affect paid access**
    - Pro is stored on `install_id`. A reinstall can lose the paid plan until the account work in the third item below is done.
    - The webhook does not store Paddle `event_id` or `occurred_at`, so a retried or out-of-order event can be applied twice or in the wrong order.
    - `subscription.updated` is ignored. A cancel scheduled for the end of the period still keeps Pro until `subscription.canceled`, which is the intended period-end behavior. The app still needs to show `Pro until <date>` after that schedule exists.
    - Card statement descriptor was not checked in this review. Confirm it shows SayEase under Checkout → Checkout Settings → Transactions.
  - Done for this review when the required gaps above are either fixed or explicitly accepted as launch blockers. The review itself is complete.

- [ ] **Change the free usage metric from 30 minutes to 2,000 words**
  - Refer to Typeless’s free allowance. Free and paid limits, pricing copy, Terms, Privacy, and `/v1/status` must all use words, not minutes.
  - Done when a free install is blocked after 2,000 dictated words, and the app and website show the same 2,000-word limit.

- [ ] **Require Gmail sign-in for free and paid use, and decide what checkout details the user should see**
  - Every user, free or paid, signs in with Google. Gmail is the supported identity for now. The backend stores that Google account as the unique user, for support, behavior tracking, and reinstall with existing data.
  - Desktop first-run now requires Google sign-in, with no skip. The server stores `google_sub`, email, and a session, and links them to `install_id`. A signed-out Windows app cannot dictate. Signing in again with the same Google account restores plan and usage. Chrome still uses `install_id` until the extension has Google sign-in.
  - Discuss before building: whether the user needs to see checkout notification details, and which payment details must stay hidden from the user.
  - Done when a signed-out install cannot dictate, a reinstall with the same Gmail restores plan and usage, Chrome uses the same Google account, and the checkout-notification decision is written down. Apply `server/migrate-users.sql` on D1 before deploying the Worker, and ship the new desktop build with that Worker.
