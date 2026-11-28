# SayEase

Chrome MV3 speech-to-text extension plus Cloudflare Worker API (`sayease-api`) and D1 billing.

| Part | Path |
|---|---|
| Extension | `chrome/` — load `chrome/dist` in dev, ship `chrome/release/sayease-<version>.zip` |
| API | `server/` — `npm run local` for dev, `npm run deploy` for Workers |
| Release flow | `release.md` |
| Product spec | `req.md` |
| Manual QA checklist | `full-test.md` |

Quick start (dev):

```powershell
cd server
npm install
npm run local
```

```powershell
cd chrome
npm install
npm run build
```

Load `chrome/dist` in `chrome://extensions`. Details and packaging steps are in `release.md`.