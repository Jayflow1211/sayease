# SayEase Pre-Launch Checklist (Master Go-Live Gate)

> Single source of truth for every critical action required before opening **SayEase** (Desktop + Chrome Extension + Paid Billing) to public users. Review every **P0 Blocker** before launching publicly.

---

## 1. Authentication & Security (P0)

- [ ] **Publish Google OAuth App to Production** *(Critical — otherwise strangers get `403: access_denied`)*
  - Go to [Google Cloud Console → Google Auth Platform → Audience](https://console.cloud.google.com/auth/audience) → click **Publish App** (switch from `Testing` to `In production`).
  - Because SayEase only requests non-sensitive scopes (`openid email profile`), no lengthy security review is needed.
- [ ] **Complete Google OAuth Branding**
  - Set App Name (`SayEase`), Logo, App Domain (`https://sayease.pages.dev` or custom domain), Privacy Policy URL (`/privacy`), and Terms URL (`/terms`).
- [ ] **Rotate Exposed Google OAuth Client Secret** *(if the secret previously pasted in `wrangler.toml` was ever pushed/shared)*
  - In Google Cloud Console → Credentials → SayEase Desktop → **Reset Secret** → update Worker with `npx wrangler secret put GOOGLE_CLIENT_SECRET`.
- [ ] **Audit Local & Repo Secrets**
  - Confirm `.gitignore` excludes `site/downloads/`, `desktop/bin/`, `desktop/models/`, `desktop/release/`, `desktop/sayease.log`, and `.dev.vars`.
  - Confirm no API keys, tokens, or secrets are committed in `git log` or `wrangler.toml`.
  - Rotate the Paddle sandbox/live API keys stored in local `mcp.json` if that machine or config is ever shared.

---

## 2. Payments & Billing — Paddle Live Go-Live (P0 before charging)

- [ ] **Confirm Production Worker Secrets** (from `server/`):
  - `npx wrangler secret put PADDLE_API_KEY` (`pdl_live_apikey_…`)
  - `npx wrangler secret put PADDLE_WEBHOOK_SECRET` (signing secret from live notification destination `ntfset_01m8p10qya5qrdtn5x89v8cj5f` — **never delete/recreate an existing live destination**).
- [ ] **Complete Paddle Business Verification**
  - Finish onboarding verification in Paddle Dashboard (currently `pending`).
- [ ] **Website Approval & Default Payment Link**
  - Submit production domain under **Paddle → My account → Settings → Website approval**.
  - Once approved, set **Checkout → Checkout settings → Default payment link** to `https://<approved-domain>/checkout`.
- [ ] **Payout Bank Details**
  - Add bank account under **Business account → Payouts → Payout settings**.
- [ ] **End-to-End Live Smoke Test** (after verification + domain approval)
  - Verify 1 controlled real transaction, webhook IP allowlist (`https://api.paddle.com/ips`), signature verification, Pro entitlement grant, and cancellation/refund revocation.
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
  - Checked 2026-12-12 at Groq Console → Billing → Plans: the current plan is **Free**. The **Developer** upgrade is temporarily unavailable ("due to high demand"). Leave the account on Free and check that page again before a public launch. Do not keep retrying while the upgrade button is absent.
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
  - Already done: `sayease.work` is on the `sayease` Pages project and was **Initializing**. `support@sayease.work` forwards to Gmail. Paddle has already approved `sayease.pages.dev` for Apple Pay and Checkout. Keep that approval until the new domain is approved.
  1. When `sayease.work` shows **Active**, add `www.sayease.work` as its own custom domain, then open `https://sayease.work`.
  2. In Paddle → **Website approval**, click **Add domain** and submit `https://sayease.work`. Each domain is approved separately. Also submit `www.sayease.work` if checkout will be opened from `www`.
  3. After the new domain shows **Checkout approved**, set **Checkout → Default payment link** to `https://sayease.work/checkout`. Do not remove `sayease.pages.dev` before that.
  4. In Google Auth Platform → Branding, change the home page, privacy policy, and terms URLs to `https://sayease.work`, `https://sayease.work/privacy`, and `https://sayease.work/terms`. Until this domain is Active, branding may stay on `https://sayease.pages.dev`.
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
  - Done when one desktop install completes a monthly subscribe, a period-end cancel that still shows Pro, and a refund that returns the user to Free.
- [ ] **Main Dashboard Window** — Left sidebar (`Home / History / Dictionary / Settings`) with 1-click copy of recent local dictation history.
- [x] **Subtle Start/Stop/Processing Audio Chimes** — Soft synthesized chimes for app ready, recording start, processing loop, and completion resolve (toggleable in Settings).
- [ ] **Phase B — Ask Anything (`Right Alt + Space`)** — Voice Q&A + voice commands on selected text.
- [ ] **Phase C — Instant Voice Translation (`Right Alt + Right Shift`)** — Speak in native language, insert directly in target language.
- [ ] **Phase D — Mobile Apps (iOS / Android)** — Cloud-backed dictation sharing the same Google account, Personal Dictionary, and Paddle Pro subscription.
