package ui

import (
	"fmt"
	"strings"
	"sync"
	"time"

	goui "github.com/egoist/mygo/ui"
)

const (
	StepSignIn  = 0
	StepPrivacy = 1
	StepMicTest = 2
	StepKeyTest = 3
	StepSlack   = 4
	StepGmail   = 5
	StepDone    = 6
	StepWelcome = 7
)

// AuthOption defines an extensible sign-in provider (Google first; Email/Apple/SSO easily added).
type AuthOption struct {
	ID      string
	Label   string
	Enabled bool
}

var DefaultAuthOptions = []AuthOption{
	{ID: "google", Label: "Continue with Google", Enabled: true},
}

type OnboardingCallbacks struct {
	OnStepChanged  func(step int)
	OnSignIn       func(providerID string)
	OnEmailStart   func(email string)
	OnEmailVerify  func(email, code string)
	OnSelectMic    func(name string)
	OnToggleTheme  func(theme string)
	OnFinish       func()
	OnChoosePlan   func(plan string)
	OnOpenURL      func(url string)
}

type Onboarding struct {
	mu             sync.Mutex
	step           int
	accountEmail   string
	statusText     string
	statusErr      bool
	micLevel       float32
	mics           []string
	activeMic      string
	showMicPick    bool
	keyPressed     bool
	keyTested      bool
	slackText      string
	gmailText      string
	checkoutStatus string
	checkoutErr    bool
	emailMode      string
	emailDraft     string
	codeDraft      string
	codeExpiresAt  time.Time
	emailBusy      bool
	cb             OnboardingCallbacks
}

func NewOnboarding(cb OnboardingCallbacks) *Onboarding {
	return &Onboarding{cb: cb}
}

func (o *Onboarding) Step() int {
	o.mu.Lock()
	defer o.mu.Unlock()
	return o.step
}

func (o *Onboarding) SetMicLevel(level float32) {
	o.mu.Lock()
	o.micLevel = level
	o.mu.Unlock()
}

func (o *Onboarding) SetKeyPressed(down bool) {
	o.mu.Lock()
	o.keyPressed = down
	if down {
		o.keyTested = true
	}
	o.mu.Unlock()
}

func (o *Onboarding) SetSlackText(text string) {
	o.mu.Lock()
	o.slackText = text
	o.mu.Unlock()
}

func (o *Onboarding) SetGmailText(text string) {
	o.mu.Lock()
	o.gmailText = text
	o.mu.Unlock()
}

func (o *Onboarding) SetCheckoutStatus(text string, isErr bool) {
	o.mu.Lock()
	o.checkoutStatus = text
	o.checkoutErr = isErr
	o.mu.Unlock()
}

func (o *Onboarding) AdvanceToPrivacy() {
	o.goStep(StepPrivacy)
}

func (o *Onboarding) ShowSignIn() {
	o.mu.Lock()
	o.emailMode = ""
	o.codeDraft = ""
	o.emailBusy = false
	o.mu.Unlock()
	o.goStep(StepSignIn)
}

func (o *Onboarding) ShowEmailCode() {
	o.mu.Lock()
	o.emailMode = "code"
	o.codeDraft = ""
	o.codeExpiresAt = time.Now().Add(90 * time.Second)
	o.emailBusy = false
	o.mu.Unlock()
}

func (o *Onboarding) SetEmailBusy(busy bool) {
	o.mu.Lock()
	o.emailBusy = busy
	o.mu.Unlock()
}

func (o *Onboarding) beginEmailAction() bool {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.emailBusy {
		return false
	}
	o.emailBusy = true
	return true
}

func (o *Onboarding) EmailCodeMode() bool {
	o.mu.Lock()
	defer o.mu.Unlock()
	return o.step == StepSignIn && o.emailMode == "code"
}

func (o *Onboarding) Update(accountEmail string, status string, isErr bool, mics []string, activeMic string) {
	o.mu.Lock()
	o.accountEmail = accountEmail
	o.statusText = status
	o.statusErr = isErr
	o.mics = append([]string(nil), mics...)
	o.activeMic = activeMic
	o.mu.Unlock()
}

func (o *Onboarding) goStep(next int) {
	if next < StepSignIn {
		next = StepSignIn
	}
	if next > StepWelcome {
		next = StepWelcome
	}
	o.mu.Lock()
	o.step = next
	o.showMicPick = false
	o.mu.Unlock()
	if o.cb.OnStepChanged != nil {
		go o.cb.OnStepChanged(next)
	}
}

