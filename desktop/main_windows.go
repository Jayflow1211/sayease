//go:build windows

package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"time"

	"github.com/egoist/mygo"
	goui "github.com/egoist/mygo/ui"

	"github.com/sayease/desktop/configs"
	"github.com/sayease/desktop/core"
	"github.com/sayease/desktop/infra/applink"
	"github.com/sayease/desktop/infra/asr/remote"
	"github.com/sayease/desktop/infra/asr/sherpa"
	"github.com/sayease/desktop/infra/audio"
	"github.com/sayease/desktop/infra/auth"
	"github.com/sayease/desktop/infra/autostart"
	"github.com/sayease/desktop/infra/holdkey"
	"github.com/sayease/desktop/infra/injector"
	"github.com/sayease/desktop/infra/singleinstance"
	"github.com/sayease/desktop/ui"
)

type shell struct {
	pill         ui.Pill
	win          *mygo.Window
	nudgePill    ui.NudgePill
	nudgeWin     *mygo.Window
	nudgeAlive   bool
	copyDialog   ui.CopyDialog
	copyWin      *mygo.Window
	copyCloseGen int
	cancelDialog ui.CancelDialog
	cancelWin    *mygo.Window
	cancelUndo   chan struct{}
	updateDialog ui.UpdateDialog
	updateWin    *mygo.Window
	dashboard    *ui.Dashboard
	dashWin      *mygo.Window
	onboarding   *ui.Onboarding
	onboardWin   *mygo.Window
	tray         *mygo.Tray
	alive        bool

	mu          sync.Mutex
	cfgPath     string
	historyPath string
	cfg         core.UserConfig
	history     core.HistoryStore
	models      core.ModelCatalog
	languages   core.LanguageCatalog
	profiles    core.ProfileCatalog
	mgr         *core.ModelManager
	localASR    *sherpa.Engine
	remoteASR   *remote.Client
	statusMsg   string
	statusErr   bool
	plan        string
	billingPlan string
	proUntil    string
	usagePct    int
	micPreview  *audio.Capture

	update          *pendingUpdate
	updateDismissed string
}

func main() {
	dataDir, err := core.AppDataDir()
	if err != nil {
		dataDir = "."
	}
	launchURL := applink.Arg(os.Args)
	if launchURL != "" && applink.Forward(dataDir, launchURL) {
		return
	}
	lock, ok := singleinstance.Acquire("SayEaseDesktopSingleInstance")
	if !ok {
		return
	}
	defer singleinstance.Release(lock)
	cfgPath := filepath.Join(dataDir, "config.json")
	historyPath := filepath.Join(dataDir, "history.json")
	cfg, err := core.LoadUserConfig(cfgPath)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	history, _ := core.LoadHistory(historyPath)
	ui.SetTheme(cfg.Theme)
	ui.SetLocale(cfg.UILocale)
	ui.SetAppVersion(appVersion)

	models, err := core.ParseModels(configs.ModelsJSON)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	languages, err := core.ParseLanguages(configs.LanguagesJSON)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	profiles, err := core.ParseProfiles(configs.ProfilesJSON)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}

	remoteClient := remote.New(cfg.APIBase, cfg.InstallID)
	remoteClient.SetAccountToken(cfg.AccountToken)
	go audio.Warmup()
	go remoteClient.Warmup()
	if cfg.ActiveProfile != "" {
		prof := profiles.Resolve(cfg.ActiveProfile)
		if prof.RoutingPolicy != "" {
			cfg.RoutingPolicy = prof.RoutingPolicy
		}
		if prof.RemoteProfile != "" && cfg.RemoteProfile == "" {
			cfg.RemoteProfile = prof.RemoteProfile
		}
		if prof.LocalASRModel != "" {
			cfg.ActiveModel = prof.LocalASRModel
		}
	}
	remoteClient.RemoteProfile = cfg.RemoteProfile
	remoteClient.EvalAPIKey = cfg.EvalAPIKey

	mgr := core.NewModelManager(filepath.Join(dataDir, "models"), "models")
	app := &shell{
		cfgPath:     cfgPath,
		historyPath: historyPath,
		cfg:         cfg,
		history:     history,
		models:      models,
		languages:   languages,
		profiles:    profiles,
		mgr:         mgr,
		localASR:    sherpa.New(),
		remoteASR:   remoteClient,
		cancelUndo:  make(chan struct{}, 1),
	}
	if stopLink, linkErr := applink.Serve(dataDir, func(raw string) {
		mygo.RunOnMain(func() { app.handleProtocol(raw) })
	}); linkErr != nil {
		logLine("protocol listener: %v", linkErr)
	} else {
		defer stopLink()
	}

	// Best-effort preload of any already-installed local model for offline fallback.
	if err := app.loadInitialModel(); err != nil {
		logLine("local fallback model not preloaded: %v", err)
	}
	defer app.localASR.Unload()

	hook, err := holdkey.Start()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	defer hook.Stop()

	app.dashboard = ui.NewDashboard(ui.DashboardCallbacks{
		OnSelectUILocale: app.selectUILocale,
		OnSelectLanguage: app.selectLanguage,
		OnSelectMic:      app.selectMic,
		OnSaveVocabulary: app.saveVocabulary,
		OnToggleTheme:    app.toggleTheme,
		OnToggleStartup:  app.toggleStartup,
		OnToggleSound:    app.toggleSound,
		OnOpenOnboarding: app.openOnboarding,
		OnSignIn:         func() { app.signIn("google") },
		OnSignOut:        app.signOut,
		OnUpgrade:        app.openUpgrade,
		OnOpenURL:        app.openURL,
	})
	app.onboarding = ui.NewOnboarding(ui.OnboardingCallbacks{
		OnStepChanged: app.onOnboardingStep,
		OnSignIn:      app.signIn,
		OnEmailStart:  app.startEmailSignIn,
		OnEmailVerify: app.verifyEmailSignIn,
		OnSelectMic: func(name string) {
			app.selectMic(name)
			app.restartMicPreview()
		},
		OnToggleTheme: app.toggleTheme,
		OnFinish:      app.finishOnboarding,
		OnChoosePlan: func(plan string) {
			go app.chooseOnboardingPlan(plan)
		},
		OnOpenURL: app.openURL,
	})
	app.copyDialog.OnCopy = func(text string) error { return injector.Copy(text) }
	app.copyDialog.OnChanged = func() {
		if app.copyWin != nil && !app.copyWin.IsDestroyed() {
			app.copyWin.Invalidate()
		}
		app.armCopyDialogClose()
	}
	app.copyDialog.OnClose = app.hideCopyDialog
	app.cancelDialog.OnUndo = app.requestCancelUndo
	app.updateDialog.OnRestart = app.installUpdate
	app.updateDialog.OnClose = app.dismissUpdate
	app.syncSettings()

	mygo.App.WhenReady(func() {
		display := mygo.Screen.PrimaryDisplay()
		app.win = mygo.NewWindow(mygo.WindowOptions{
			Title:             "SayEase",
			Width:             260,
			Height:            90,
			X:                 display.WorkArea.X + (display.WorkArea.Width-260)/2,
			Y:                 display.WorkArea.Y + display.WorkArea.Height - 106,
			Frameless:         true,
			Transparent:       true,
			DisableShadow:     true,
			AlwaysOnTop:       true,
			SkipTaskbar:       true,
			IgnoreMouseEvents: true,
			DisableResize:     true,
			Hidden:            true,
			Content:           goui.View(app.pill.View),
		})
		app.nudgeWin = mygo.NewWindow(mygo.WindowOptions{
			Title:             "SayEase Tip",
			Width:             nudgeWinWidth,
			Height:            nudgeWinHeight,
			X:                 display.WorkArea.X + (display.WorkArea.Width-nudgeWinWidth)/2,
			Y:                 display.WorkArea.Y + display.WorkArea.Height - 120,
			Frameless:         true,
			Transparent:       true,
			DisableShadow:     true,
			AlwaysOnTop:       true,
			SkipTaskbar:       true,
			IgnoreMouseEvents: true,
			DisableResize:     true,
			Hidden:            true,
			Content:           goui.View(app.nudgePill.View),
		})
		app.copyWin = mygo.NewWindow(mygo.WindowOptions{
			Title:         "SayEase",
			Width:         ui.CopyDialogWidth,
			Height:        ui.CopyDialogHeight(""),
			X:             display.WorkArea.X + (display.WorkArea.Width-ui.CopyDialogWidth)/2,
			Y:             display.WorkArea.Y + display.WorkArea.Height - ui.CopyDialogHeight("") - 16,
			Frameless:     true,
			Transparent:   true,
			DisableShadow: true,
			AlwaysOnTop:   true,
			SkipTaskbar:   true,
			DisableResize: true,
			Hidden:        true,
			Content:       goui.View(app.copyDialog.View),
		})
		app.cancelWin = mygo.NewWindow(mygo.WindowOptions{
			Title:         "SayEase",
			Width:         ui.CancelDialogWidth,
			Height:        ui.CancelDialogHeight,
			X:             display.WorkArea.X + (display.WorkArea.Width-ui.CancelDialogWidth)/2,
			Y:             display.WorkArea.Y + display.WorkArea.Height - ui.CancelDialogHeight - 16,
			Frameless:     true,
			Transparent:   true,
			DisableShadow: true,
			AlwaysOnTop:   true,
			SkipTaskbar:   true,
			DisableResize: true,
			Hidden:        true,
			Content:       goui.View(app.cancelDialog.View),
		})
		app.updateWin = mygo.NewWindow(mygo.WindowOptions{
			Title:         "SayEase Update",
			Width:         ui.UpdateDialogWidth,
			Height:        ui.UpdateDialogHeight,
			X:             display.WorkArea.X + (display.WorkArea.Width-ui.UpdateDialogWidth)/2,
			Y:             display.WorkArea.Y + display.WorkArea.Height - ui.UpdateDialogHeight - 16,
			Frameless:     true,
			Transparent:   true,
			DisableShadow: true,
			AlwaysOnTop:   true,
			SkipTaskbar:   true,
			DisableResize: true,
			Hidden:        true,
			Content:       goui.View(app.updateDialog.View),
		})
		app.tray, _ = mygo.NewTray(mygo.TrayOptions{
			Icon:    trayIcon(),
			ToolTip: "SayEase",
			Menu:    buildTrayMenu(app),
		})
		if err := applink.RegisterCurrentExecutable(); err != nil {
			logLine("protocol registration: %v", err)
		}
		if !cfg.OnboardingDone || cfg.AccountToken == "" {
			if cfg.OnboardingDone && app.onboarding != nil {
				app.onboarding.ShowSignIn()
			}
			app.openOnboarding()
		}
		if launchURL != "" {
			app.handleProtocol(launchURL)
		} else {
			go app.refreshUsage()
		}
		audio.PlayReady(cfg.SoundMuted)
		app.startUpdater(dataDir)
	})
	mygo.App.OnWindowAllClosed(func() {})
	go dictate(app, hook)
	if err := mygo.App.Run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func (s *shell) loadInitialModel() error {
	s.mu.Lock()
	active := s.cfg.ActiveModel
	starter := s.models.StarterModel
	s.mu.Unlock()

	for _, id := range []string{active, starter} {
		spec, ok := s.models.Lookup(id)
		if !ok {
			continue
		}
		st := s.mgr.Status(spec)
		if !st.Installed {
			continue
		}
		if err := s.localASR.Load(context.Background(), spec, st.Dir); err == nil {
			s.mu.Lock()
			s.cfg.ActiveModel = id
			s.mu.Unlock()
			return nil
		}
	}
	return fmt.Errorf("no local fallback installed")
}

