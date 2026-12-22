//go:build windows

package main

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"time"

	"github.com/egoist/mygo"

	"github.com/sayease/desktop/infra/updater"
	"github.com/sayease/desktop/ui"
)

// appVersion is stamped by scripts/package-windows.ps1 via -ldflags "-X main.appVersion=...".
// Unstamped development builds never check for updates.
var appVersion = "dev"

const (
	defaultUpdateManifestURL = "https://sayease.work/downloads/latest.json"
	updateFirstCheckDelay    = 20 * time.Second
	updateCheckInterval      = 6 * time.Hour
	updateRetryOfferDelay    = 30 * time.Second
)

type pendingUpdate struct {
	version string
	path    string
}

func (s *shell) startUpdater(dataDir string) {
	if appVersion == "dev" || os.Getenv("SAYEASE_DISABLE_UPDATES") == "1" {
		return
	}
	manifestURL := os.Getenv("SAYEASE_UPDATE_URL")
	if manifestURL == "" {
		manifestURL = defaultUpdateManifestURL
	}
	u := &updater.Updater{
		ManifestURL:    manifestURL,
		CurrentVersion: appVersion,
		Dir:            filepath.Join(dataDir, "updates"),
	}
	go func() {
		time.Sleep(updateFirstCheckDelay)
		s.checkForUpdate(u)
		ticker := time.NewTicker(updateCheckInterval)
		defer ticker.Stop()
		for range ticker.C {
			s.checkForUpdate(u)
		}
	}()
}

func (s *shell) checkForUpdate(u *updater.Updater) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
	defer cancel()
	m, newer, err := u.Check(ctx)
	if err != nil {
		logLine("update check: %v", err)
		return
	}
	if !newer {
		u.Cleanup()
		return
	}
	s.mu.Lock()
	ready := s.update != nil && s.update.version == m.Version
	s.mu.Unlock()
	if ready {
		return
	}
	path, err := u.Download(ctx, m)
	if err != nil {
		logLine("update download %s: %v", m.Version, err)
		return
	}
	logLine("update %s ready: %s", m.Version, path)
	s.mu.Lock()
	s.update = &pendingUpdate{version: m.Version, path: path}
	s.mu.Unlock()
	mygo.RunOnMain(func() {
		s.syncTrayMenu()
		s.offerUpdate()
	})
}

// offerUpdate shows the restart prompt unless the user dismissed this version
// or is in the middle of a dictation (the prompt shares the capsule's spot).
func (s *shell) offerUpdate() {
	s.mu.Lock()
	up := s.update
	dismissed := up == nil || s.updateDismissed == up.version
	s.mu.Unlock()
	if dismissed || s.updateWin == nil || s.updateWin.IsDestroyed() {
		return
	}
	if s.alive || (s.copyWin != nil && !s.copyWin.IsDestroyed() && s.copyWin.IsVisible()) {
		time.AfterFunc(updateRetryOfferDelay, func() { mygo.RunOnMain(s.offerUpdate) })
		return
	}
	s.updateDialog.SetVersion(up.version)
	display := mygo.Screen.PrimaryDisplay()
	x := display.WorkArea.X + (display.WorkArea.Width-ui.UpdateDialogWidth)/2
	y := display.WorkArea.Y + display.WorkArea.Height - ui.UpdateDialogHeight - 16
	s.updateWin.SetBounds(mygo.Rectangle{X: x, Y: y, Width: ui.UpdateDialogWidth, Height: ui.UpdateDialogHeight})
	s.updateWin.ShowInactive()
	s.updateWin.Invalidate()
}

// yieldUpdateDialog moves the prompt out of the capsule's way and offers it again later.
func (s *shell) yieldUpdateDialog() {
	if s.updateWin == nil || s.updateWin.IsDestroyed() || !s.updateWin.IsVisible() {
		return
	}
	s.updateWin.Hide()
	time.AfterFunc(updateRetryOfferDelay, func() { mygo.RunOnMain(s.offerUpdate) })
}

func (s *shell) dismissUpdate() {
	s.mu.Lock()
	if s.update != nil {
		s.updateDismissed = s.update.version
	}
	s.mu.Unlock()
	if s.updateWin != nil && !s.updateWin.IsDestroyed() {
		s.updateWin.Hide()
	}
}

// installUpdate runs the verified installer silently; it replaces the files,
// then relaunches SayEase because of /relaunch.
func (s *shell) installUpdate() {
	s.mu.Lock()
	up := s.update
	s.mu.Unlock()
	if up == nil {
		return
	}
	if err := exec.Command(up.path, "/S", "/relaunch").Start(); err != nil {
		logLine("update install %s: %v", up.version, err)
		s.updateDialog.RestartFailed()
		if s.updateWin != nil && !s.updateWin.IsDestroyed() {
			s.updateWin.Invalidate()
		}
		return
	}
	mygo.App.Quit()
}

func (s *shell) updateMenuItems() []*mygo.MenuItem {
	s.mu.Lock()
	up := s.update
	s.mu.Unlock()
	if up == nil {
		return nil
	}
	return []*mygo.MenuItem{
		{Label: "Restart to Update (v" + up.version + ")", Click: func(*mygo.MenuItem, *mygo.Window) { s.installUpdate() }},
		mygo.Separator(),
	}
}