func (o *Onboarding) View(c *goui.Context) {
	p := ActivePalette()
	o.mu.Lock()
	step := o.step
	accountEmail := o.accountEmail
	statusText := o.statusText
	statusErr := o.statusErr
	emailMode := o.emailMode
	emailBusy := o.emailBusy
	codeExpiresAt := o.codeExpiresAt
	micLevel := o.micLevel
	mics := append([]string(nil), o.mics...)
	activeMic := o.activeMic
	showMicPick := o.showMicPick
	keyPressed := o.keyPressed
	keyTested := o.keyTested
	checkoutStatus := o.checkoutStatus
	checkoutErr := o.checkoutErr
	o.mu.Unlock()

	c.Root().Background(p.Surface)
	goui.Column(c).Fill().Children(func() {
		if step == StepSignIn {
			if emailMode == "code" && accountEmail == "" {
				o.renderEmailCode(c, p, statusText, statusErr, codeExpiresAt, emailBusy)
				return
			}
			o.renderSignIn(c, p, accountEmail, statusText, statusErr, emailMode, emailBusy)
			return
		}
		o.renderTopBar(c, p, step)
		if step == StepWelcome {
			o.renderWelcome(c, p)
			return
		}
		if step == StepDone {
			o.renderPricing(c, p, checkoutStatus, checkoutErr)
			return
		}
		goui.Row(c).Grow(1).Children(func() {
			// Left column (instructions & actions)
			goui.Box(c).WidthPercent(46).Fill().Background(p.Surface).Padding(30, 34).Children(func() {
				switch step {
				case StepPrivacy:
					o.renderPrivacyLeft(c, p)
				case StepMicTest:
					o.renderMicLeft(c, p, mics, activeMic, showMicPick)
				case StepKeyTest:
					o.renderKeyLeft(c, p, keyTested)
				case StepSlack:
					o.renderSlackLeft(c, p)
				case StepGmail:
					o.renderGmailLeft(c, p)
				}
			})
			// Right column (interactive live preview)
			goui.Box(c).WidthPercent(54).Fill().Background(p.Canvas).BorderWidth(0, 0, 0, 1).BorderColor(p.CanvasEdge).Center().Padding(28).Children(func() {
				switch step {
				case StepPrivacy:
					o.renderPrivacyRight(c, p)
				case StepMicTest:
					o.renderMicRight(c, p, micLevel)
				case StepKeyTest:
					o.renderKeyRight(c, p, keyPressed, keyTested)
				case StepSlack:
					o.renderSlackRight(c, p)
				case StepGmail:
					o.renderGmailRight(c, p)
				}
			})
		})
	})
}

func (o *Onboarding) renderTopBar(c *goui.Context, p Palette, step int) {
	stage := 0
	if step == StepPrivacy || step == StepMicTest {
		stage = 1
	} else if step >= StepKeyTest {
		stage = 2
	}
	progress := float32(step+1) / float32(StepWelcome+1) * 100

	goui.Column(c).Background(p.Surface).Children(func() {
		goui.Row(c).Padding(10, 20).AlignItems(goui.Center).Children(func() {
			goui.Row(c).Grow(1).Center().Gap(14).Children(func() {
				breadcrumb(c, p, "Account", stage == 0)
				goui.Text(c, "›").FontSize(13).TextColor(p.SlateLight)
				breadcrumb(c, p, "Setup", stage == 1)
				goui.Text(c, "›").FontSize(13).TextColor(p.SlateLight)
				breadcrumb(c, p, "Try it out", stage == 2)
			})
		})
		goui.Box(c).Height(3).Background(p.Border).Children(func() {
			goui.Box(c).WidthPercent(progress).Height(3).Background(p.Teal)
		})
	})
}

func breadcrumb(c *goui.Context, p Palette, label string, active bool) {
	if active {
		goui.Text(c, label).FontSize(13).Bold().TextColor(p.Ink)
	} else {
		goui.Text(c, label).FontSize(13).TextColor(p.SlateLight)
	}
}

