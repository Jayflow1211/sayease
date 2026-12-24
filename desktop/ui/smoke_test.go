package ui

import (
	"image"
	"testing"
	"time"

	goui "github.com/egoist/mygo/ui"

	"github.com/sayease/desktop/core"
)

func diffPixelCount(a, b *image.RGBA) int {
	if a == nil || b == nil || a.Bounds() != b.Bounds() {
		return -1
	}
	diff := 0
	for i := 0; i < len(a.Pix); i += 4 {
		if a.Pix[i] != b.Pix[i] || a.Pix[i+1] != b.Pix[i+1] || a.Pix[i+2] != b.Pix[i+2] || a.Pix[i+3] != b.Pix[i+3] {
			diff++
		}
	}
	return diff
}

func cloneRGBA(src *image.RGBA) *image.RGBA {
	dst := image.NewRGBA(src.Bounds())
	copy(dst.Pix, src.Pix)
	return dst
}

func TestSmokePillListeningSilenceVsVoice(t *testing.T) {
	SetLocale("en")
	for _, theme := range []string{"light", "dark"} {
		SetTheme(theme)

		// Strict silence contract: zero audio -> flat 4.5px baseline, zero fluctuation.
		for i := 0; i < PillBarCount; i++ {
			if h := barHeight(0, i); h != 4.5 {
				t.Fatalf("[%s] bar %d silence height = %v, want 4.5", theme, i, h)
			}
		}
		// Voice loudness monotonicity contract.
		quietH := barHeight(0.25, 4)
		loudH := barHeight(0.85, 4)
		if !(quietH > 4.5 && loudH > quietH && loudH <= 27.5) {
			t.Fatalf("[%s] unexpected bar heights: quiet=%v loud=%v", theme, quietH, loudH)
		}

		var pill Pill
		pill.SetListening(nil, false)
		tester := goui.NewTester(pill.View, 260, 90)
		silentImg := cloneRGBA(tester.Image())

		// Non-zero voice bands must visibly change rendered pixels inside the 126x42 capsule.
		pill.SetListening([]float32{0.4, 0.6, 0.8, 0.9, 1.0, 0.9, 0.75, 0.55, 0.35}, false)
		tester.Frame()
		voiceImg := cloneRGBA(tester.Image())

		changed := diffPixelCount(silentImg, voiceImg)
		if changed < 40 {
			t.Fatalf("[%s] expected waveform voice rendering to visibly differ from silence, changed=%d px", theme, changed)
		}
		if tester.HasText("Thinking") {
			t.Fatalf("[%s] listening pill must never display 'Thinking'", theme)
		}
	}
}

func TestSmokePillSilenceHintBilingual(t *testing.T) {
	SetTheme("dark")
	var pill Pill
	pill.SetListening(nil, false)

	SetLocale("en")
	tester := goui.NewTester(pill.View, 260, 90)
	if tester.HasText("Right Alt") {
		t.Fatalf("expected silence hint hidden when showHint=false")
	}

	pill.SetListening(nil, true)
	tester.Frame()
	if !tester.HasText("Right Alt") || !tester.HasText("again to finish") {
		t.Fatalf("expected English silence hint, got texts: %v", tester.Texts())
	}

	SetLocale("zh-CN")
	tester.Frame()
	if !tester.HasText("Right Alt") || !tester.HasText("完成输入") {
		t.Fatalf("expected Chinese silence hint, got texts: %v", tester.Texts())
	}
	SetLocale("en")
}

func TestSmokePillProcessingAndDoneProgressFill(t *testing.T) {
	SetLocale("en")
	for _, theme := range []string{"light", "dark"} {
		SetTheme(theme)
		var pill Pill
		pill.SetProcessing(0.15)
		tester := goui.NewTester(pill.View, 260, 90)
		if tester.HasText("Thinking") {
			t.Fatalf("[%s] processing pill must NOT show 'Thinking' text", theme)
		}
		p15Img := cloneRGBA(tester.Image())

		pill.SetProcessing(0.75)
		tester.Frame()
		if tester.HasText("Thinking") {
			t.Fatalf("[%s] processing pill must NOT show 'Thinking' text at 75%%", theme)
		}
		p75Img := cloneRGBA(tester.Image())
		if diff := diffPixelCount(p15Img, p75Img); diff < 150 {
			t.Fatalf("[%s] expected progress fill 15%% -> 75%% to visibly advance across capsule, diff=%d px", theme, diff)
		}

		pill.SetDone(1.0)
		tester.Frame()
		doneImg := cloneRGBA(tester.Image())
		if diff := diffPixelCount(p75Img, doneImg); diff < 150 {
			t.Fatalf("[%s] expected Done 100%% green fill to visibly differ from 75%% processing, diff=%d px", theme, diff)
		}
	}
}

