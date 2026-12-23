# SayEase Desktop Cross-Platform (Windows + macOS) Architecture & Build Guide

## 1. Core Principles

**Do not maintain two separate `windows/` and `mac/` directories at the repository root.** Splitting the desktop app into two top-level directories duplicates UI, configuration, dictation state machines, cloud transcription, and account logic—doubling maintenance and testing effort for every change.

The best practice is: **a single Go module (`desktop/`) + shared core and UI + thin platform adapters (`*_windows.go` / `*_darwin.go`) + separate packaging directories.**

## 2. Target Directory Structure

Based on the current repository layout, consolidate `desktop/release/` and `desktop/scripts/` into `packaging/` so there is one clear build entry point per OS:

```text
sayease/
  desktop/                      # Single Go module (go.mod)
    main.go                     # Shared entrypoint & lifecycle wiring (split from main_windows.go)
    platform_windows.go         # Windows startup hooks, tray/window initialization
    platform_darwin.go          # macOS startup hooks, NSApplication/NSPanel initialization
    app_windows.syso            # Windows icon & manifest (automatically ignored when GOOS=darwin)
    checkout_url.go             # Shared checkout URL logic
    core/                       # Session state machine, config, model downloads, history (pure Go, shared)
    ui/                         # Onboarding wizard, sidebar, floating bar, version.go (shared, with platform hooks)
    configs/                    # Default configs & constants (pure Go, shared)
    infra/
      holdkey/                  # Global hotkey interface + hook_windows.go / hook_darwin.go
      audio/                    # Audio capture interface + audio_windows.go / audio_darwin.go
      injector/                 # Clipboard & paste injection + paste_windows.go / paste_darwin.go
      autostart/                # Launch at login + autostart_windows.go / autostart_darwin.go
      singleinstance/           # Single-instance lock + lock_windows.go / lock_darwin.go
      applink/                  # Deep link / OAuth callback + link_windows.go / link_darwin.go
      updater/                  # App updates + update_windows.go / update_darwin.go
    packaging/
      windows/                  # NSIS script, icons, Windows build/packaging scripts
      macos/                    # Info.plist, entitlements.plist, signing/notarization & dmg scripts
    bin/                        # Local Windows runtime .dlls (gitignored)
    lib/                        # Local macOS runtime .dylibs (gitignored)
    models/                     # Local model cache for testing (gitignored)
  chrome/
  server/
  site/
```

> **Note:** Since existing scripts build `package main` directly from the `desktop/` root, there is no need to force a migration into `cmd/sayease/`. Keep `app_windows.syso` in the same directory as `package main`.

## 3. Code Splitting & Cross-Platform Best Practices

### 3.1 Refactor `main_windows.go` First (Primary Bottleneck)

Currently, `desktop/main_windows.go` (45 KB) mixes shared application logic with Windows-specific wiring. Before writing any macOS code, split it on Windows:

* **`main.go`:** Holds config loading, single-instance checks, core dictation controller, cloud transcription client, Google OAuth flow, and shared UI initialization.
* **`platform_windows.go` / `platform_darwin.go`:** Contains only OS-specific startup hooks, tray/menu bar differences, and permission checks.

### 3.2 Platform Adapter Layer (`infra/`)

Never put `//go:build windows` in shared packages. Use Go filename suffixes (`*_windows.go` and `*_darwin.go`) behind a single shared interface per package:

| Package | Windows Implementation | macOS Implementation |
| :--- | :--- | :--- |
| `holdkey` | Win32 low-level keyboard hook (`Right Alt`) | `CGEventTap` listening for `kVK_RightOption` (`CGEventFlagsChanged`) |
| `injector` | `Ctrl+V` + Win32 Clipboard | `Cmd+V` (`CGEventPost`) + `NSPasteboard` (account for clipboard restore timing) |
| `updater` | Download and launch NSIS `.exe` installer | **Keep v1 lightweight:** check latest version endpoint and open the `.dmg` download page (defer Sparkle until post-launch) |
| `autostart` | Registry / Startup folder | `SMAppService` or `LaunchAgents` plist |

### 3.3 macOS-Specific UI & Permission Differences

Do not assume `ui/` is 100% OS-agnostic on macOS:

1. **Non-Activating Floating Bar:** Standard macOS windows steal focus from Word, Slack, or Chrome. Use a small Objective-C/CGO bridge to configure the floating mic bar as a non-activating `NSPanel` (`NSWindowStyleMaskNonactivatingPanel`).
2. **Permissions Onboarding:** macOS strictly requires user-granted **Microphone** and **Accessibility** permissions (for global hotkeys and paste injection). Reserve a macOS-only permissions step in the `ui/` onboarding wizard (`runtime.GOOS == "darwin"`).