func (o *Onboarding) renderSignIn(c *goui.Context, p Palette, email, status string, isErr bool, emailMode string, emailBusy bool) {
	goui.Box(c).Grow(1).Fill().Background(p.Canvas).Center().Padding(32).Children(func() {
		goui.Box(c).Width(420).Padding(28, 28).Radius(18).Background(p.Surface).Border(1, p.CanvasEdge).Children(func() {
			goui.Column(c).FillWidth().AlignItems(goui.Center).Gap(14).Children(func() {
				BrandLogo(c, 32, 24)
				goui.Text(c, "Welcome to SayEase").FontSize(26).Bold().TextColor(p.Ink)

				if email != "" {
					goui.Text(c, "Signed in as "+email).FontSize(13).TextColor(p.Muted)
					if signInPrimaryButton(c, p, "Continue").Clicked() {
						o.goStep(StepPrivacy)
					}
					if LinkButton(c, "Use another account").Clicked() {
						o.ShowSignIn()
					}
				} else if emailMode == "email" {
					o.renderEmailSignIn(c, p, emailBusy)
				} else {
					if signInPrimaryButton(c, p, "Continue with Google").Clicked() && o.cb.OnSignIn != nil {
						go o.cb.OnSignIn("google")
					}
					if signInSecondaryButton(c, p, "Continue with email").Clicked() {
						o.mu.Lock()
						o.emailMode = "email"
						o.mu.Unlock()
					}
				}
				if emailMode == "email" && emailBusy {
					goui.Row(c).Center().Gap(8).Children(func() {
						goui.Spinner(c).Label("Sending")
						goui.Text(c, "Sending a sign-in code…").FontSize(12).TextColor(p.Muted)
					})
				} else if status != "" {
					col := p.Muted
					if isErr {
						col = p.DangerText
					}
					goui.Text(c, status).FontSize(12).TextColor(col)
				}
				if email == "" && emailMode == "" {
					goui.Row(c).Center().Gap(4).Children(func() {
						goui.Text(c, "By continuing you agree to the").FontSize(11).TextColor(p.Muted)
						if LinkButton(c, "Terms").Clicked() && o.cb.OnOpenURL != nil {
							go o.cb.OnOpenURL("https://sayease.work/terms")
						}
						goui.Text(c, "and").FontSize(11).TextColor(p.Muted)
						if LinkButton(c, "Privacy Policy").Clicked() && o.cb.OnOpenURL != nil {
							go o.cb.OnOpenURL("https://sayease.work/privacy")
						}
					})
				}
			})
		})
	})
}

func (o *Onboarding) renderEmailSignIn(c *goui.Context, p Palette, busy bool) {
	goui.Text(c, "Enter your email to receive a sign-in code.").FontSize(13).TextColor(p.Muted)
	input := goui.TextInput(c, &o.emailDraft).FillWidth().Background(p.Bg).TextColor(p.Ink).Border(1, p.Border).Placeholder("you@example.com").Disabled(busy)
	sendLabel := "Send code"
	if busy {
		sendLabel = "Sending…"
	}
	send := signInPrimaryButton(c, p, sendLabel).Disabled(busy).Clicked()
	if !busy && (send || input.Submitted()) && o.cb.OnEmailStart != nil && o.beginEmailAction() {
		email := strings.TrimSpace(o.emailDraft)
		go o.cb.OnEmailStart(email)
	}
	if LinkButton(c, "Back").Disabled(busy).Clicked() && !busy {
		o.ShowSignIn()
	}
}

func (o *Onboarding) renderEmailCode(c *goui.Context, p Palette, status string, isErr bool, codeExpiresAt time.Time, busy bool) {
	email := strings.TrimSpace(o.emailDraft)
	remain := int(time.Until(codeExpiresAt).Seconds())
	if remain < 0 {
		remain = 0
	}
	if remain == 0 {
		o.mu.Lock()
		o.codeDraft = ""
		o.mu.Unlock()
	}
	goui.Box(c).Grow(1).Fill().Background(p.Canvas).Center().Padding(32).Children(func() {
		goui.Box(c).Width(420).Padding(28, 28).Radius(18).Background(p.Surface).Border(1, p.CanvasEdge).Children(func() {
			goui.Column(c).FillWidth().Gap(14).Children(func() {
				if LinkButton(c, "← Back").Disabled(busy).Clicked() && !busy {
					o.mu.Lock()
					o.emailMode = "email"
					o.codeDraft = ""
					o.mu.Unlock()
				}
				goui.Text(c, "A 6-digit code was sent to").FontSize(24).Bold().TextColor(p.Ink)
				goui.Text(c, email).FontSize(20).Bold().TextColor(p.Ink)
				goui.Box(c).FillWidth().Padding(12, 14).Radius(12).Background(p.TealSoft).Children(func() {
					goui.Text(c, "Check your inbox and spam folder for the SayEase code.").FontSize(12.5).TextColor(p.Muted)
				})
				input := goui.TextInput(c, &o.codeDraft).FillWidth().Background(p.Bg).TextColor(p.Ink).Border(1, p.Border).Placeholder("6-digit code").Disabled(busy)
				if remain > 0 {
					goui.Text(c, fmt.Sprintf("Enter the code within %d seconds.", remain)).FontSize(12.5).TextColor(p.Muted)
				} else {
					if !busy {
						goui.Text(c, "The code has expired. Resend a new code.").FontSize(12.5).TextColor(p.DangerText)
					}
					if signInSecondaryButton(c, p, "Resend code").Disabled(busy).Clicked() && !busy && o.cb.OnEmailStart != nil && o.beginEmailAction() {
						o.mu.Lock()
						o.codeDraft = ""
						o.mu.Unlock()
						go o.cb.OnEmailStart(email)
					}
				}
				if busy {
					goui.Row(c).Gap(8).Children(func() {
						goui.Spinner(c).Label("Loading")
						label := "Sending a sign-in code…"
						if status == "Verifying your code…" {
							label = status
						}
						goui.Text(c, label).FontSize(12).TextColor(p.Muted)
					})
				} else if status != "" {
					col := p.Muted
					if isErr {
						col = p.DangerText
					}
					goui.Text(c, status).FontSize(12).TextColor(col)
				}
				verifyLabel := "Sign in"
				if busy && status == "Verifying your code…" {
					verifyLabel = "Signing in…"
				}
				verify := signInPrimaryButton(c, p, verifyLabel).Disabled(busy).Clicked()
				if !busy && (verify || input.Submitted()) && o.cb.OnEmailVerify != nil && remain > 0 && o.beginEmailAction() {
					code := strings.TrimSpace(o.codeDraft)
					go o.cb.OnEmailVerify(email, code)
				}
			})
		})
	})
}