const defaultGoogleClientID = "317632331992-4v1ud29pn7f65b0vlf5nvvbhf2ar0l28.apps.googleusercontent.com"

func (s *shell) startEmailSignIn(email string) {
	s.mu.Lock()
	apiBase := s.cfg.APIBase
	installID := s.cfg.InstallID
	s.mu.Unlock()
	if s.onboarding != nil {
		s.onboarding.SetEmailBusy(true)
	}
	s.setStatus("Sending a sign-in code…", false)
	s.syncSettings()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	client := &auth.Email{APIBase: apiBase, InstallID: installID}
	if err := client.Start(ctx, email); err != nil {
		logLine("email sign-in start error: %v", err)
		if s.onboarding != nil {
			s.onboarding.SetEmailBusy(false)
		}
		s.setStatus(err.Error(), true)
		s.syncSettings()
		return
	}
	if s.onboarding != nil {
		s.onboarding.ShowEmailCode()
	}
	s.setStatus("", false)
	s.syncSettings()
	go s.tickEmailCodeCountdown()
}

func (s *shell) tickEmailCodeCountdown() {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for range ticker.C {
		if s.onboarding == nil || !s.onboarding.EmailCodeMode() {
			return
		}
		if s.onboardWin != nil && !s.onboardWin.IsDestroyed() {
			s.onboardWin.Invalidate()
		}
	}
}

func (s *shell) verifyEmailSignIn(email, code string) {
	s.mu.Lock()
	apiBase := s.cfg.APIBase
	installID := s.cfg.InstallID
	s.mu.Unlock()
	if s.onboarding != nil {
		s.onboarding.SetEmailBusy(true)
	}
	s.setStatus("Verifying your code…", false)
	s.syncSettings()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	client := &auth.Email{APIBase: apiBase, InstallID: installID}
	identity, err := client.Verify(ctx, email, code)
	if err != nil {
		logLine("email sign-in verify error: %v", err)
		if s.onboarding != nil {
			s.onboarding.SetEmailBusy(false)
		}
		s.setStatus(err.Error(), true)
		s.syncSettings()
		return
	}
	if s.onboarding != nil {
		s.onboarding.SetEmailBusy(false)
	}
	s.mu.Lock()
	s.cfg.AccountEmail = identity.Email
	s.cfg.AccountSubject = identity.Subject
	s.cfg.AccountToken = identity.Token
	s.cfg.AuthProvider = identity.Provider
	_ = core.SaveUserConfig(s.cfgPath, s.cfg)
	s.mu.Unlock()
	if s.remoteASR != nil {
		s.remoteASR.SetAccountToken(identity.Token)
	}
	s.setStatus("Signed in as "+identity.Email, false)
	mygo.RunOnMain(func() { s.resumeAfterSignIn() })
	go s.refreshUsage()
}

func (s *shell) signIn(providerID string) {
	if providerID != "google" {
		return
	}
	clientID := os.Getenv("SAYEASE_GOOGLE_CLIENT_ID")
	if clientID == "" {
		clientID = defaultGoogleClientID
	}
	s.mu.Lock()
	apiBase := s.cfg.APIBase
	installID := s.cfg.InstallID
	s.mu.Unlock()
	provider := &auth.Google{
		ClientID:         clientID,
		ExchangeEndpoint: apiBase + "/v1/auth/google/exchange",
		InstallID:        installID,
		OpenBrowser: func(rawURL string) error {
			return exec.Command("rundll32", "url.dll,FileProtocolHandler", rawURL).Start()
		},
		AfterAuth: func(identity auth.Identity) error {
			s.mu.Lock()
			s.cfg.AccountEmail = identity.Email
			s.cfg.AccountSubject = identity.Subject
			s.cfg.AccountToken = identity.Token
			s.cfg.AuthProvider = identity.Provider
			err := core.SaveUserConfig(s.cfgPath, s.cfg)
			s.mu.Unlock()
			if err != nil {
				return err
			}
			if s.remoteASR != nil {
				s.remoteASR.SetAccountToken(identity.Token)
			}
			return nil
		},
	}
	s.setStatus("Opening Google sign-in in your browser…", false)
	s.syncSettings()

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()
	identity, err := provider.SignIn(ctx)
	if err != nil {
		logLine("google sign-in error: %v", err)
		s.setStatus(err.Error(), true)
		mygo.RunOnMain(func() {
			s.openOnboarding()
			s.bringOnboardingFront()
			s.syncSettings()
		})
		return
	}
	s.setStatus("Signed in as "+identity.Email, false)
	mygo.RunOnMain(func() { s.prepareAfterSignIn() })
	go s.refreshUsage()
}

