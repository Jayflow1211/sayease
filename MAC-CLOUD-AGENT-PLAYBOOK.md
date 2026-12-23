# SayEase Mac build playbook (Cloud Mac Agent)

This playbook is the step-by-step guide for building a macOS version of SayEase from a Windows PC, using a Grok Build / Cursor **macOS Cloud Agent**.

You do not need a Mac on your desk. The Windows machine stays the editor. The compile, launch, permission, and packaging work runs on a cloud Mac. You can watch that Mac and take control of its desktop from Windows.

This repo is not a Mac app yet. The Windows app is the working product. A Mac build needs new macOS adapters before `SayEase.app` can dictate into other apps.

## 1. What this playbook covers

| Goal | Where it happens |
| --- | --- |
| Edit code, review diffs, start agents | Your Windows PC in Cursor / Grok Build |
| Compile, run, and debug the Mac app | macOS Cloud Agent VM |
| Click through the Mac UI yourself | Remote desktop on that same VM |
| Ship to other Macs | Sign, notarize, and staple a `.dmg` |

Out of scope:

- iOS. SayEase needs a system-wide hotkey and paste into the focused app. iOS does not allow that.
- Building a Mac `.app` with the local Windows Go toolchain. CGO, Metal, and the sherpa-onnx `.dylib` files need macOS.
- Mac App Store distribution. The sandbox blocks a global Right Option hook and auto-paste. Direct `.dmg` plus notarization is the distribution path.

## 2. Current repo status

The desktop app lives in `desktop/`. Shared code can move to Mac. OS code cannot.

Already portable or mostly portable:

- UI in `desktop/ui/`
- Account sign-in, including Google and email
- Cloud transcription client in `desktop/infra/asr/remote/`
- Local speech engine in `desktop/infra/asr/sherpa/`
- Config, history, models, and language catalogs in `desktop/core/`

Windows-only today:

| Area | Current file | Mac replacement |
| --- | --- | --- |
| App entry | `desktop/main_windows.go` | `desktop/main_darwin.go` |
| Hold-to-talk | `desktop/infra/holdkey/hook_windows.go` | `holdkey_darwin.go` with `CGEventTap` |
| Microphone | `desktop/infra/audio/capture_windows.go` | CoreAudio capture, same 16 kHz mono path |
| Chime | `desktop/infra/audio/chime_windows.go` | CoreAudio playback |
| Paste | `desktop/infra/injector/paste_windows.go` | Pasteboard + `Cmd+V` |
| Caret / scene | `desktop/infra/injector/caret_*.go`, `scene_windows.go` | Accessibility caret APIs |
| Protocol handler | `desktop/infra/applink/register_windows.go` | `sayease://` URL type in `Info.plist` |
| Single instance | `desktop/infra/singleinstance/lock_windows.go` | macOS lock or equivalent |
| Launch at login | `desktop/infra/autostart/autostart_windows.go` | Login Item |
| Updater | `desktop/update_windows.go` | Mac update path |
| Packaging | `desktop/scripts/package-windows.ps1` | `desktop/scripts/package-macos.sh` |

The API already accepts a Mac desktop session. `isDesktopPlatform` treats `windows` and `macos` as signed-in desktop platforms. The Mac client must send `X-SayEase-Platform: macos`. The current remote client hardcodes `windows`.

Local speech on Apple silicon uses the arm64 libraries already published by `sherpa-onnx-go-macos`:

- `libonnxruntime.dylib`
- `libsherpa-onnx-c-api.dylib`
- `libsherpa-onnx-cxx-api.dylib`

Windows packaging copies the matching `.dll` files from `desktop/bin/`. The Mac package must copy the arm64 `.dylib` files into `SayEase.app/Contents/Frameworks/` and set the library path so the app can load them.

Config on Mac belongs in `~/Library/Application Support/SayEase/`. `os.UserConfigDir()` already returns that folder on macOS.

## 3. Prerequisites

Do these before the first cloud Mac run.