func signInPrimaryButton(c *goui.Context, p Palette, label string) goui.Element {
	return goui.ButtonBase(c).FillWidth().Padding(12, 18).Radius(999).Background(p.Teal).Children(func() {
		goui.Row(c).FillWidth().Center().Children(func() {
			goui.Text(c, label).FontSize(14).Bold().TextColor(p.OnTeal)
		})
	})
}

func signInSecondaryButton(c *goui.Context, p Palette, label string) goui.Element {
	return goui.ButtonBase(c).FillWidth().Padding(12, 18).Radius(999).Background(p.Surface).Border(1, p.Border).Children(func() {
		goui.Row(c).FillWidth().Center().Children(func() {
			goui.Text(c, label).FontSize(14).TextColor(p.Ink)
		})
	})
}

func (o *Onboarding) renderPrivacyLeft(c *goui.Context, p Palette) {
	goui.Column(c).Fill().Gap(18).Children(func() {
		if LinkButton(c, "← Back").Clicked() {
			o.goStep(StepSignIn)
		}
		goui.Text(c, "Private by design.").FontSize(24).Bold().TextColor(p.Ink)
		goui.Text(c, "SayEase transcribes what you say in real time and never retains your audio or trains AI models on your words.").FontSize(13.5).TextColor(p.Muted)
		goui.Box(c).Grow(1)
		goui.Row(c).Justify(goui.End).Children(func() {
			if BrandButton(c, "Continue").Clicked() {
				o.goStep(StepMicTest)
			}
		})
	})
}

func (o *Onboarding) renderPrivacyRight(c *goui.Context, p Palette) {
	goui.Box(c).Width(370).Padding(24).Radius(18).Background(p.Surface).Border(1, p.CanvasEdge).Children(func() {
		goui.Column(c).Gap(18).Children(func() {
			goui.Row(c).Gap(8).AlignItems(goui.Center).Children(func() {
				goui.Box(c).Padding(4, 10).Radius(999).Background(p.TealSoft).Children(func() {
					goui.Text(c, "Privacy First").FontSize(12).Bold().TextColor(p.TealDark)
				})
				goui.Text(c, "Zero Retention").FontSize(12).TextColor(p.Muted)
			})
			privacyRow(c, p, "Zero audio retention", "Recordings are processed in memory and discarded immediately.")
			privacyRow(c, p, "Never trains on your data", "Your speech and writing are never used to train models.")
			privacyRow(c, p, "Your clipboard stays clean", "Dictated text never clutters your Windows clipboard history.")
		})
	})
}

func privacyRow(c *goui.Context, p Palette, title, body string) {
	goui.Row(c).Gap(10).Children(func() {
		goui.Text(c, "✓").FontSize(14).Bold().TextColor(p.Teal)
		goui.Column(c).Grow(1).Gap(2).Children(func() {
			goui.Text(c, title).FontSize(14).Bold().TextColor(p.Ink)
			goui.Text(c, body).FontSize(12.5).TextColor(p.Muted)
		})
	})
}