### 3.4 Shared Conventions

* **Platform Header:** Replace any hardcoded `windows` value with a dynamic `X-SayEase-Platform` header (`windows` / `macos`) derived from `runtime.GOOS`.
* **Config Directory:** Use `os.UserConfigDir()` everywhere (`%AppData%\SayEase` on Windows, `~/Library/Application Support/SayEase` on macOS).
* **Single Version Source:** Define the app version in one place (`desktop/ui/version.go`) and have both Windows and macOS packaging scripts read from it.

## 4. Local Development & Grok Build Remote Workflow

Use your local Windows machine for daily coding and quick unit/Windows verification, and use **Grok Build** as the unified remote build platform for both Windows and macOS artifacts.

| Task | Environment | Notes |
| :--- | :--- | :--- |
| Shared code & Windows adapter development | Local Windows PC | Fast edit-compile-test loop |
| Local Windows smoke tests | Local Windows PC | `go test ./...` and local dev runs |
| Remote Windows builds & installer packaging | **Grok Build (Windows)** | Clean, reproducible `SayEase-Setup-<version>.exe` builds from GitHub |
| Remote macOS builds, UI testing & `.dmg` packaging | **Grok Build (macOS)** | Required for macOS CGO, AppKit/CoreAudio, `.dylib` linking, and UI verification |
| macOS code signing & notarization | **Grok Build (macOS)** | Uses Apple Developer ID certificates & notarization credentials |

### Keeping the Push → Grok Build Loop Fast

1. **Remember Git sync:** Grok Build only sees commits pushed to GitHub. Work on a dedicated feature branch (e.g., `feat/macos-port`) before merging to `main`.
2. **Pre-push pure-Go Darwin check on Windows:** Catch Windows-only imports leaking into shared packages before pushing to Grok Build:
   ```powershell
   $env:GOOS="darwin"
   $env:GOARCH="arm64"
   $env:CGO_ENABLED="0"
   go build ./core/... ./configs/...
   ```
3. **Repository Hygiene (`desktop/.gitignore`):** Keep all build outputs and local binaries out of Git so Grok Build pulls stay fast and clean:
   ```gitignore
   *.exe
   *.log
   *.app/
   *.dmg
   bin/
   lib/
   models/
   ```

## 5. Build, Signing & Release Standards

* **Download Models on First Launch:** Do not bundle speech models inside the installer. Both platforms download models on first run and load the matching `sherpa-onnx` library (`.dll` on Windows, `.dylib` on macOS).
* **Windows Release (via Grok Build):** Run the `packaging/windows` script to produce `SayEase-Setup-<version>.exe` (with code signing if configured).
* **macOS Release (via Grok Build — target Apple Silicon `arm64` first for v1):**
  1. **Fix `.dylib` `@rpath` (Critical):** Place `sherpa-onnx` `.dylib` files in `SayEase.app/Contents/Frameworks/` and run `install_name_tool` so the binary references `@executable_path/../Frameworks/<lib>.dylib` instead of a local build path.
  2. **Sign in Strict Order:** Sign `Frameworks/*.dylib` first → sign `SayEase.app` (with Hardened Runtime and `entitlements.plist`) → create and sign `SayEase-<version>.dmg`.
  3. **Notarize & Staple:** Submit via `xcrun notarytool submit --wait`, then run `xcrun stapler staple SayEase-<version>.dmg` before distributing.

## 6. Recommended Execution Roadmap

1. **Phase 1 (Local Windows):** Split `main_windows.go` and `update_windows.go`, make `X-SayEase-Platform` dynamic, clean up `desktop/.gitignore`, and verify Windows builds and `go test ./...` pass locally and on Grok Build.
2. **Phase 2 (Local Windows):** Run the `GOOS=darwin CGO_ENABLED=0` check on shared packages, add minimal compilable `*_darwin.go` stubs, and push to `feat/macos-port`.
3. **Phase 3 (Grok Build macOS):** Compile with CGO enabled, then implement and verify global hotkey (`Right Option`), audio capture, paste injection, the non-activating `NSPanel` floating bar, and the permissions onboarding step.
4. **Phase 4 (Grok Build macOS & Windows):** Finalize `.app` bundling, `install_name_tool` `.dylib` patching, signing, notarization, and stapling to ship `SayEase-<version>.dmg` alongside `SayEase-Setup-<version>.exe`.