1. Use a plan that includes Cloud Agents. macOS Cloud Agents are beta and free during beta, with fair-use and capacity limits.
2. Connect the repository host. This repo is on GitHub: `https://github.com/Jayflow1211/sayease`. macOS agents currently support GitHub.com, Origin, and Bitbucket Cloud.
3. Push the branch the agent should build. A cloud agent clones the remote branch. Unpushed local commits on the Windows PC are invisible to it.
4. Confirm the account can start a Mac. These setups cannot run macOS agents yet:
   - Privacy Mode
   - Customer-managed encryption keys
   - A dedicated deployment
5. Leave signed-commit enforcement off for the Mac branch. macOS agents cannot push to a repository that requires signed commits.
6. For a build you can run on the cloud Mac, an Apple account is not required.
7. For a build other people can open, join the [Apple Developer Program](https://developer.apple.com/programs/) and create a **Developer ID Application** certificate. Notarization needs that certificate, Hardened Runtime, and a secure timestamp.

## 4. Cloud Mac settings

### 4.1 Start a one-off Mac agent

Use this for the first compile and for later coding sessions.

1. Open the Agents Window.
2. Create a new agent.
3. Choose the `sayease` repository and the branch to build.
4. Next to the branch, set **Run on** to **Cloud**.
5. Open the OS button next to Cloud. It shows **Ubuntu** by default. Select **macOS**.
6. Send the task.

Do not use **Start from scratch** for this repo. On macOS, that path creates a machine with no repository.

If the OS selector stays on Ubuntu, the environment is still a Linux environment. Switch that environment to macOS, or create a separate macOS environment. A saved environment locks the OS selector to that environment's OS.

### 4.2 Create a reusable macOS environment

Create the environment first when you want Go modules and Mac libraries ready before the agent starts.

1. Open the Cloud Agents dashboard.
2. Select **New environment**.
3. Select the `sayease` repository.
4. Name it `sayease-macos`.
5. Set **Platform** to **macOS**. If Platform is missing, set the `environment.json` location to **None**.
6. Choose **Skip & save** and paste the scripts in section 4.3. The macOS setup agent may not be able to configure the environment for you. If the dashboard says macOS environments cannot be set up by an agent yet, configure the scripts yourself.
7. Save. Saving starts a Build.
8. Open **Builds** and wait until the Build succeeds. Later agents start from that saved disk.

To convert an existing environment, open it and set **Platform** to **macOS**. That removes any Dockerfile, image, or snapshot. macOS environments cannot use `build`, `image`, or `snapshot`.

### 4.3 Recommended environment scripts

Put long-lived tools in **Base install**. Put repo bootstrap in **Install**. Both scripts must be safe to run again.

**Base install**

```bash
set -euo pipefail
export PATH="/usr/local/go/bin:/opt/homebrew/bin:$PATH"
xcode-select -p
go version
brew list cmake >/dev/null 2>&1 || brew install cmake
```

The default macOS image already includes Go, Homebrew, and Xcode. This script only checks that they are present and adds CMake if a later native build needs it.

**Install**

```bash
set -euo pipefail
export PATH="/usr/local/go/bin:/opt/homebrew/bin:$PATH"
export CGO_ENABLED=1
cd desktop
go mod download
```

Do not put `go build` in Install until the Mac entry point exists. Before that, a Mac build fails because `main_windows.go` is excluded by `//go:build windows`.

Leave **Start** empty. SayEase is a desktop app, not a dev server.

### 4.4 Optional `environment.json`

Use a committed file only when you want the Mac environment defined in the repo.

```json
{
  "platform": "macos",
  "baseInstall": "bash desktop/scripts/cloud-macos-base-install.sh",
  "install": "bash desktop/scripts/cloud-macos-install.sh"
}
```

Rules for this file on macOS:

- `platform` must be `macos`.
- Do not set `build`, `image`, `snapshot`, or `shell`.
- `shell: powershell` is rejected. macOS scripts run in bash.
- `/bin/bash` on the image is bash 3.2. Do not use `mapfile`, associative arrays, or `${var,,}`.
- If an environment reads this committed file, the file decides the platform. A Windows or Linux cloud agent on that environment will not stay on Ubuntu.

Until the Mac scripts exist, keep the scripts in the dashboard and do not commit `platform: macos`. That keeps ordinary cloud agents on their current OS.

### 4.5 Secrets

Add secrets in the Cloud Agents dashboard. Do not commit them.

| Secret | Type | When you need it |
| --- | --- | --- |
| Apple ID email | Environment Variable | Notarization only |
| App Store Connect API key id, issuer id, and `.p8` contents | Runtime Secret | Notarization only |
| Developer ID certificate `.p12` and password | Runtime Secret | Signing a distributable build |
| SayEase test account email | Environment Variable | Optional sign-in test |

Runtime Secrets are redacted from the agent transcript. They are still visible to a person using the VM terminal. HTTP secrets do not work on macOS agents.

An unsigned local build on the cloud Mac does not need these secrets.

### 4.6 Machine facts

| Item | Value |
| --- | --- |
| OS | macOS 26 Tahoe on Apple silicon |
| Default Xcode | 27.2 |
| Also installed | Xcode 26.6, iOS Simulator, Homebrew, Go |
| Repo path | `/agent/repos/sayease` |
| Agent shell | bash |
| Terminal tab | zsh |
| Max VM lifetime | 7 days |
| Sleep | Files stay. Running processes and terminal sessions stop. |

SayEase does not need the iOS Simulator. Xcode command-line tools are enough for `codesign`, `notarytool`, and `stapler`.

## 5. Step-by-step build

Follow these steps in order. Do not start with signing.

### Step 1. Confirm the cloud Mac

Start a macOS agent with this prompt:

```text
Confirm this machine is macOS on Apple silicon.
Print sw_vers, uname -m, go version, and xcode-select -p.
Confirm the sayease repo is at /agent/repos/sayease.
Do not change code yet.
```

Pass when `uname -m` prints `arm64` and the repo path exists.

### Step 2. Make the desktop package compile on Mac

Ask the agent to add the Mac entry point and adapters without changing Windows behavior.

```text
Port the SayEase desktop app to macOS arm64.

Keep every Windows file and the Windows installer working.
Add darwin implementations for the Windows-only packages listed in MAC-CLOUD-AGENT-PLAYBOOK.md.
Add desktop/main_darwin.go by adapting desktop/main_windows.go.
Send X-SayEase-Platform: macos from the Mac client.
Register the sayease:// URL scheme for the Mac app.
Store Mac config in ~/Library/Application Support/SayEase/.
Use Right Option as the hold-to-talk key, matching Right Alt on Windows.
Require Microphone and Accessibility permission, and show those states in onboarding.
Build with CGO_ENABLED=1 on this Mac.
Copy the arm64 sherpa-onnx and onnxruntime dylibs next to the binary.
Launch the app and report the first compile or runtime error.
Do not sign or notarize yet.
Open a pull request when the unsigned app launches.
```

The agent should create at least:

- `desktop/main_darwin.go`
- `desktop/infra/holdkey/holdkey_darwin.go`
- `desktop/infra/audio/capture_darwin.go`
- `desktop/infra/audio/chime_darwin.go`
- `desktop/infra/injector/paste_darwin.go`
- `desktop/infra/injector/caret_darwin.go`
- `desktop/infra/applink/register_darwin.go`
- `desktop/infra/singleinstance/lock_darwin.go`
- `desktop/infra/autostart/autostart_darwin.go`
- `desktop/update_darwin.go`
- `desktop/scripts/package-macos.sh`

Mac behavior to preserve from Windows:

- Hold Right Option to dictate, release to transcribe, Esc to cancel.
- Show the floating pill without stealing focus.
- Paste into the app that was focused before dictation.
- Restore the previous clipboard when the pasteboard has not changed.
- Keep Google and email sign-in, plan restore, and the Account page.
- Keep the dark theme and the current onboarding flow, with Mac permission cards.

### Step 3. Build the unsigned app

On the cloud Mac:

```bash
export PATH="/usr/local/go/bin:/opt/homebrew/bin:$PATH"
export CGO_ENABLED=1
cd /agent/repos/sayease/desktop
go test ./core/... ./ui/... ./infra/auth/...
bash scripts/package-macos.sh
```

`package-macos.sh` should produce:

```text
desktop/release/SayEase.app
desktop/release/SayEase-<version>-macos-arm64.dmg
```

Minimum app bundle layout:

```text
SayEase.app/
  Contents/
    Info.plist
    MacOS/SayEase
    Frameworks/
      libonnxruntime.dylib
      libsherpa-onnx-c-api.dylib
      libsherpa-onnx-cxx-api.dylib
    Resources/
```

`Info.plist` needs at least:

- `CFBundleIdentifier`, for example `work.sayease.desktop`
- `CFBundleName` = `SayEase`
- `CFBundleShortVersionString`
- `LSMinimumSystemVersion`
- `NSMicrophoneUsageDescription`
- `NSAppleEventsUsageDescription` if the paste path uses Apple Events
- A `CFBundleURLTypes` entry for `sayease`

For a development build, ad-hoc signing is enough to launch on the cloud Mac:

```bash
codesign --force --deep --sign - desktop/release/SayEase.app
open desktop/release/SayEase.app
```

### Step 4. Test on the cloud Mac desktop

Open the agent's remote desktop and take control.

Check these in order:

1. The app launches and the sign-in window appears.
2. Google sign-in returns through `sayease://` and the app comes back to the front.
3. Email sign-in can send a code and finish.
4. macOS asks for Microphone permission. Allow it. The onboarding mic test moves.
5. macOS asks for Accessibility permission. Allow it. Right Option starts and stops dictation.
6. Dictation pastes into TextEdit and does not leave the transcript on the clipboard afterward.
7. Esc cancels a recording.
8. The menu bar item can open Account, Settings, and About.
9. Quit and reopen. The signed-in session and plan are restored.
10. Sign out returns to the sign-in dialog.

Hand control back to the agent after each failed check, and ask it to fix only that failure.

Cloud Mac limits that affect this test:

- The VM has no physical microphone of yours. The agent can still grant permissions and use a virtual or built-in input if the image provides one. If capture returns silence, treat that as an environment limit and retest later on a real Mac before release.
- TCC permission prompts need a person or the remote desktop. A headless command cannot click Allow.
- After the agent sleeps, launch the app again. The previous process is gone.

### Step 5. Review the pull request on Windows

The cloud agent should push a branch and open a pull request. On the Windows PC:

1. Read the diff.
2. Confirm Windows files still build. Run `desktop/scripts/package-windows.ps1` locally.
3. Confirm the Mac pull request did not change the Windows hotkey, paste, or installer behavior.
4. Merge only after the unsigned Mac app has launched on the cloud Mac and the Windows package still succeeds.

### Step 6. Sign, notarize, and staple

Do this only after the unsigned app works. Other Macs block an unnotarized Developer ID app.

1. Enroll in the Apple Developer Program.
2. Create a Developer ID Application certificate.
3. Store the certificate and notarization credentials as Runtime Secrets on the macOS environment.
4. Ask the Mac agent to sign every binary and dylib, then the app, with Hardened Runtime and a secure timestamp.
5. Build the `.dmg`.
6. Submit with `xcrun notarytool submit --wait`.
7. Staple with `xcrun stapler staple`.
8. Check with `spctl --assess --type execute` and `stapler validate`.

Example signing shape:

```bash
codesign --force --options runtime --timestamp \
  --sign "Developer ID Application: YOUR NAME (TEAMID)" \
  desktop/release/SayEase.app/Contents/Frameworks/*.dylib

codesign --force --options runtime --timestamp \
  --sign "Developer ID Application: YOUR NAME (TEAMID)" \
  desktop/release/SayEase.app
```

Example notarization shape:

```bash
xcrun notarytool submit desktop/release/SayEase-<version>-macos-arm64.dmg \
  --keychain-profile sayease-notary \
  --wait
xcrun stapler staple desktop/release/SayEase-<version>-macos-arm64.dmg
```

Create the `sayease-notary` keychain profile on the cloud Mac from the stored secrets. Do not write the `.p8` key or certificate password into the repo.

### Step 7. Publish the Mac download

After notarization:

1. Keep the Windows installer flow unchanged.
2. Upload `SayEase-<version>-macos-arm64.dmg`.
3. Add the Mac download to the site only after a notarized build opens on a Mac without a Gatekeeper override.
4. Record the Mac artifact in the release notes separately from `SayEase-Setup-<version>.exe`.

## 6. Suggested agent prompts

First environment check:

```text
You are on the SayEase macOS Cloud Agent. Verify the machine, Go, and repo path.
Then read MAC-CLOUD-AGENT-PLAYBOOK.md and TECH-DESIGN.md section 6.
Report what is still Windows-only. Do not edit files.
```

First Mac port:

```text
Implement the macOS arm64 port described in MAC-CLOUD-AGENT-PLAYBOOK.md.
Keep Windows behavior unchanged.
Build and launch an unsigned SayEase.app on this Mac.
Fix compile errors until the app window opens.
Open a pull request with the build log and a screenshot of the launched app.
```

Permission and paste pass:

```text
The unsigned Mac app launches. Use the desktop to grant Microphone and Accessibility.
Verify Right Option dictation, Esc cancel, and paste into TextEdit.
Fix only the failing Mac adapter. Do not change the Windows implementation.
```

Release build:

```text
The Mac app works unsigned. Create a signed and notarized arm64 dmg.
Use the Developer ID secrets already configured for this environment.
Do not print secret values. Report the notarization status and stapler result.
```

## 7. Acceptance checks

A Mac build is ready for wider testing only when all of these are true:

- `go test` for the shared packages passes on the cloud Mac.
- `SayEase.app` launches on macOS arm64.
- Sign-in, onboarding, dictation, paste, sign-out, and session restore work.
- Microphone and Accessibility denials show a recoverable onboarding state.
- The Windows installer still builds on the Windows PC.
- A distributable `.dmg` is Developer ID signed, notarized, and stapled.

## 8. Troubleshooting

| Symptom | What to check |
| --- | --- |
| Agent starts on Ubuntu | **Run on** is Cloud, and the OS button is macOS. A committed `environment.json` with another platform wins over the dashboard. |
| "macOS machines are not available for this account" | Privacy Mode or a dedicated deployment is on. |
| "No capacity is available for this machine type" | All Mac VMs are busy. Retry later. |
| `go build` says no Go files | The Mac entry point is missing, so every file is excluded by build tags. |
| App launches, then exits on a missing library | The arm64 `.dylib` files are not in `Contents/Frameworks`, or the rpath is wrong. |
| Right Option does nothing | Accessibility is off, or the event tap is not running. |
| Mic test stays silent | Microphone permission is off, or the cloud Mac has no usable input device. |
| Sign-in browser does not return to the app | `sayease://` is missing from `Info.plist`, or the running app did not register the scheme. |
| Push fails on signed commits | macOS agents cannot create signed commits. Use a branch that does not require them. |
| App or terminal disappeared | The agent slept. Start the app again. |
| VM is gone | The machine reached the 7-day limit. Start a new Mac agent from the saved environment. |
| Gatekeeper blocks the downloaded app | The build is unsigned or not notarized. A cloud Mac launch of a local build does not prove the download will open on another Mac. |

## 9. References

Product and repo:

- [SayEase technical design, OS adapters](desktop/TECH-DESIGN.md)
- [Pre-launch checklist, macOS section](PRE-LAUNCH-CHECKLIST.md)
- Windows package script: `desktop/scripts/package-windows.ps1`
- Desktop API platform check: `server/src/account.ts`

Grok Build / Cursor cloud Mac:

- [macOS Cloud Agents](https://docs.grok.com/build/agents-window/cloud-agent/macos)
- [Get started with mobile development](https://docs.grok.com/build/agents-window/cloud-agent/mobile-development)
- [Cloud environment setup](https://docs.grok.com/build/agents-window/cloud-agent/setup)
- [Cloud Agent capabilities and remote desktop](https://docs.grok.com/build/agents-window/cloud-agent/capabilities)
- [Secrets and network](https://docs.grok.com/build/agents-window/cloud-agent/security-network)
- [Setting up Cloud Agents](https://docs.grok.com/build/agents-window/guides/cloud-agents)
- [Cloud Agents overview](https://docs.grok.com/build/agents-window/cloud-agent)
- [macOS Cloud Agents announcement](https://grok.com/news/grok-build-adds-mac-vms)

Apple:

- [Apple Developer Program](https://developer.apple.com/programs/)
- [Notarizing macOS software before distribution](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)
- [Customizing the notarization workflow](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow)
- [Hardened Runtime](https://developer.apple.com/documentation/security/hardened-runtime)