func (o *Onboarding) renderMicLeft(c *goui.Context, p Palette, mics []string, activeMic string, showPick bool) {
	goui.Column(c).Fill().Gap(16).Children(func() {
		if LinkButton(c, "← Back").Clicked() {
			o.goStep(StepPrivacy)
		}
		goui.Text(c, "Speak to test your microphone").FontSize(23).Bold().TextColor(p.Ink)
		goui.Text(c, "Make sure your active microphone hears you clearly before trying dictation.").FontSize(13.5).TextColor(p.Muted)
		goui.Text(c, "Do you see the green bars moving when you speak?").FontSize(14).Bold().TextColor(p.Ink)

		if showPick {
			goui.Box(c).Padding(10, 12).Radius(12).Background(p.Bg).Border(1, p.Border).Children(func() {
				goui.Column(c).Gap(6).Children(func() {
					all := append([]string{""}, mics...)
					for _, mic := range all {
						mic := mic
						label := mic
						if label == "" {
							label = "System Default"
						}
						if mic == activeMic {
							if BrandButton(c, label+" ✓").Clicked() && o.cb.OnSelectMic != nil {
								go o.cb.OnSelectMic(mic)
							}
						} else {
							if SecondaryButton(c, label).Clicked() && o.cb.OnSelectMic != nil {
								go o.cb.OnSelectMic(mic)
							}
						}
					}
				})
			})
		}

		goui.Box(c).Grow(1)
		goui.Row(c).Gap(10).Justify(goui.End).Children(func() {
			if SecondaryButton(c, "No, switch mic").Clicked() {
				o.mu.Lock()
				o.showMicPick = !o.showMicPick
				o.mu.Unlock()
			}
			if BrandButton(c, "Yes, continue").Clicked() {
				o.goStep(StepKeyTest)
			}
		})
	})
}

func (o *Onboarding) renderMicRight(c *goui.Context, p Palette, level float32) {
	litCount := int(level * 12)
	if level > 0.04 && litCount == 0 {
		litCount = 1
	}
	if litCount > 12 {
		litCount = 12
	}
	goui.Column(c).Center().Gap(14).Children(func() {
		goui.Box(c).Padding(18, 22).Radius(18).Background(p.Surface).Border(1, p.CanvasEdge).Children(func() {
			goui.Row(c).Gap(7).AlignItems(goui.Center).Children(func() {
				for i := 0; i < 12; i++ {
					col := p.Border
					if i < litCount {
						if i%2 == 0 {
							col = p.Teal
						} else {
							col = p.Green
						}
					}
					goui.Box(c).Width(7).Height(28).Radius(4).Background(col)
				}
			})
		})
		goui.Text(c, "Say \"Hello SayEase\" out loud").FontSize(13).TextColor(p.Muted)
	})
}

func (o *Onboarding) renderKeyLeft(c *goui.Context, p Palette, keyTested bool) {
	goui.Column(c).Fill().Gap(16).Children(func() {
		if LinkButton(c, "← Back").Clicked() {
			o.goStep(StepMicTest)
		}
		goui.Text(c, "Press to test your shortcut").FontSize(23).Bold().TextColor(p.Ink)
		goui.Row(c).AlignItems(goui.Center).Gap(6).Wrap().Children(func() {
			goui.Text(c, "We recommend").FontSize(13.5).TextColor(p.Muted)
			Keycap(c, "Right Alt", keyTested)
			goui.Text(c, "at the bottom of your keyboard.").FontSize(13.5).TextColor(p.Muted)
		})
		if keyTested {
			goui.Text(c, "✓ Right Alt detected! Ready to try voice dictation.").FontSize(14).Bold().TextColor(p.Teal)
		} else {
			goui.Text(c, "Do you see the Alt key light up green when you press it?").FontSize(14).Bold().TextColor(p.Ink)
		}
		goui.Box(c).Grow(1)
		goui.Row(c).Justify(goui.End).Children(func() {
			if BrandButton(c, "Yes, continue").Clicked() {
				o.goStep(StepSlack)
			}
		})
	})
}

