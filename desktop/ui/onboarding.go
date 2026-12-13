package ui

import (
	"strings"
	"sync"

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
	OnStepChanged func(step int)
	OnSignIn      func(providerID string)
	OnSelectMic   func(name string)
	OnToggleTheme func(theme string)
	OnFinish      func()
	OnChoosePlan  func(plan string)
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
	selectedPlan   string
	cb             OnboardingCallbacks
}

func NewOnboarding(cb OnboardingCallbacks) *Onboarding {
	return &Onboarding{cb: cb, selectedPlan: "monthly"}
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
	micLevel := o.micLevel
	mics := append([]string(nil), o.mics...)
	activeMic := o.activeMic
	showMicPick := o.showMicPick
	keyPressed := o.keyPressed
	keyTested := o.keyTested
	checkoutStatus := o.checkoutStatus
	checkoutErr := o.checkoutErr
	selectedPlan := o.selectedPlan
	o.mu.Unlock()

	c.Root().Background(p.Surface)
	goui.Column(c).Fill().Children(func() {
		o.renderTopBar(c, p, step)
		if step == StepSignIn {
			o.renderSignIn(c, p, accountEmail, statusText, statusErr)
			return
		}
		if step == StepWelcome {
			o.renderWelcome(c, p)
			return
		}
		if step == StepDone {
			o.renderPricing(c, p, checkoutStatus, checkoutErr, selectedPlan)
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
			BrandLogo(c, 20, 15.5)
			goui.Row(c).Grow(1).Center().Gap(14).Children(func() {
				breadcrumb(c, p, "Account", stage == 0)
				goui.Text(c, "›").FontSize(13).TextColor(p.SlateLight)
				breadcrumb(c, p, "Setup", stage == 1)
				goui.Text(c, "›").FontSize(13).TextColor(p.SlateLight)
				breadcrumb(c, p, "Try it out", stage == 2)
			})
			toggleLabel := "Dark"
			nextTheme := "dark"
			if p.Dark {
				toggleLabel = "Light"
				nextTheme = "light"
			}
			if SecondaryButton(c, toggleLabel).Clicked() && o.cb.OnToggleTheme != nil {
				go o.cb.OnToggleTheme(nextTheme)
			}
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

func (o *Onboarding) renderSignIn(c *goui.Context, p Palette, email, status string, isErr bool) {
	goui.Box(c).Grow(1).Fill().Background(p.Canvas).Center().Padding(32).Children(func() {
		goui.Box(c).Width(410).Padding(30).Radius(20).Background(p.Surface).Border(1, p.CanvasEdge).Children(func() {
			goui.Column(c).Center().Gap(16).Children(func() {
				BrandLogo(c, 28, 22)
				goui.Text(c, "Welcome to SayEase").FontSize(24).Bold().TextColor(p.Ink)
				goui.Text(c, "Sign in with Google to sync your personal dictionary and preferences across devices.").FontSize(13).TextColor(p.Muted)

				if email != "" {
					goui.Box(c).Padding(10, 14).Radius(10).Background(p.TealSoft).Children(func() {
						goui.Text(c, "Signed in as "+email).FontSize(13).Bold().TextColor(p.TealDark)
					})
					if BrandButton(c, "Continue").Clicked() {
						o.goStep(StepPrivacy)
					}
				} else {
					for _, opt := range DefaultAuthOptions {
						opt := opt
						if BrandButton(c, opt.Label).Clicked() && o.cb.OnSignIn != nil {
							go o.cb.OnSignIn(opt.ID)
						}
					}
					if LinkButton(c, "Skip for now").Clicked() {
						o.goStep(StepPrivacy)
					}
				}
				if status != "" {
					col := p.Muted
					if isErr {
						col = p.DangerText
					}
					goui.Text(c, status).FontSize(12).TextColor(col)
				}
			})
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

func (o *Onboarding) renderPricing(c *goui.Context, p Palette, status string, statusErr bool, selectedPlan string) {
	if selectedPlan == "" {
		selectedPlan = "monthly"
	}
	goui.Box(c).Grow(1).Fill().Background(p.Canvas).Center().Padding(24, 20).Children(func() {
		goui.Column(c).Center().Gap(16).Children(func() {
			goui.Text(c, "Upgrade to Pro").FontSize(28).Bold().TextColor(p.Ink)
			goui.Text(c, "30 free minutes are already yours. Choose a plan, or keep the free version.").FontSize(13.5).TextColor(p.Muted)
			goui.Row(c).Center().Gap(14).Children(func() {
				o.priceCard(c, p, priceCard{
					title: "Free", price: "$0", unit: "30 free minutes",
					points: []string{"50 free daily polishes", "No card required"},
					plan:   "free", popular: false,
				}, selectedPlan)
				o.priceCard(c, p, priceCard{
					title: "Pro Monthly", price: "$8.49", unit: "per month",
					points: []string{"Unlimited recording time", "200 daily AI polishes", "14-day money-back guarantee"},
					plan:   "monthly", popular: true,
				}, selectedPlan)
				o.priceCard(c, p, priceCard{
					title: "Pro Annual", price: "$6.83", unit: "$82 billed yearly",
					points: []string{"Unlimited recording time", "200 daily AI polishes", "14-day money-back guarantee"},
					plan:   "yearly", popular: false,
				}, selectedPlan)
			})
			if BrandButton(c, "Continue").Clicked() {
				plan := selectedPlan
				if plan == "free" {
					o.goStep(StepWelcome)
					return
				}
				if o.cb.OnChoosePlan != nil {
					go o.cb.OnChoosePlan(plan)
				}
			}
			if status != "" {
				color := p.Muted
				if statusErr {
					color = p.DangerText
				}
				goui.Text(c, status).FontSize(12.5).TextColor(color)
			}
		})
	})
}

type priceCard struct {
	title   string
	price   string
	unit    string
	points  []string
	plan    string
	popular bool
}

func (o *Onboarding) priceCard(c *goui.Context, p Palette, card priceCard, selectedPlan string) {
	selected := card.plan == selectedPlan
	bg := p.Surface
	border := p.Border
	width := float32(1)
	label := "Select"
	labelBg := p.Bg
	labelBorder := p.Muted
	labelText := p.Ink
	if selected {
		bg = p.TealSoft
		border = p.Teal
		width = 2
		label = "Selected"
		labelBg = p.Teal
		labelBorder = p.Teal
		labelText = p.OnTeal
	}
	cardButton := goui.ButtonBase(c).Width(260).Height(292).Padding(16, 14).Radius(16).Background(bg).Border(width, border)
	cardButton.Children(func() {
		goui.Column(c).Width(228).Height(260).Gap(8).Children(func() {
			goui.Row(c).Height(24).AlignItems(goui.Center).Children(func() {
				goui.Text(c, card.title).FontSize(15).Bold().TextColor(p.Ink)
				if card.popular {
					goui.Box(c).Grow(1)
					goui.Box(c).Padding(3, 8).Radius(999).Background(p.Teal).Children(func() {
						goui.Text(c, "Most popular").FontSize(11).Bold().TextColor(p.OnTeal)
					})
				}
			})
			goui.Text(c, card.price).FontSize(26).Bold().TextColor(p.Ink)
			goui.Text(c, card.unit).FontSize(12).TextColor(p.Muted)
			for _, point := range card.points {
				goui.Text(c, point).FontSize(12).TextColor(p.Muted)
			}
			goui.Box(c).Grow(1)
			goui.Box(c).WidthPercent(100).Padding(10, 12).Radius(999).Background(labelBg).Border(1, labelBorder).Center().Children(func() {
				goui.Text(c, label).FontSize(13.5).Bold().TextColor(labelText)
			})
		})
	})
	if cardButton.Clicked() {
		o.mu.Lock()
		o.selectedPlan = card.plan
		o.mu.Unlock()
	}
}

func (o *Onboarding) ShowWelcome() {
	o.goStep(StepWelcome)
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