func (s *shell) prepareAfterSignIn() {
	s.mu.Lock()
	done := s.cfg.OnboardingDone
	signedIn := s.cfg.AccountToken != "" && s.cfg.AccountEmail != ""
	s.mu.Unlock()
	if !signedIn {
		if s.onboarding != nil {
			s.onboarding.ShowSignIn()
		}
		s.syncSettings()
		return
	}
	if !done && s.onboarding != nil && s.onboarding.Step() == ui.StepSignIn {
		s.onboarding.AdvanceToPrivacy()
	}
	s.syncSettings()
}

func (s *shell) resumeAfterSignIn() {
	s.prepareAfterSignIn()
	s.mu.Lock()
	done := s.cfg.OnboardingDone
	signedIn := s.cfg.AccountToken != "" && s.cfg.AccountEmail != ""
	s.mu.Unlock()
	if !signedIn {
		s.openOnboarding()
		s.bringOnboardingFront()
		return
	}
	if done {
		if s.onboardWin != nil && !s.onboardWin.IsDestroyed() {
			s.onboardWin.Hide()
		}
		s.openDashboard("settings")
		if s.dashWin != nil && !s.dashWin.IsDestroyed() {
			s.dashWin.Restore()
			s.dashWin.Show()
			s.dashWin.SetAlwaysOnTop(true)
			s.dashWin.SetAlwaysOnTop(false)
			s.dashWin.Focus()
		}
		s.syncTrayMenu()
		s.syncSettings()
		return
	}
	s.openOnboarding()
	s.bringOnboardingFront()
	s.syncSettings()
}

func (s *shell) bringOnboardingFront() {
	if s.onboardWin == nil || s.onboardWin.IsDestroyed() {
		return
	}
	s.onboardWin.Restore()
	s.onboardWin.Show()
	s.onboardWin.SetAlwaysOnTop(true)
	s.onboardWin.SetAlwaysOnTop(false)
	s.onboardWin.Focus()
	s.onboardWin.Invalidate()
	s.syncTrayMenu()
}

func (s *shell) toggleTheme(theme string) {
	ui.SetTheme(theme)
	s.mu.Lock()
	s.cfg.Theme = ui.ThemeName()
	_ = core.SaveUserConfig(s.cfgPath, s.cfg)
	s.mu.Unlock()
	s.syncSettings()
}

func (s *shell) finishOnboarding() {
	s.stopMicPreview()
	s.mu.Lock()
	s.cfg.OnboardingDone = true
	_ = core.SaveUserConfig(s.cfgPath, s.cfg)
	s.mu.Unlock()
	if s.onboardWin != nil && !s.onboardWin.IsDestroyed() {
		s.onboardWin.Hide()
	}
	s.syncTrayMenu()
}

func (s *shell) chooseOnboardingPlan(plan string) {
	s.onboarding.SetCheckoutStatus("Opening checkout…", false)
	if s.onboardWin != nil && !s.onboardWin.IsDestroyed() {
		s.onboardWin.Invalidate()
	}
	url, err := s.createCheckout(plan)
	if err != nil {
		logLine("checkout: %v", err)
		s.onboarding.SetCheckoutStatus("Checkout could not be opened. Please try again.", true)
		if s.onboardWin != nil && !s.onboardWin.IsDestroyed() {
			s.onboardWin.Invalidate()
		}
		return
	}
	s.openURL(checkoutLaunchURL(url))
	s.onboarding.SetCheckoutStatus("Finish payment in the browser, then choose Open SayEase.", false)
	if s.onboardWin != nil && !s.onboardWin.IsDestroyed() {
		s.onboardWin.Invalidate()
	}
}

func (s *shell) handleProtocol(raw string) {
	if !applink.IsOnboarding(raw) || s.onboarding == nil {
		return
	}
	if applink.WantsAccountSwitch(raw) {
		s.signOutLocal()
		s.onboarding.ShowSignIn()
		s.openOnboarding()
		s.bringOnboardingFront()
		go s.signIn("google")
		return
	}
	s.mu.Lock()
	done := s.cfg.OnboardingDone
	signedIn := s.cfg.AccountToken != "" && s.cfg.AccountEmail != ""
	s.mu.Unlock()
	go s.refreshUsage()
	step := s.onboarding.Step()
	if signedIn && step != ui.StepDone {
		s.resumeAfterSignIn()
		return
	}
	if step == ui.StepDone || (step == ui.StepSignIn && !done) {
		s.onboarding.ShowWelcome()
	}
	if s.onboardWin != nil && !s.onboardWin.IsDestroyed() {
		s.bringOnboardingFront()
		return
	}
	if !done {
		s.openOnboarding()
	}
}