func (o *Onboarding) renderKeyRight(c *goui.Context, p Palette, pressed, tested bool) {
	lit := pressed || tested
	goui.Column(c).Center().Gap(14).Children(func() {
		goui.Box(c).Padding(20).Radius(18).Background(p.Surface).Border(1, p.CanvasEdge).Children(func() {
			goui.Column(c).Gap(8).Children(func() {
				goui.Row(c).Gap(8).Children(func() {
					for i := 0; i < 5; i++ {
						goui.Box(c).Width(42).Height(38).Radius(8).Background(p.Bg).Border(1, p.Border)
					}
				})
				goui.Row(c).Gap(8).Children(func() {
					goui.Box(c).Width(118).Height(44).Radius(8).Background(p.Bg).Border(1, p.Border).Center().Children(func() {
						goui.Text(c, "space").FontSize(12.5).TextColor(p.SlateLight)
					})
					keyBg := p.Surface
					keyBorder := p.Teal
					keyFg := p.Ink
					if lit {
						keyBg = p.Teal
						keyBorder = p.TealDark
						keyFg = p.OnTeal
					}
					goui.Box(c).Width(64).Height(44).Radius(8).Background(keyBg).Border(2, keyBorder).Center().Children(func() {
						goui.Text(c, "Alt").FontSize(14).Bold().TextColor(keyFg)
					})
					goui.Box(c).Width(46).Height(44).Radius(8).Background(p.Bg).Border(1, p.Border)
				})
			})
		})
		goui.Box(c).Padding(6, 12).Radius(999).Background(p.Surface).Border(1, p.Border).Children(func() {
			goui.Text(c, "The Right Alt key").FontSize(12.5).Bold().TextColor(p.TealDark)
		})
	})
}

func (o *Onboarding) renderSlackLeft(c *goui.Context, p Palette) {
	goui.Column(c).Fill().Gap(16).Children(func() {
		if LinkButton(c, "← Back").Clicked() {
			o.goStep(StepKeyTest)
		}
		goui.Row(c).AlignItems(goui.Center).Gap(10).Children(func() {
			goui.Text(c, "Voice Dictation").FontSize(23).Bold().TextColor(p.Ink)
			Keycap(c, "Right Alt", false)
		})
		goui.Text(c, "Dictate a quick reply — no need to click the box first.").FontSize(13.5).TextColor(p.Muted)
		promptBox(c, p, "\"Um, can we move our standup to 9 AM? Actually wait, let's make it 9:30 AM.\"")
		goui.Box(c).Grow(1)
		goui.Row(c).Justify(goui.End).Children(func() {
			if BrandButton(c, "Continue").Clicked() {
				o.goStep(StepGmail)
			}
		})
	})
}

func (o *Onboarding) renderSlackRight(c *goui.Context, p Palette) {
	goui.Column(c).Width(410).Gap(14).Children(func() {
		goui.Box(c).Padding(18).Radius(16).Background(p.Surface).Border(1, p.CanvasEdge).Children(func() {
			goui.Column(c).Gap(12).Children(func() {
				goui.Row(c).AlignItems(goui.Center).Gap(8).Children(func() {
					goui.Box(c).Width(10).Height(10).Radius(3).Background(p.Teal)
					goui.Text(c, "Slack  ·  #standup").FontSize(13).Bold().TextColor(p.Ink)
				})
				goui.Box(c).Padding(10, 12).Radius(10).Background(p.Bg).Children(func() {
					goui.Column(c).Gap(2).Children(func() {
						goui.Text(c, "Anna").FontSize(12.5).Bold().TextColor(p.Ink)
						goui.Text(c, "Does 9:00 AM still work for our standup?").FontSize(13).TextColor(p.Muted)
					})
				})
				goui.TextArea(c, &o.slackText).Height(88).Background(p.Bg).TextColor(p.Ink).Border(1, p.Border).Placeholder("Press Right Alt once, speak, then press Right Alt again…")
			})
		})
		if strings.TrimSpace(o.slackText) != "" {
			goui.Column(c).Gap(5).Padding(0, 6).Children(func() {
				goui.Text(c, "✓ Cleaned filler words & hesitation").FontSize(12.5).Bold().TextColor(p.TealDark)
				goui.Text(c, "✓ Automatic punctuation & formatting").FontSize(12.5).Bold().TextColor(p.TealDark)
			})
		}
	})
}

func (o *Onboarding) renderGmailLeft(c *goui.Context, p Palette) {
	goui.Column(c).Fill().Gap(16).Children(func() {
		if LinkButton(c, "← Back").Clicked() {
			o.goStep(StepSlack)
		}
		goui.Row(c).AlignItems(goui.Center).Gap(10).Children(func() {
			goui.Text(c, "Write an Email").FontSize(23).Bold().TextColor(p.Ink)
			Keycap(c, "Right Alt", false)
		})
		goui.Text(c, "Speak naturally to draft structured emails in seconds.").FontSize(13.5).TextColor(p.Muted)
		promptBox(c, p, "\"Hi Alex, just letting you know the new build is ready to test. Let me know what you think. Thanks, Jordan.\"")
		goui.Box(c).Grow(1)
		goui.Row(c).Justify(goui.End).Children(func() {
			if BrandButton(c, "Continue").Clicked() {
				o.goStep(StepDone)
			}
		})
	})
}