func TestSmokeNudgePillBilingualAndTheme(t *testing.T) {
	var nudge NudgePill
	for _, theme := range []string{"light", "dark"} {
		SetTheme(theme)
		SetLocale("en")
		tester := goui.NewTester(nudge.View, 300, 40)
		if !tester.HasText("Right Alt") || !tester.HasText("to speak instead of typing") {
			t.Fatalf("[%s] expected English nudge pill, got %v", theme, tester.Texts())
		}

		SetLocale("zh-CN")
		tester.Frame()
		if !tester.HasText("Right Alt") || !tester.HasText("语音输入更快") {
			t.Fatalf("[%s] expected Chinese nudge pill, got %v", theme, tester.Texts())
		}
	}
	SetLocale("en")
}

func TestSmokeDashboardCoreFlows(t *testing.T) {
	SetTheme("light")
	SetLocale("en")

	themeCh := make(chan string, 2)
	upgradeCh := make(chan struct{}, 2)
	dash := NewDashboard(DashboardCallbacks{
		OnToggleTheme: func(theme string) {
			SetTheme(theme)
			themeCh <- theme
		},
		OnUpgrade: func() { upgradeCh <- struct{}{} },
	})
	langs := []core.Language{
		{Code: "auto", Name: "Auto-detect"},
		{Code: "en", Name: "English"},
		{Code: "zh", Name: "Chinese"},
	}
	dash.Update("en", langs, "en", []string{"Default Mic", "USB Mic"}, "Default Mic", []string{"SayEase", "Linear"}, "user@gmail.com", "free", 25, true, false, "", "")

	tester := goui.NewTester(dash.View, 880, 620)
	if !tester.HasText("SayEase") || !tester.HasText("Settings") || !tester.HasText("Account") || !tester.HasText("About") {
		t.Fatalf("expected SayEase sidebar navigation, got %v", tester.Texts())
	}
	if !tester.HasText("SayEase") || !tester.HasText("Linear") {
		t.Fatalf("expected Personal Dictionary chips on Settings tab, got %v", tester.Texts())
	}

	// Verify Account tab interactions
	if err := tester.Click("Account"); err != nil {
		t.Fatalf("click Account tab: %v", err)
	}
	if !tester.HasText("user@gmail.com") {
		t.Fatalf("expected signed-in email on Account tab, got %v", tester.Texts())
	}
	if tester.HasText("Sign out") || tester.HasText("退出登录") {
		t.Fatalf("Account tab should not show Sign out, got %v", tester.Texts())
	}
	if err := tester.Click("Upgrade"); err != nil {
		t.Fatalf("click Upgrade: %v", err)
	}
	select {
	case <-upgradeCh:
	case <-time.After(500 * time.Millisecond):
		t.Fatalf("expected OnUpgrade callback to fire")
	}

	// Verify About tab renders cleanly
	SetAppVersion("0.1.1")
	if err := tester.Click("About"); err != nil {
		t.Fatalf("click About tab: %v", err)
	}
	if !tester.HasText("SayEase") || !tester.HasText("Version v0.1.1 (Beta)") {
		t.Fatalf("expected About view content, got %v", tester.Texts())
	}
	SetAppVersion("dev")

	// Return to Settings, scroll down to Theme section, switch theme & locale live
	if err := tester.Click("Settings"); err != nil {
		t.Fatalf("click Settings tab: %v", err)
	}
	tester.Scroll(560, 320, 0, 600)
	if err := tester.Click("Dark"); err != nil {
		tester.Scroll(560, 320, 0, -1200)
		if err2 := tester.Click("Dark"); err2 != nil {
			t.Fatalf("click Dark theme toggle after scroll: %v / %v", err, err2)
		}
	}
	select {
	case gotTheme := <-themeCh:
		if gotTheme != "dark" || !ActivePalette().Dark {
			t.Fatalf("expected dark theme after clicking Dark, got %q", gotTheme)
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatalf("expected OnToggleTheme callback to fire")
	}

	// Live bilingual switch to Simplified Chinese
	SetLocale("zh-CN")
	dash.Update("zh-CN", langs, "zh", []string{"Default Mic"}, "Default Mic", []string{"SayEase"}, "user@gmail.com", "free", 25, true, false, "", "")
	tester.Frame()
	if !tester.HasText("界面语言") || !tester.HasText("听写语言") {
		t.Fatalf("expected Chinese Settings language labels after locale switch, got %v", tester.Texts())
	}
	SetLocale("en")
	dash.Update("en", langs, "en", []string{"Default Mic"}, "Default Mic", nil, "user@gmail.com", "pro", 0, true, false, "monthly", "2027-01-17T08:00:00Z")
	tester.Frame()
	if err := tester.Click("Account"); err != nil {
		t.Fatalf("click Account for pro: %v", err)
	}
	if !tester.HasText("Pro Monthly") || !tester.HasText(formatAccessUntil("2027-01-17T08:00:00Z")) || tester.HasText("Up to 3 hours a day") {
		t.Fatalf("expected monthly Pro with access end, got %v", tester.Texts())
	}
	SetTheme("light")
}

func TestSmokeOnboardingWizardAllSteps(t *testing.T) {
	SetTheme("light")
	SetLocale("en")

	signInCh := make(chan string, 1)
	finishCh := make(chan struct{}, 1)
	ob := NewOnboarding(OnboardingCallbacks{
		OnSignIn: func(provider string) { signInCh <- provider },
		OnFinish: func() {
			select {
			case finishCh <- struct{}{}:
			default:
			}
		},
	})
	ob.Update("", "", false, []string{"Default Mic"}, "Default Mic")

	tester := goui.NewTester(ob.View, 980, 680)
	if ob.Step() != StepSignIn || !tester.HasText("Continue with Google") {
		t.Fatalf("expected StepSignIn with Google CTA, step=%d texts=%v", ob.Step(), tester.Texts())
	}
	if tester.HasText("Skip for now") {
		t.Fatalf("sign-in must be required, got %v", tester.Texts())
	}
	if !tester.HasText("Welcome to SayEase") || !tester.HasText("Continue with email") {
		t.Fatalf("sign-in must show logo, welcome, Google, and email, got %v", tester.Texts())
	}
	if !tester.HasText("By continuing you agree to the") || !tester.HasText("Terms") || !tester.HasText("Privacy Policy") {
		t.Fatalf("welcome sign-in must show Terms and Privacy Policy, got %v", tester.Texts())
	}
	if tester.HasText("Change text in any app with your voice.") {
		t.Fatalf("sign-in should not show the slogan, got %v", tester.Texts())
	}
	if tester.HasText("Dark") || tester.HasText("Account") {
		t.Fatalf("sign-in still shows setup chrome, got %v", tester.Texts())
	}
	if err := tester.Click("Continue with email"); err != nil {
		t.Fatalf("click email sign-in: %v", err)
	}
	if !tester.HasText("Send code") {
		t.Fatalf("email sign-in must ask for an email, got %v", tester.Texts())
	}
	if tester.HasText("By continuing you agree to the") || tester.HasText("Terms") || tester.HasText("Privacy Policy") {
		t.Fatalf("email sign-in should not show the terms line, got %v", tester.Texts())
	}
	startCh := make(chan string, 2)
	ob.cb.OnEmailStart = func(email string) { startCh <- email }
	ob.emailDraft = "user@example.com"
	tester.Frame()
	if err := tester.Click("Send code"); err != nil {
		t.Fatalf("click Send code: %v", err)
	}
	select {
	case email := <-startCh:
		if email != "user@example.com" {
			t.Fatalf("expected send for user@example.com, got %q", email)
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatalf("expected OnEmailStart after Send code")
	}
	tester.Frame()
	if !tester.HasText("Sending…") || !tester.HasText("Sending a sign-in code…") {
		t.Fatalf("send code must show a loading state, got %v", tester.Texts())
	}
	if err := tester.Click("Sending…"); err != nil {
		t.Fatalf("click loading send button: %v", err)
	}
	if err := tester.Click("Back"); err != nil {
		t.Fatalf("click Back while sending: %v", err)
	}
	select {
	case email := <-startCh:
		t.Fatalf("loading dialog sent another code for %q", email)
	default:
	}
	if !tester.HasText("Enter your email to receive a sign-in code.") {
		t.Fatalf("loading dialog left the email step, got %v", tester.Texts())
	}
	ob.SetEmailBusy(false)
	ob.emailDraft = "user@example.com"
	ob.ShowEmailCode()
	tester.Frame()
	if !tester.HasText("A 6-digit code was sent to") || !tester.HasText("user@example.com") || !tester.HasText("Sign in") {
		t.Fatalf("email code screen missing verification layout, got %v", tester.Texts())
	}
	if tester.HasText("By continuing you agree to the") || tester.HasText("Terms") || tester.HasText("Privacy Policy") {
		t.Fatalf("email code screen should not show the terms line, got %v", tester.Texts())
	}
	ob.codeDraft = "610254"
	ob.codeExpiresAt = time.Now().Add(-time.Second)
	tester.Frame()
	if !tester.HasText("The code has expired. Resend a new code.") {
		t.Fatalf("expired code screen missing warning, got %v", tester.Texts())
	}
	if tester.HasText("610254") || ob.codeDraft != "" {
		t.Fatalf("expired code must be cleared from the box, draft=%q texts=%v", ob.codeDraft, tester.Texts())
	}
	if err := tester.Click("Resend code"); err != nil {
		t.Fatalf("click Resend code: %v", err)
	}
	select {
	case <-startCh:
	case <-time.After(500 * time.Millisecond):
		t.Fatalf("expected OnEmailStart after Resend code")
	}
	tester.Frame()
	if tester.HasText("The code has expired. Resend a new code.") {
		t.Fatalf("resend must hide the expired warning, got %v", tester.Texts())
	}
	if !tester.HasText("Sending a sign-in code…") {
		t.Fatalf("resend must show the loading state, got %v", tester.Texts())
	}
	ob.SetEmailBusy(false)
	ob.ShowSignIn()
	tester.Frame()
	if err := tester.Click("Continue with email"); err != nil {
		t.Fatalf("reopen email sign-in: %v", err)
	}
	if err := tester.Click("Back"); err != nil {
		t.Fatalf("back from email sign-in: %v", err)
	}
	if err := tester.Click("Continue with Google"); err != nil {
		t.Fatalf("click Google sign-in: %v", err)
	}
	select {
	case provider := <-signInCh:
		if provider != "google" {
			t.Fatalf("expected OnSignIn(google), got %q", provider)
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatalf("timed out waiting for OnSignIn(google)")
	}

	// Walk remaining steps and verify each renders cleanly without panic
	ob.Update("user@gmail.com", "", false, []string{"Default Mic"}, "Default Mic")
	ob.AdvanceToPrivacy()
	tester.Frame()
	if ob.Step() != StepPrivacy {
		t.Fatalf("expected StepPrivacy, got %d", ob.Step())
	}

	ob.SetMicLevel(0.75)
	ob.SetKeyPressed(true)
	ob.SetSlackText("Hello team, SayEase is ready.")
	ob.SetGmailText("Hi Alex,\n\nLooking forward to Friday.\n\nBest,")

	for _, step := range []int{StepMicTest, StepKeyTest, StepSlack, StepGmail, StepDone} {
		ob.goStep(step)
		tester.Frame()
		if len(tester.Texts()) == 0 {
			t.Fatalf("onboarding step %d rendered empty text", step)
		}
	}
	for _, text := range []string{"Upgrade to Pro", "Most popular", "$8.49", "$6.83", "$82 billed yearly", "Continue with Free", "Get Pro Monthly", "Get Pro Annual", "Free includes:", "Everything in Free, plus:"} {
		if !tester.HasText(text) {
			t.Fatalf("pricing step missing %q, got %v", text, tester.Texts())
		}
	}
	if tester.HasText("Selected") || tester.HasText("$260") || tester.HasText("Lifetime") {
		t.Fatalf("pricing step has a selectable card or lifetime plan, got %v", tester.Texts())
	}
	planCh := make(chan string, 1)
	ob.cb.OnChoosePlan = func(plan string) { planCh <- plan }
	if err := tester.Click("Get Pro Annual"); err != nil {
		t.Fatalf("click Get Pro Annual: %v", err)
	}
	select {
	case plan := <-planCh:
		if plan != "yearly" {
			t.Fatalf("expected yearly plan, got %q", plan)
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatalf("timed out waiting for OnChoosePlan")
	}
	tester.Frame()
	if ob.Step() != StepDone {
		t.Fatalf("a paid plan must stay on pricing until the app is opened again, step=%d", ob.Step())
	}
	ob.SetCheckoutStatus("Opening checkout…", false)
	ob.ShowPricing()
	tester.Frame()
	if ob.Step() != StepDone || tester.HasText("Opening checkout…") {
		t.Fatalf("ShowPricing should reopen a clean plan step, step=%d texts=%v", ob.Step(), tester.Texts())
	}
	if err := tester.Click("Continue with Free"); err != nil {
		t.Fatalf("click Continue with Free: %v", err)
	}
	tester.Frame()
	if ob.Step() != StepWelcome || !tester.HasText("You're ready") || !tester.HasText("Start using SayEase") {
		t.Fatalf("expected welcome step, step=%d texts=%v", ob.Step(), tester.Texts())
	}
	if err := tester.Click("Start using SayEase"); err != nil {
		t.Fatalf("click Start using SayEase: %v", err)
	}
	select {
	case <-finishCh:
	case <-time.After(500 * time.Millisecond):
		t.Fatalf("timed out waiting for OnFinish callback")
	}
}

func TestCopyDialogShowsTranscriptAndCopiedState(t *testing.T) {
	SetTheme("dark")
	SetLocale("zh-CN")
	var copied string
	closed := false
	dialog := CopyDialog{
		OnCopy: func(text string) error {
			copied = text
			return nil
		},
		OnClose: func() { closed = true },
	}
	dialog.SetText("Can you hear me?")
	tester := goui.NewTester(dialog.View, CopyDialogWidth, CopyDialogHeight("Can you hear me?"))
	for _, text := range []string{"复制最后的转录", "\"Can you hear me?\"", "复制"} {
		if !tester.HasText(text) {
			t.Fatalf("copy dialog missing %q, got %v", text, tester.Texts())
		}
	}
	if tester.HasText("已复制") {
		t.Fatalf("copied state should be hidden before the click, got %v", tester.Texts())
	}
	if err := tester.Click("复制"); err != nil {
		t.Fatalf("click copy: %v", err)
	}
	tester.Frame()
	if copied != "Can you hear me?" || !tester.HasText("已复制") {
		t.Fatalf("expected copied transcript, copied=%q texts=%v", copied, tester.Texts())
	}
	if err := tester.Click("×"); err != nil {
		t.Fatalf("click close: %v", err)
	}
	if !closed {
		t.Fatal("expected close callback")
	}
	SetLocale("en")
	SetTheme("light")
}

func TestUpdateDialogRestartsOnce(t *testing.T) {
	SetLocale("zh-CN")
	restarts := 0
	closed := false
	dialog := UpdateDialog{
		OnRestart: func() { restarts++ },
		OnClose:   func() { closed = true },
	}
	dialog.SetVersion("0.2.0")
	tester := goui.NewTester(dialog.View, UpdateDialogWidth, UpdateDialogHeight)
	for _, text := range []string{"有可用更新", "v0.2.0", "立即重启以体验最新功能和改进。", "重启"} {
		if !tester.HasText(text) {
			t.Fatalf("update dialog missing %q, got %v", text, tester.Texts())
		}
	}
	if err := tester.Click("重启"); err != nil {
		t.Fatalf("click restart: %v", err)
	}
	tester.Frame()
	if restarts != 1 || !tester.HasText("正在重启…") {
		t.Fatalf("expected restarting state, restarts=%d texts=%v", restarts, tester.Texts())
	}
	_ = tester.Click("正在重启…")
	if restarts != 1 {
		t.Fatalf("restart fired twice")
	}
	dialog.RestartFailed()
	tester.Frame()
	if err := tester.Click("×"); err != nil {
		t.Fatalf("click close: %v", err)
	}
	if !closed {
		t.Fatal("expected close callback")
	}
	SetLocale("en")
}

func TestCancelDialogShowsUndoAndFiresOnce(t *testing.T) {
	SetTheme("dark")
	SetLocale("zh-CN")
	undos := 0
	dialog := CancelDialog{
		OnUndo: func() { undos++ },
	}
	tester := goui.NewTester(dialog.View, CancelDialogWidth, CancelDialogHeight)
	for _, text := range []string{"转录已取消", "撤销"} {
		if !tester.HasText(text) {
			t.Fatalf("cancel dialog missing %q, got %v", text, tester.Texts())
		}
	}
	if err := tester.Click("撤销"); err != nil {
		t.Fatalf("click undo: %v", err)
	}
	if undos != 1 {
		t.Fatalf("expected undo callback, undos=%d", undos)
	}

	SetLocale("en")
	tester.Frame()
	for _, text := range []string{"Transcription canceled", "Undo"} {
		if !tester.HasText(text) {
			t.Fatalf("cancel dialog missing %q, got %v", text, tester.Texts())
		}
	}
	SetTheme("light")
}