func (s *shell) createCheckout(plan string) (string, error) {
	s.mu.Lock()
	apiBase := s.cfg.APIBase
	s.mu.Unlock()
	body, err := json.Marshal(map[string]string{"plan": plan})
	if err != nil {
		return "", err
	}
	req, err := http.NewRequest(http.MethodPost, apiBase+"/v1/checkout", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	s.applyAuthHeaders(req)
	client := &http.Client{Timeout: 20 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	var payload struct {
		URL string `json:"url"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return "", err
	}
	if resp.StatusCode != http.StatusOK || payload.URL == "" {
		return "", fmt.Errorf("status %d", resp.StatusCode)
	}
	return payload.URL, nil
}

func (s *shell) openUpgrade() {
	if s.onboarding == nil {
		return
	}
	s.onboarding.ShowPricing()
	s.openOnboarding()
	if s.onboardWin != nil && !s.onboardWin.IsDestroyed() {
		s.onboardWin.Invalidate()
	}
}

func (s *shell) openOnboarding() {
	s.syncSettings()
	if s.onboardWin != nil && !s.onboardWin.IsDestroyed() {
		s.onboardWin.Show()
		s.syncTrayMenu()
		return
	}
	s.onboardWin = mygo.NewWindow(mygo.WindowOptions{
		Title:     "Welcome to SayEase",
		Width:     940,
		Height:    620,
		MinWidth:  840,
		MinHeight: 560,
		Content:   goui.View(s.onboarding.View),
	})
	s.onboardWin.OnClosed(func() {
		s.stopMicPreview()
		s.mu.Lock()
		done := s.cfg.OnboardingDone
		s.mu.Unlock()
		// Upgrade reuses this window. After setup is finished, closing it
		// should not leave Welcome / Setup parked on the plan step.
		if done && s.onboarding != nil && s.onboarding.Step() == ui.StepDone {
			s.onboarding.ShowWelcome()
		}
		s.syncTrayMenu()
	})
	s.onboardWin.Show()
	s.syncTrayMenu()
}

func (s *shell) onOnboardingStep(step int) {
	if step == ui.StepMicTest {
		s.restartMicPreview()
	} else {
		s.stopMicPreview()
	}
	s.syncSettings()
}

func (s *shell) restartMicPreview() {
	s.stopMicPreview()
	s.mu.Lock()
	mic := s.cfg.Microphone
	s.mu.Unlock()
	cap, err := audio.Start(mic)
	if err != nil {
		logLine("mic preview error: %v", err)
		return
	}
	s.mu.Lock()
	s.micPreview = cap
	s.mu.Unlock()
}

func (s *shell) stopMicPreview() {
	s.mu.Lock()
	cap := s.micPreview
	s.micPreview = nil
	s.mu.Unlock()
	if cap != nil {
		_, _ = cap.Stop()
	}
	if s.onboarding != nil {
		s.onboarding.SetMicLevel(0)
	}
}

func (s *shell) onboardingVisibleStep() (int, bool) {
	if s.onboarding == nil || s.onboardWin == nil || s.onboardWin.IsDestroyed() || !s.onboardWin.IsVisible() {
		return -1, false
	}
	return s.onboarding.Step(), true
}

func (s *shell) openMain(tab string) {
	go s.refreshUsage()
	s.mu.Lock()
	done := s.cfg.OnboardingDone
	signedIn := s.cfg.AccountToken != "" && s.cfg.AccountEmail != ""
	s.mu.Unlock()
	if !done || !signedIn {
		if done && s.onboarding != nil {
			s.onboarding.ShowSignIn()
		}
		s.hideDashboard()
		s.openOnboarding()
		s.bringOnboardingFront()
		return
	}
	s.openDashboard(tab)
}

func (s *shell) hideDashboard() {
	if s.dashWin != nil && !s.dashWin.IsDestroyed() {
		s.dashWin.Hide()
	}
}

func (s *shell) openDashboard(tab string) {
	if s.dashboard != nil && tab != "" {
		s.dashboard.SetTab(tab)
	}
	s.syncSettings()
	if s.dashWin != nil && !s.dashWin.IsDestroyed() {
		s.dashWin.Show()
		return
	}
	s.dashWin = mygo.NewWindow(mygo.WindowOptions{
		Title:     "SayEase",
		Width:     860,
		Height:    620,
		MinWidth:  720,
		MinHeight: 500,
		Content:   goui.View(s.dashboard.View),
	})
	s.dashWin.Show()
}

func (s *shell) toggleStartup(enabled bool) {
	if err := autostart.SetEnabled(enabled); err != nil {
		s.setStatus("Could not update startup setting: "+err.Error(), true)
	} else if enabled {
		s.setStatus("SayEase will launch automatically when you sign in.", false)
	} else {
		s.setStatus("Launch at startup disabled.", false)
	}
	s.syncSettings()
}

func (s *shell) toggleSound(muted bool) {
	s.mu.Lock()
	s.cfg.SoundMuted = muted
	_ = core.SaveUserConfig(s.cfgPath, s.cfg)
	s.mu.Unlock()
	if !muted {
		audio.PlayStart(false)
	}
	s.syncSettings()
}

func (s *shell) openURL(rawURL string) {
	_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", rawURL).Start()
}

func (s *shell) signedIn() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.cfg.AccountToken != "" && s.cfg.AccountEmail != ""
}

func (s *shell) applyAuthHeaders(req *http.Request) {
	s.mu.Lock()
	installID := s.cfg.InstallID
	token := s.cfg.AccountToken
	s.mu.Unlock()
	req.Header.Set("X-Install-Id", installID)
	req.Header.Set("X-SayEase-Platform", "windows")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
}

func (s *shell) signOutLocal() {
	s.mu.Lock()
	apiBase := s.cfg.APIBase
	token := s.cfg.AccountToken
	s.cfg.AccountEmail = ""
	s.cfg.AccountSubject = ""
	s.cfg.AccountToken = ""
	s.cfg.AuthProvider = ""
	_ = core.SaveUserConfig(s.cfgPath, s.cfg)
	s.plan = "free"
	s.billingPlan = ""
	s.proUntil = ""
	s.usagePct = 0
	s.mu.Unlock()
	if s.remoteASR != nil {
		s.remoteASR.SetAccountToken("")
	}
	if apiBase != "" && token != "" {
		go func() {
			req, err := http.NewRequest(http.MethodPost, apiBase+"/v1/auth/sign-out", nil)
			if err != nil {
				return
			}
			req.Header.Set("Authorization", "Bearer "+token)
			resp, err := (&http.Client{Timeout: 8 * time.Second}).Do(req)
			if err == nil {
				resp.Body.Close()
			}
		}()
	}
}

func (s *shell) signOut() {
	s.signOutLocal()
	s.setStatus("", false)
	mygo.RunOnMain(func() {
		if s.onboarding != nil {
			s.onboarding.ShowSignIn()
		}
		s.hideDashboard()
		s.openOnboarding()
		s.bringOnboardingFront()
		s.syncSettings()
	})
}

func (s *shell) refreshUsage() string {
	s.mu.Lock()
	apiBase := s.cfg.APIBase
	installID := s.cfg.InstallID
	token := s.cfg.AccountToken
	s.mu.Unlock()
	if apiBase == "" || installID == "" || token == "" {
		s.mu.Lock()
		s.plan = "free"
		s.billingPlan = ""
		s.proUntil = ""
		s.usagePct = 0
		s.mu.Unlock()
		return ""
	}
	client := &http.Client{Timeout: 8 * time.Second}
	req, err := http.NewRequest(http.MethodGet, apiBase+"/v1/status", nil)
	if err != nil {
		return ""
	}
	s.applyAuthHeaders(req)
	resp, err := client.Do(req)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return ""
	}
	var payload struct {
		Plan        string  `json:"plan"`
		ProUntil    *string `json:"proUntil"`
		UsedSeconds float64 `json:"usedSeconds"`
		FreeSeconds float64 `json:"freeSeconds"`
		Purchase    *struct {
			Plan *string `json:"plan"`
		} `json:"purchase"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return ""
	}
	pct := 0
	if payload.FreeSeconds > 0 {
		pct = int((payload.UsedSeconds / payload.FreeSeconds) * 100)
		if pct > 100 {
			pct = 100
		}
	}
	s.mu.Lock()
	if payload.Plan == "pro" {
		s.plan = "pro"
		if payload.Purchase != nil && payload.Purchase.Plan != nil {
			s.billingPlan = *payload.Purchase.Plan
		} else {
			s.billingPlan = ""
		}
		if payload.ProUntil != nil {
			s.proUntil = *payload.ProUntil
		} else {
			s.proUntil = ""
		}
	} else {
		s.plan = "free"
		s.billingPlan = ""
		s.proUntil = ""
	}
	s.usagePct = pct
	plan := s.plan
	s.mu.Unlock()
	s.syncSettings()
	return plan
}

func (s *shell) clearHistory() {
	h, _ := core.ClearHistory(s.historyPath)
	s.mu.Lock()
	s.history = h
	s.mu.Unlock()
	s.syncSettings()
}

func (s *shell) recordHistory(text string) {
	h, err := core.AppendHistory(s.historyPath, text, time.Now())
	if err != nil {
		return
	}
	s.mu.Lock()
	s.history = h
	s.mu.Unlock()
	s.syncSettings()
}

func (s *shell) setStatus(msg string, isErr bool) {
	s.mu.Lock()
	s.statusMsg = msg
	s.statusErr = isErr
	s.mu.Unlock()
	if s.dashboard != nil {
		s.dashboard.SetStatus(msg, isErr)
	}
}

func (s *shell) syncSettings() {
	s.mu.Lock()
	cfg := s.cfg
	plan := s.plan
	billingPlan := s.billingPlan
	proUntil := s.proUntil
	usagePct := s.usagePct
	languages := s.languages
	statusMsg := s.statusMsg
	statusErr := s.statusErr
	s.mu.Unlock()

	var mics []string
	if devs, err := audio.ListDevices(); err == nil {
		for _, d := range devs {
			mics = append(mics, d.Name)
		}
	}
	if s.dashboard != nil {
		s.dashboard.Update(cfg.UILocale, languages.Languages, cfg.Language, mics, cfg.Microphone, cfg.Vocabulary, cfg.AccountEmail, plan, usagePct, autostart.IsEnabled(), cfg.SoundMuted, billingPlan, proUntil)
	}
	if s.onboarding != nil {
		email := cfg.AccountEmail
		if cfg.AccountToken == "" {
			email = ""
		}
		s.onboarding.Update(email, statusMsg, statusErr, mics, cfg.Microphone)
	}
	if s.dashWin != nil && !s.dashWin.IsDestroyed() {
		s.dashWin.Invalidate()
	}
	if s.onboardWin != nil && !s.onboardWin.IsDestroyed() {
		s.onboardWin.Invalidate()
	}
}

func (s *shell) selectUILocale(locale string) {
	ui.SetLocale(locale)
	s.mu.Lock()
	s.cfg.UILocale = ui.Locale()
	_ = core.SaveUserConfig(s.cfgPath, s.cfg)
	s.mu.Unlock()
	s.setStatus(ui.T("Interface language updated.", "界面语言已更新。"), false)
	s.syncSettings()
}

func (s *shell) selectLanguage(code string) {
	s.mu.Lock()
	s.cfg.Language = code
	_ = core.SaveUserConfig(s.cfgPath, s.cfg)
	s.mu.Unlock()
	s.setStatus(ui.T("Dictation language updated.", "听写语言已更新。"), false)
	s.syncSettings()
}

func (s *shell) selectMic(name string) {
	s.mu.Lock()
	s.cfg.Microphone = name
	_ = core.SaveUserConfig(s.cfgPath, s.cfg)
	s.mu.Unlock()
	label := name
	if label == "" {
		label = "System Default"
	}
	s.setStatus("Microphone set to "+label, false)
	s.syncSettings()
}

func (s *shell) saveVocabulary(terms []string) {
	s.mu.Lock()
	s.cfg.Vocabulary = terms
	_ = core.SaveUserConfig(s.cfgPath, s.cfg)
	s.mu.Unlock()
	s.syncSettings()
}

func (s *shell) saveNudgeDates(amDate, pmDate string) {
	s.mu.Lock()
	s.cfg.LastNudgeAM = amDate
	s.cfg.LastNudgePM = pmDate
	_ = core.SaveUserConfig(s.cfgPath, s.cfg)
	s.mu.Unlock()
}

func (s *shell) runtimePipeline() (core.UserConfig, core.HybridRouter, []string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var fillers []string
	if lang, ok := s.languages.Lookup(s.cfg.Language); ok {
		fillers = lang.Fillers
	}
	router := core.HybridRouter{
		Policy:    s.cfg.RoutingPolicy,
		Remote:    s.remoteASR,
		Local:     s.localASR,
		Formatter: s.remoteASR,
	}
	return s.cfg, router, fillers
}

func (s *shell) syncTrayMenu() {
	if s.tray == nil {
		return
	}
	if _, visible := s.onboardingVisibleStep(); visible {
		s.tray.SetMenu(mygo.NewMenu([]*mygo.MenuItem{{Role: mygo.RoleQuit}}))
		return
	}
	s.tray.SetMenu(buildTrayMenu(s))
}

func buildTrayMenu(app *shell) *mygo.Menu {
	micItems := []*mygo.MenuItem{
		{
			Label:   "System Default",
			Type:    mygo.MenuItemRadio,
			Checked: app.cfg.Microphone == "",
			Click:   func(*mygo.MenuItem, *mygo.Window) { app.selectMic("") },
		},
	}
	if devs, err := audio.ListDevices(); err == nil {
		for _, d := range devs {
			name := d.Name
			label := name
			if d.IsDefault {
				label += " (Default)"
			}
			micItems = append(micItems, &mygo.MenuItem{
				Label:   label,
				Type:    mygo.MenuItemRadio,
				Checked: app.cfg.Microphone == name,
				Click:   func(*mygo.MenuItem, *mygo.Window) { app.selectMic(name) },
			})
		}
	}
	items := append(app.updateMenuItems(),
		&mygo.MenuItem{Label: "Open SayEase", Click: func(*mygo.MenuItem, *mygo.Window) { app.openMain("settings") }},
		&mygo.MenuItem{Label: "Account", Click: func(*mygo.MenuItem, *mygo.Window) { app.openMain("account") }},
		&mygo.MenuItem{Label: "Welcome / Setup…", Click: func(*mygo.MenuItem, *mygo.Window) { app.openOnboarding() }},
		&mygo.MenuItem{Label: "Microphone", Submenu: micItems},
		mygo.Separator(),
		&mygo.MenuItem{Role: mygo.RoleQuit},
	)
	return mygo.NewMenu(items)
}

// armedCapture is a microphone stream opened on key-down, before the tap is
// confirmed on key-up, so words spoken right as the key is pressed are kept.
type armedCapture struct {
	done chan armedResult
}

type armedResult struct {
	capture *audio.Capture
	err     error
	ready   time.Time
}

func armCapture(mic string) *armedCapture {
	a := &armedCapture{done: make(chan armedResult, 1)}
	go func() {
		c, err := audio.Start(mic)
		a.done <- armedResult{capture: c, err: err, ready: time.Now()}
	}()
	return a
}

// discard releases the chime stream and closes the microphone once it has
// finished opening. It never blocks.
func (a *armedCapture) discard() {
	audio.StopSound()
	go func() {
		if r := <-a.done; r.capture != nil {
			_, _ = r.capture.Stop()
		}
	}()
}

func dictate(app *shell, hook *holdkey.Hook) {
	app.mu.Lock()
	nudge := core.NewTypingNudge(app.cfg.LastNudgeAM, app.cfg.LastNudgePM)
	app.mu.Unlock()

	var rec *audio.Capture
	var stream *core.StreamSession
	var lastStreamPoll time.Time
	var held bool
	var pressedAt time.Time
	var target uintptr
	var sceneHint string
	var cursorCtx string
	var cursorCtxDone <-chan string
	var smoothBands [ui.PillBarCount]float32
	var silentSince time.Time
	var showFinishHint bool
	var armed *armedCapture
	// pending* describe a start whose capsule is already visible but whose
	// microphone is still opening (slow devices only).
	var pendingArm *armedCapture
	var pendingDone <-chan armedResult
	var cueAt time.Time

	type canceledUtterance struct {
		samples   []float32
		devName   string
		target    uintptr
		sceneHint string
	}
	type processOutcome struct {
		gen     int
		cfg     core.UserConfig
		text    string
		raw     string
		err     error
		startP  float32
		peak    float32
		inferMs int64
		meta    string
		ctxLen  int
		samples int
		trimmed int
		devName string
	}
	var canceled *canceledUtterance
	var cancelUntil time.Time
	var processing bool
	var jobGen int
	var jobCancel context.CancelFunc
	var jobProgDone chan struct{}
	var jobProgStopped chan struct{}
	var jobSamples []float32
	var jobDev string
	processDone := make(chan processOutcome, 4)

	cancelRecording := func() {
		audio.StopSound()
		if armed != nil {
			armed.discard()
			armed = nil
		}
		if pendingArm != nil {
			pendingArm.discard()
			pendingArm, pendingDone = nil, nil
			app.hide()
		}
		if rec == nil {
			return
		}
		_, _ = rec.Stop()
		rec = nil
		smoothBands = [ui.PillBarCount]float32{}
		silentSince = time.Time{}
		showFinishHint = false
		app.hide()
	}

	showCapsule := func() {
		smoothBands = [ui.PillBarCount]float32{}
		silentSince = time.Time{}
		showFinishHint = false
		app.pill.SetListening(nil, false)
		app.show()
		if app.win != nil {
			app.win.Invalidate()
		}
	}

	// attachMic hands the microphone to the dictation once it is really open.
	// The capsule and chime already fired together at the click.
	attachMic := func(res armedResult) {
		pendingArm, pendingDone = nil, nil
		if res.err != nil {
			logLine("mic start error: %v", res.err)
			audio.StopSound()
			app.hide()
			return
		}
		rec = res.capture
		lastStreamPoll = time.Time{}
		cfg, _, _ := app.runtimePipeline()
		if app.remoteASR != nil && cfg.EnableChunkASR && (cfg.RoutingPolicy == core.RouteCloudFirst || cfg.RoutingPolicy == core.RouteCloudOnly || cfg.RoutingPolicy == "") {
			stream = core.NewStreamSession(context.Background(), app.remoteASR.RawTranscriber(), app.remoteASR, core.TranscribeRequest{
				Language:      cfg.Language,
				Hotwords:      cfg.Vocabulary,
				SceneHint:     sceneHint,
				CursorContext: cursorCtx,
			})
		} else {
			stream = nil
		}
		logLine("start timing: capsule+chime %v after key-down, mic ready %v after key-down (%v after the cue)", cueAt.Sub(pressedAt), res.ready.Sub(pressedAt), res.ready.Sub(cueAt))
		go app.remoteASR.Warmup()
	}

	stopProgress := func() {
		if jobProgDone != nil {
			close(jobProgDone)
			jobProgDone = nil
		}
		if jobProgStopped != nil {
			<-jobProgStopped
			jobProgStopped = nil
		}
	}

	animatePillFinish := func(startP float32) {
		const finishSteps = 9
		for i := 1; i <= finishSteps; i++ {
			frac := float32(i) / float32(finishSteps)
			eased := 1 - (1-frac)*(1-frac)
			p := startP + (1.0-startP)*eased
			if i < finishSteps-2 {
				app.pill.SetProcessing(p)
			} else {
				app.pill.SetDone(p)
			}
			if app.win != nil {
				app.win.Invalidate()
			}
			time.Sleep(16 * time.Millisecond)
		}
		app.hide()
	}

	deliverTranscript := func(text string, pasteTarget uintptr) {
		app.recordHistory(text)
		go app.refreshUsage()
		// If user is on the interactive Slack/Gmail onboarding step, insert directly so focus is never missed.
		if step, visible := app.onboardingVisibleStep(); visible && (step == ui.StepSlack || step == ui.StepGmail) {
			if step == ui.StepSlack {
				app.onboarding.SetSlackText(text)
			} else {
				app.onboarding.SetGmailText(text)
			}
			app.onboardWin.Invalidate()
			return
		}
		if !injector.CaretScreenPos().OK {
			logLine("no input field; showing copy dialog")
			app.showCopyDialog(text)
			return
		}
		if injector.Focus(pasteTarget) {
			time.Sleep(50 * time.Millisecond)
		}
		if err := injector.Paste(text); err != nil {
			logLine("paste: %v", err)
		} else {
			logLine("pasted: %s", text)
		}
	}

	discardCanceled := func() {
		canceled = nil
		cancelUntil = time.Time{}
		app.hideCancelDialog()
	}

	offerCancelUndo := func(job *canceledUtterance) {
		if job == nil || len(job.samples) == 0 {
			return
		}
		canceled = job
		cancelUntil = time.Now().Add(5 * time.Second)
		app.showCancelDialog()
		logLine("dictation canceled; undo available for 5s samples=%d", len(job.samples))
	}

	startProcessing := func(samples []float32, devName string, pasteTarget uintptr, scene string, activeStream *core.StreamSession) {
		discardCanceled()
		cfg, router, fillers := app.runtimePipeline()
		if !audio.HasSpeech(samples) {
			if activeStream != nil {
				activeStream.Cancel()
			}
			logLine("skipped: no speech detected device=%q samples=%d", devName, len(samples))
			audio.FinishProgressSound(cfg.SoundMuted)
			animatePillFinish(0.08)
			return
		}

		trimmed := audio.TrimSilence(samples)
		target = pasteTarget
		sceneHint = scene
		jobSamples = append([]float32(nil), samples...)
		jobDev = devName

		// Full-capsule progress fill (60fps) + real-time progress-coupled audio synth.
		estSec := 0.9 + float64(len(trimmed))/16000.0*0.14
		if estSec < 1.0 {
			estSec = 1.0
		}
		if estSec > 2.6 {
			estSec = 2.6
		}

		var progMu sync.Mutex
		var curProg float32 = 0.06
		app.pill.SetProcessing(curProg)
		app.show()
		if app.win != nil {
			app.win.Invalidate()
		}
		audio.StartProgressSound(curProg, cfg.SoundMuted)

		progDone := make(chan struct{})
		progStopped := make(chan struct{})
		jobProgDone = progDone
		jobProgStopped = progStopped
		go func() {
			defer close(progStopped)
			started := time.Now()
			t := time.NewTicker(16 * time.Millisecond)
			defer t.Stop()
			for {
				select {
				case <-progDone:
					return
				case now := <-t.C:
					elapsed := now.Sub(started).Seconds()
					// Smooth exponential approach tuned to utterance length: reaches ~63% at estSec, caps at 92%.
					p := float32(0.06 + 0.86*(1.0-math.Exp(-elapsed/estSec)))
					progMu.Lock()
					curProg = p
					progMu.Unlock()
					app.pill.SetProcessing(p)
					audio.SetProgressSound(p)
					if app.win != nil {
						app.win.Invalidate()
					}
				}
			}
		}()

		var peak float32
		for _, s := range trimmed {
			if s < 0 {
				s = -s
			}
			if s > peak {
				peak = s
			}
		}

		processing = true
		jobGen++
		gen := jobGen
		ctx, cancel := context.WithCancel(context.Background())
		jobCancel = cancel
		activeCtxDone := cursorCtxDone
		cursorCtxDone = nil
		go func() {
			localCtx := cursorCtx
			if activeCtxDone != nil {
				select {
				case c := <-activeCtxDone:
					localCtx = c
				case <-time.After(80 * time.Millisecond):
				}
			}
			req := core.TranscribeRequest{
				PCM16k:        trimmed,
				Language:      cfg.Language,
				Hotwords:      cfg.Vocabulary,
				SceneHint:     scene,
				CursorContext: localCtx,
			}
			var result core.TranscribeResult
			var err error
			usedStream := false
			if activeStream != nil && activeStream.HasChunks() {
				result, usedStream, err = activeStream.Finish(ctx, samples, req)
				if err != nil && ctx.Err() == nil {
					logLine("stream finish failed; falling back to single-shot: %v", err)
					usedStream = false
				}
			} else if activeStream != nil {
				activeStream.Cancel()
			}
			if !usedStream {
				result, err = router.Transcribe(ctx, req)
			} else {
				logLine("streamed dictation completed stop->paste_ready=%dms", result.InferMs)
			}
			if ctx.Err() != nil {
				err = ctx.Err()
			}
			progMu.Lock()
			startP := curProg
			progMu.Unlock()
			text := result.Text
			if err == nil && text != "" {
				if cfg.RoutingPolicy == core.RouteLocalOnly {
					text = core.CleanTranscript(result.Text, fillers, cfg.Vocabulary)
				} else {
					text = core.ApplyVocabulary(text, cfg.Vocabulary)
				}
			}
			processDone <- processOutcome{
				gen:     gen,
				cfg:     cfg,
				text:    text,
				raw:     result.Text,
				err:     err,
				startP:  startP,
				peak:    peak,
				inferMs: result.InferMs,
				meta:    result.Meta,
				ctxLen:  len(localCtx),
				samples: len(samples),
				trimmed: len(trimmed),
				devName: devName,
			}
		}()
	}

	finishRecording := func() {
		if rec == nil {
			return
		}
		activeStream := stream
		stream = nil
		devName := rec.DeviceName()
		samples, err := rec.Stop()
		rec = nil
		smoothBands = [ui.PillBarCount]float32{}
		silentSince = time.Time{}
		showFinishHint = false
		if err != nil {
			if activeStream != nil {
				activeStream.Cancel()
			}
			audio.StopSound()
			app.hide()
			logLine("mic stop error: %v", err)
			return
		}
		startProcessing(samples, devName, target, sceneHint, activeStream)
	}

	cancelActiveDictation := func() {
		audio.StopSound()
		if processing {
			if jobCancel != nil {
				jobCancel()
				jobCancel = nil
			}
			stopProgress()
			processing = false
			jobGen++
			app.hide()
			offerCancelUndo(&canceledUtterance{
				samples:   append([]float32(nil), jobSamples...),
				devName:   jobDev,
				target:    target,
				sceneHint: sceneHint,
			})
			return
		}
		if armed != nil {
			armed.discard()
			armed = nil
		}
		if pendingArm != nil {
			pendingArm.discard()
			pendingArm, pendingDone = nil, nil
			app.hide()
		}
		if rec == nil {
			return
		}
		if stream != nil {
			stream.Cancel()
			stream = nil
		}
		devName := rec.DeviceName()
		samples, err := rec.Stop()
		rec = nil
		smoothBands = [ui.PillBarCount]float32{}
		silentSince = time.Time{}
		showFinishHint = false
		app.hide()
		if err != nil {
			logLine("mic stop error: %v", err)
			return
		}
		offerCancelUndo(&canceledUtterance{
			samples:   samples,
			devName:   devName,
			target:    target,
			sceneHint: sceneHint,
		})
	}

	ticker := time.NewTicker(33 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			// A key held past the tap window is not a dictation tap: release the armed mic.
			if armed != nil && held && time.Since(pressedAt) > 1200*time.Millisecond {
				armed.discard()
				armed = nil
				audio.StopSound()
			}
			if rec != nil && app.win != nil {
				rawBands := rec.Bands(ui.PillBarCount)
				var maxBand float32
				for i := 0; i < ui.PillBarCount && i < len(rawBands); i++ {
					v := rawBands[i]
					if v > maxBand {
						maxBand = v
					}
					// Fast attack, smooth natural decay, snapping cleanly to exact 0 on silence
					if v > smoothBands[i] {
						smoothBands[i] = smoothBands[i]*0.22 + v*0.78
					} else {
						smoothBands[i] = smoothBands[i]*0.60 + v*0.40
						if v == 0 && smoothBands[i] < 0.015 {
							smoothBands[i] = 0
						}
					}
				}
				if maxBand > 0.08 {
					silentSince = time.Time{}
					showFinishHint = false
				} else {
					if silentSince.IsZero() {
						silentSince = time.Now()
					} else if time.Since(silentSince) >= 2*time.Second {
						showFinishHint = true
					}
				}
				app.pill.SetListening(smoothBands[:], showFinishHint)
				app.win.Invalidate()
				if stream != nil && (lastStreamPoll.IsZero() || time.Since(lastStreamPoll) >= 400*time.Millisecond) {
					lastStreamPoll = time.Now()
					stream.Poll(rec.SliceFrom)
				}
			} else if rec == nil && nudge.OnTick(time.Now()) == core.NudgeDismiss {
				app.hideNudge()
			}
			if canceled != nil && !cancelUntil.IsZero() && time.Now().After(cancelUntil) {
				discardCanceled()
			}
			app.mu.Lock()
			preview := app.micPreview
			app.mu.Unlock()
			if preview != nil && app.onboarding != nil && app.onboardWin != nil && !app.onboardWin.IsDestroyed() {
				app.onboarding.SetMicLevel(preview.Level())
				app.onboardWin.Invalidate()
			}
		case res := <-pendingDone:
			attachMic(res)
		case outcome := <-processDone:
			if outcome.gen != jobGen || !processing {
				continue
			}
			stopProgress()
			processing = false
			jobCancel = nil
			logLine("policy=%s scene=%s ctx_len=%d device=%q raw_samples=%d trimmed_samples=%d peak=%.4f infer_ms=%d meta=[%s] err=%v raw=%q target=0x%x", outcome.cfg.RoutingPolicy, sceneHint, outcome.ctxLen, outcome.devName, outcome.samples, outcome.trimmed, outcome.peak, outcome.inferMs, outcome.meta, outcome.err, outcome.raw, target)
			if outcome.err != nil {
				audio.StopSound()
				app.hide()
				continue
			}
			audio.FinishProgressSound(outcome.cfg.SoundMuted)
			if outcome.text == "" {
				animatePillFinish(outcome.startP)
				continue
			}
			go animatePillFinish(outcome.startP)
			deliverTranscript(outcome.text, target)
		case <-app.cancelUndo:
			if canceled == nil || cancelUntil.IsZero() || time.Now().After(cancelUntil) {
				discardCanceled()
				continue
			}
			job := canceled
			canceled = nil
			cancelUntil = time.Time{}
			app.hideCancelDialog()
			logLine("undo cancel; resume transcription samples=%d", len(job.samples))
			startProcessing(job.samples, job.devName, job.target, job.sceneHint, nil)
		case event := <-hook.Events():
			if event.Typing {
				if rec != nil || processing {
					continue
				}
				if _, visible := app.onboardingVisibleStep(); visible {
					continue
				}
				switch nudge.OnTypingKey(time.Now(), event.WordBreak) {
				case core.NudgeShow:
					app.saveNudgeDates(nudge.LastAMDate, nudge.LastPMDate)
					app.showNudgeAboveCaret()
				case core.NudgeDismiss:
					app.hideNudge()
				}
				continue
			}
			if step, visible := app.onboardingVisibleStep(); visible && step == ui.StepKeyTest && !event.Escape {
				if processing {
					continue
				}
				app.onboarding.SetKeyPressed(event.Down)
				app.onboardWin.Invalidate()
				continue
			}
			if event.Escape {
				// The hook reports both Esc down and up. Handle only key-down so the
				// matching key-up cannot immediately dismiss the cancel toast.
				if !event.Down {
					continue
				}
				if nudge.Showing() {
					nudge.Dismiss()
					app.hideNudge()
				}
				if canceled != nil {
					discardCanceled()
					continue
				}
				cancelActiveDictation()
				continue
			}
			if processing {
				continue
			}
			if nudge.Showing() {
				nudge.Dismiss()
				app.hideNudge()
			}
			if event.Down {
				if !held {
					held = true
					pressedAt = time.Now()
					if !app.signedIn() {
						pressedAt = time.Time{}
						mygo.RunOnMain(func() {
							if app.onboarding != nil {
								app.onboarding.ShowSignIn()
							}
							app.hideDashboard()
							app.openOnboarding()
							app.bringOnboardingFront()
							app.setStatus("Sign in to dictate.", true)
							app.syncSettings()
						})
						continue
					}
					// Arm the microphone and the chime stream now, in parallel with
					// the key press: nothing spoken during the tap is lost, and the
					// chime can sound the instant the tap is confirmed on key-up.
					if rec == nil && armed == nil && pendingArm == nil {
						app.mu.Lock()
						mic, muted := app.cfg.Microphone, app.cfg.SoundMuted
						app.mu.Unlock()
						armed = armCapture(mic)
						audio.PrepareSound(muted)
					}
				}
				continue
			}
			held = false
			if pressedAt.IsZero() || time.Since(pressedAt) > 1200*time.Millisecond {
				if armed != nil {
					armed.discard()
					armed = nil
					audio.StopSound()
				}
				continue
			}
			if pendingArm != nil {
				// A second tap while the microphone is still opening cancels the start.
				cancelRecording()
				continue
			}
			if rec == nil {
				discardCanceled()
				if !app.signedIn() {
					if armed != nil {
						armed.discard()
						armed = nil
						audio.StopSound()
					}
					continue
				}
				cfg, _, _ := app.runtimePipeline()
				a := armed
				armed = nil
				if a == nil {
					a = armCapture(cfg.Microphone) // safety net: arming was skipped
				}
				// Remember the window being typed into now, not after the mic is ready.
				target = injector.Foreground()
				sceneHint = injector.DetectWindowScene(target)
				cursorCtx = ""
				ctxCh := make(chan string, 1)
				cursorCtxDone = ctxCh
				go func() {
					ctxCh <- injector.ReadCursorContext()
				}()
				// On onboarding interactive Slack/Gmail steps, override sceneHint to match the playground card.
				if step, visible := app.onboardingVisibleStep(); visible {
					if step == ui.StepSlack {
						sceneHint = "chat"
					} else if step == ui.StepGmail {
						sceneHint = "email"
					}
				}
				// Capsule and chime fire together at the click, whether or not the
				// microphone has finished opening. The chime is queued first because
				// audio output has a little more latency than a window repaint.
				cueAt = time.Now()
				audio.PlayStart(cfg.SoundMuted)
				showCapsule()
				select {
				case res := <-a.done:
					attachMic(res)
				default:
					// Microphone still opening: attach it from the main loop when ready.
					pendingArm, pendingDone = a, a.done
				}
				continue
			}
			finishRecording()
		}
	}
}

const (
	nudgeWinWidth  = 300
	nudgeWinHeight = 40
)

func (s *shell) showNudgeAboveCaret() {
	if s.nudgeWin == nil {
		return
	}
	caret := injector.CaretScreenPos()
	display := mygo.Screen.PrimaryDisplay()
	x := display.WorkArea.X + (display.WorkArea.Width-nudgeWinWidth)/2
	y := display.WorkArea.Y + display.WorkArea.Height - 88

	if caret.OK {
		if caret.HMonitor != 0 {
			for _, d := range mygo.Screen.Displays() {
				if d.ID == int64(caret.HMonitor) {
					display = d
					break
				}
			}
		}
		scale := display.ScaleFactor
		if scale <= 0 {
			scale = 1
		}
		caretDipX := display.Bounds.X + int(math.Round(float64(caret.X-caret.MonLeft)/scale))
		caretDipY := display.Bounds.Y + int(math.Round(float64(caret.Y-caret.MonTop)/scale))
		caretDipH := int(math.Round(float64(caret.H) / scale))
		if caretDipH < 14 {
			caretDipH = 18
		}

		work := display.WorkArea
		x = caretDipX - nudgeWinWidth/2
		if x < work.X+8 {
			x = work.X + 8
		}
		if maxX := work.X + work.Width - nudgeWinWidth - 8; x > maxX {
			x = maxX
		}

		// Unified HintPill (~28px tall) sits at the bottom of the 40px canvas (4px bottom pad);
		// hover cleanly 10px above the top of the typing caret without covering the active line.
		y = caretDipY - nudgeWinHeight - 6
		if y+8 < work.Y+4 {
			// Near top edge of screen — flip cleanly below the caret.
			y = caretDipY + caretDipH + 4
		}
	}

	logLine("nudge: show src=%q caret=(%d,%d %dx%d ok=%v) bounds=(%d,%d %dx%d)", caret.Source, caret.X, caret.Y, caret.W, caret.H, caret.OK, x, y, nudgeWinWidth, nudgeWinHeight)
	s.nudgeWin.SetBounds(mygo.Rectangle{X: x, Y: y, Width: nudgeWinWidth, Height: nudgeWinHeight})
	s.nudgeWin.Invalidate()
	s.nudgeAlive = true
	s.nudgeWin.ShowInactive()
	s.nudgeWin.Invalidate()
}

func (s *shell) showCopyDialog(text string) {
	if s.copyWin == nil || s.copyWin.IsDestroyed() {
		return
	}
	s.mu.Lock()
	s.copyCloseGen++
	s.mu.Unlock()
	s.copyDialog.SetText(text)
	display := mygo.Screen.PrimaryDisplay()
	height := ui.CopyDialogHeight(text)
	x := display.WorkArea.X + (display.WorkArea.Width-ui.CopyDialogWidth)/2
	// Same bottom band as the recording capsule (capsule bottom sits 16px above the work area).
	y := display.WorkArea.Y + display.WorkArea.Height - height - 16
	s.copyWin.SetBounds(mygo.Rectangle{X: x, Y: y, Width: ui.CopyDialogWidth, Height: height})
	s.copyWin.Show()
	s.copyWin.Focus()
	s.copyWin.Invalidate()
}

func (s *shell) armCopyDialogClose() {
	s.mu.Lock()
	gen := s.copyCloseGen
	s.mu.Unlock()
	time.AfterFunc(1*time.Second, func() {
		s.mu.Lock()
		if s.copyCloseGen != gen {
			s.mu.Unlock()
			return
		}
		s.copyCloseGen++
		closeGen := s.copyCloseGen
		win := s.copyWin
		s.mu.Unlock()
		s.mu.Lock()
		if s.copyCloseGen != closeGen {
			s.mu.Unlock()
			return
		}
		s.mu.Unlock()
		if win != nil && !win.IsDestroyed() {
			win.Hide()
		}
	})
}

func (s *shell) hideCopyDialog() {
	s.mu.Lock()
	s.copyCloseGen++
	s.mu.Unlock()
	if s.copyWin != nil && !s.copyWin.IsDestroyed() {
		s.copyWin.Hide()
	}
}

func (s *shell) requestCancelUndo() {
	if s.cancelUndo == nil {
		return
	}
	select {
	case s.cancelUndo <- struct{}{}:
	default:
	}
}

func (s *shell) showCancelDialog() {
	if s.cancelWin == nil || s.cancelWin.IsDestroyed() {
		return
	}
	display := mygo.Screen.PrimaryDisplay()
	x := display.WorkArea.X + (display.WorkArea.Width-ui.CancelDialogWidth)/2
	y := display.WorkArea.Y + display.WorkArea.Height - ui.CancelDialogHeight - 16
	s.cancelWin.SetBounds(mygo.Rectangle{X: x, Y: y, Width: ui.CancelDialogWidth, Height: ui.CancelDialogHeight})
	s.cancelWin.Show()
	s.cancelWin.Focus()
	s.cancelWin.Invalidate()
}

func (s *shell) hideCancelDialog() {
	if s.cancelWin != nil && !s.cancelWin.IsDestroyed() {
		s.cancelWin.Hide()
	}
}

func (s *shell) hideNudge() {
	if s.nudgeWin != nil && s.nudgeAlive {
		s.nudgeAlive = false
		s.nudgeWin.Hide()
	}
}

func (s *shell) show() {
	if s.win != nil {
		s.alive = true
		s.yieldUpdateDialog()
		s.win.ShowInactive()
	}
}

func (s *shell) hide() {
	if s.win != nil && s.alive {
		s.alive = false
		s.win.Hide()
	}
}

func logLine(format string, args ...any) {
	file, err := os.OpenFile("sayease.log", os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return
	}
	defer file.Close()
	fmt.Fprintf(file, format+"\n", args...)
}

func trayIcon() []byte {
	const size = 32
	img := image.NewNRGBA(image.Rect(0, 0, size, size))

	// Rounded dark slate square badge (#0F172A -> #13282D) so the 4-bar teal mark
	// stays razor-sharp on both light and dark Windows taskbars.
	const rad = 7.0
	for y := 0; y < size; y++ {
		for x := 0; x < size; x++ {
			fx, fy := float64(x)+0.5, float64(y)+0.5
			if insideRoundedRect(fx, fy, 1, 1, size-2, size-2, rad) {
				t := fy / float64(size)
				r := uint8(0x0F + t*4)
				g := uint8(0x17 + t*17)
				b := uint8(0x2A + t*3)
				img.Set(x, y, color.NRGBA{R: r, G: g, B: b, A: 255})
			}
		}
	}

	// 4 vertical rounded waveform bars matching the SayEase brand mark:
	// [short #5EEAD4, tall #149C9A, tallest #149C9A, medium #5EEAD4]
	mint := color.NRGBA{R: 0x5E, G: 0xEA, B: 0xD4, A: 255}
	teal := color.NRGBA{R: 0x14, G: 0x9C, B: 0x9A, A: 255}
	bars := []struct {
		x, y, w, h float64
		col        color.NRGBA
	}{
		{5.8, 12.2, 3.2, 7.6, mint},
		{11.4, 7.6, 3.2, 16.8, teal},
		{17.0, 5.2, 3.2, 21.6, teal},
		{22.6, 9.8, 3.2, 12.4, mint},
	}
	for _, bar := range bars {
		r := bar.w / 2.0
		for y := 0; y < size; y++ {
			for x := 0; x < size; x++ {
				if insideRoundedRect(float64(x)+0.5, float64(y)+0.5, bar.x, bar.y, bar.w, bar.h, r) {
					img.Set(x, y, bar.col)
				}
			}
		}
	}

	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	return buf.Bytes()
}

func insideRoundedRect(px, py, x, y, w, h, r float64) bool {
	if px < x || px > x+w || py < y || py > y+h {
		return false
	}
	cx := px
	if cx < x+r {
		cx = x + r
	} else if cx > x+w-r {
		cx = x + w - r
	}
	cy := py
	if cy < y+r {
		cy = y + r
	} else if cy > y+h-r {
		cy = y + h - r
	}
	dx, dy := px-cx, py-cy
	return dx*dx+dy*dy <= r*r
}