func (o *Onboarding) renderGmailRight(c *goui.Context, p Palette) {
	goui.Column(c).Width(420).Gap(14).Children(func() {
		goui.Box(c).Padding(18).Radius(16).Background(p.Surface).Border(1, p.CanvasEdge).Children(func() {
			goui.Column(c).Gap(10).Children(func() {
				goui.Row(c).AlignItems(goui.Center).Gap(8).Children(func() {
					goui.Box(c).Width(10).Height(10).Radius(3).Background(p.Green)
					goui.Text(c, "Gmail  ·  New Message").FontSize(13).Bold().TextColor(p.Ink)
				})
				goui.Text(c, "To: alex@acme.io  ·  Subject: New build ready").FontSize(12.5).TextColor(p.Muted)
				goui.TextArea(c, &o.gmailText).Height(170).Background(p.Bg).TextColor(p.Ink).Border(1, p.Border).Placeholder("Press Right Alt once, speak your email, then press Right Alt again…")
			})
		})
		if strings.TrimSpace(o.gmailText) != "" {
			goui.Column(c).Gap(5).Padding(0, 6).Children(func() {
				goui.Text(c, "✓ Structured into a clean email").FontSize(12.5).Bold().TextColor(p.TealDark)
				goui.Text(c, "✓ Works in every desktop & web app").FontSize(12.5).Bold().TextColor(p.TealDark)
			})
		}
	})
}

func (o *Onboarding) renderPricing(c *goui.Context, p Palette, status string, statusErr bool) {
	goui.Scroll(c).Grow(1).Fill().Background(p.Canvas).Children(func() {
		goui.Box(c).Padding(22, 16).Children(func() {
			goui.Column(c).Center().Gap(14).Children(func() {
				goui.Text(c, "Upgrade to Pro").FontSize(28).Bold().TextColor(p.Ink)
				goui.Text(c, "30 free minutes are already yours. Choose a plan, or keep the free version.").FontSize(13.5).TextColor(p.Muted)
				goui.Row(c).Justify(goui.Center).AlignItems(goui.Stretch).Gap(12).Children(func() {
					o.priceCard(c, p, priceCard{
						title: "Free", blurb: "For getting started",
						price: "$0", period: "30 free minutes",
						button: "Continue with Free", includes: "Free includes:",
						points: []string{"Standard accuracy", "Cleans fillers into clear text", "Personal dictionary", "Works in every app", "50 polishes a day", "No card required"},
						plan:   "free",
					})
					o.priceCard(c, p, priceCard{
						title: "Pro Monthly", blurb: "For everyday dictation",
						price: "$8.49", period: "per month",
						button: "Get Pro Monthly", includes: "Everything in Free, plus:",
						points: []string{"Up to 3 hours a day", "200 polishes a day", "Cancel anytime. Access lasts through the paid period."},
						plan:   "monthly", popular: true, filled: true,
					})
					o.priceCard(c, p, priceCard{
						title: "Pro Annual", blurb: "Same Pro, billed yearly",
						price: "$6.83", period: "per month", billed: "$82 billed yearly",
						button: "Get Pro Annual", includes: "Everything in Free, plus:",
						points: []string{"Up to 3 hours a day", "200 polishes a day", "Cancel anytime. Access lasts through the paid period."},
						plan:   "yearly",
					})
				})
				if status != "" {
					color := p.Muted
					if statusErr {
						color = p.DangerText
					}
					goui.Text(c, status).FontSize(12.5).TextColor(color)
				}
			})
		})
	})
}

type priceCard struct {
	title    string
	blurb    string
	price    string
	period   string
	billed   string
	button   string
	includes string
	points   []string
	plan     string
	popular  bool
	filled   bool
}

func (o *Onboarding) priceCard(c *goui.Context, p Palette, card priceCard) {
	border := p.Border
	if card.popular {
		border = p.Teal
	}
	goui.Box(c).Width(236).Radius(16).Background(p.Surface).Border(1, border).Clip().Children(func() {
		goui.Column(c).Width(236).Padding(16, 14).Gap(10).Children(func() {
			goui.Row(c).Height(26).AlignItems(goui.Center).Children(func() {
				goui.Text(c, card.title).FontSize(16).Bold().TextColor(p.Ink)
				if card.popular {
					goui.Box(c).Grow(1)
					goui.Box(c).Padding(3, 8).Radius(999).Background(p.Teal).Children(func() {
						goui.Text(c, "Most popular").FontSize(11).Bold().TextColor(p.OnTeal)
					})
				}
			})
			goui.Box(c).Height(32).Children(func() {
				goui.Text(c, card.blurb).FontSize(12).TextColor(p.Muted)
			})
			goui.Row(c).Height(34).AlignItems(goui.Center).Gap(4).Children(func() {
				goui.Text(c, card.price).FontSize(28).Bold().TextColor(p.Ink)
				goui.Text(c, "USD").FontSize(12).TextColor(p.Muted)
			})
			goui.Column(c).Height(40).Gap(2).Children(func() {
				goui.Text(c, card.period).FontSize(12).TextColor(p.Muted)
				if card.billed != "" {
					goui.Text(c, card.billed).FontSize(12).Bold().TextColor(p.Ink)
				}
			})
			o.planButton(c, p, card)
			goui.Box(c).Height(20).Children(func() {
				goui.Text(c, card.includes).FontSize(12.5).Bold().TextColor(p.Ink)
			})
			goui.Column(c).Gap(4).Children(func() {
				for _, point := range card.points {
					goui.Text(c, "✓  "+point).FontSize(12).TextColor(p.Muted)
				}
			})
		})
	})
}

func (o *Onboarding) planButton(c *goui.Context, p Palette, card priceCard) {
	btn := goui.ButtonBase(c).WidthPercent(100).Padding(10, 12).Radius(999)
	bg := p.Surface
	border := p.Ink
	fg := p.Ink
	if card.filled {
		bg = p.Teal
		border = p.Teal
		fg = p.OnTeal
		if btn.Hovered() {
			bg = p.TealDark
			border = p.TealDark
		}
	} else if btn.Hovered() {
		bg = p.Ink
		border = p.Ink
		fg = p.Surface
	}
	btn.Background(bg).Border(1, border).Children(func() {
		goui.Row(c).Center().Children(func() {
			goui.Text(c, card.button).FontSize(13.5).Bold().TextColor(fg)
		})
	})
	if !btn.Clicked() {
		return
	}
	if card.plan == "free" {
		o.goStep(StepWelcome)
		return
	}
	if o.cb.OnChoosePlan != nil {
		go o.cb.OnChoosePlan(card.plan)
	}
}

func (o *Onboarding) ShowWelcome() {
	o.goStep(StepWelcome)
}

// ShowPricing opens the same plan step used at the end of setup.
func (o *Onboarding) ShowPricing() {
	o.SetCheckoutStatus("", false)
	o.goStep(StepDone)
}

func (o *Onboarding) renderWelcome(c *goui.Context, p Palette) {
	goui.Box(c).Grow(1).Fill().Background(p.Canvas).Center().Padding(32).Children(func() {
		goui.Column(c).Center().Gap(18).Children(func() {
			goui.Text(c, "You're ready").FontSize(36).Bold().TextColor(p.Ink)
			goui.Text(c, "Setup is complete. Press Right Alt in any app to dictate, then press it again to insert.").FontSize(15).TextColor(p.Muted)
			if BrandButton(c, "Start using SayEase").Clicked() && o.cb.OnFinish != nil {
				go o.cb.OnFinish()
			}
		})
	})
}

func promptBox(c *goui.Context, p Palette, quote string) {
	goui.Box(c).Padding(14, 16).Radius(12).Background(p.Bg).Border(1, p.Border).Children(func() {
		goui.Column(c).Gap(10).Children(func() {
			goui.Row(c).Wrap().AlignItems(goui.Center).Gap(4).Children(func() {
				goui.Text(c, "Press").FontSize(12.5).TextColor(p.Muted)
				goui.Text(c, "Right Alt").FontSize(12.5).Bold().TextColor(p.Teal)
				goui.Text(c, "once, read below, then press").FontSize(12.5).TextColor(p.Muted)
				goui.Text(c, "Right Alt").FontSize(12.5).Bold().TextColor(p.Teal)
				goui.Text(c, "again:").FontSize(12.5).TextColor(p.Muted)
			})
			goui.Row(c).AlignItems(goui.Center).Gap(10).Children(func() {
				goui.Box(c).Width(3).Height(44).Radius(2).Background(p.Teal)
				goui.Column(c).Grow(1).Children(func() {
					goui.Text(c, quote).FontSize(14).Bold().TextColor(p.Ink)
				})
			})
		})
	})
}
