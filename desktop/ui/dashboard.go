package ui

import (
	"fmt"
	"strings"
	"sync"
	"time"

	goui "github.com/egoist/mygo/ui"

	"github.com/sayease/desktop/core"
)

type DashboardCallbacks struct {
	OnSelectUILocale func(locale string)
	OnSelectLanguage func(code string)
	OnSelectMic      func(name string)
	OnSaveVocabulary func(terms []string)
	OnToggleTheme    func(theme string)
	OnToggleStartup  func(enabled bool)
	OnToggleSound    func(muted bool)
	OnOpenOnboarding func()
	OnSignIn         func()
	OnSignOut        func()
	OnUpgrade        func()
	OnOpenURL        func(url string)
}

type Dashboard struct {
	mu           sync.Mutex
	tab          string // "account" | "settings" | "about"
	uiLocale     string
	languages    []core.Language
	activeLang   string
	mics         []string
	activeMic    string
	vocabulary   []string
	accountEmail string
	plan         string // "free" | "pro"
	billingPlan  string // "monthly" | "yearly" | "lifetime" | ""
	proUntil     string // RFC3339 period end from /v1/status, empty for lifetime
	usagePct     int
	autoStart    bool
	soundMuted   bool
	statusMsg    string
	statusErr    bool
	newTerm      string
	selLocale    string
	selLang      string
	cb           DashboardCallbacks
}

func NewDashboard(cb DashboardCallbacks) *Dashboard {
	return &Dashboard{
		tab:        "settings",
		uiLocale:   "en",
		activeLang: "en",
		selLocale:  "en",
		selLang:    "en",
		plan:       "free",
		cb:         cb,
	}
}

func (d *Dashboard) SetTab(tab string) {
	if tab != "account" && tab != "settings" && tab != "about" {
		tab = "settings"
	}
	d.mu.Lock()
	d.tab = tab
	d.mu.Unlock()
}

func (d *Dashboard) Update(
	uiLocale string,
	languages []core.Language,
	activeLang string,
	mics []string,
	activeMic string,
	vocab []string,
	accountEmail string,
	plan string,
	usagePct int,
	autoStart bool,
	soundMuted bool,
	billingPlan string,
	proUntil string,
) {
	d.mu.Lock()
	if uiLocale == "" {
		uiLocale = "en"
	}
	d.uiLocale = uiLocale
	d.languages = append([]core.Language(nil), languages...)
	d.activeLang = activeLang
	d.mics = append([]string(nil), mics...)
	d.activeMic = activeMic
	d.vocabulary = append([]string(nil), vocab...)
	d.accountEmail = accountEmail
	if plan == "pro" {
		d.plan = "pro"
		d.billingPlan = billingPlan
		d.proUntil = proUntil
	} else {
		d.plan = "free"
		d.billingPlan = ""
		d.proUntil = ""
	}
	if usagePct < 0 {
		usagePct = 0
	}
	if usagePct > 100 {
		usagePct = 100
	}
	d.usagePct = usagePct
	d.autoStart = autoStart
	d.soundMuted = soundMuted
	d.mu.Unlock()
}

func (d *Dashboard) SetStatus(msg string, isErr bool) {
	d.mu.Lock()
	d.statusMsg = msg
	d.statusErr = isErr
	d.mu.Unlock()
}

func (d *Dashboard) View(c *goui.Context) {
	p := ActivePalette()
	d.mu.Lock()
	tab := d.tab
	uiLocale := d.uiLocale
	languages := append([]core.Language(nil), d.languages...)
	activeLang := d.activeLang
	mics := append([]string(nil), d.mics...)
	activeMic := d.activeMic
	vocab := append([]string(nil), d.vocabulary...)
	accountEmail := d.accountEmail
	plan := d.plan
	billingPlan := d.billingPlan
	proUntil := d.proUntil
	usagePct := d.usagePct
	autoStart := d.autoStart
	soundMuted := d.soundMuted
	statusMsg := d.statusMsg
	statusErr := d.statusErr
	d.mu.Unlock()

	d.selLocale = uiLocale
	d.selLang = activeLang

	c.Root().Background(p.Bg)
	goui.Row(c).Fill().Children(func() {
		// Left sidebar (fixed 216px)
		goui.Box(c).Width(216).HeightPercent(100).Background(p.Surface).BorderWidth(0, 1, 0, 0).BorderColor(p.Border).Padding(18, 14).Children(func() {
			goui.Column(c).Fill().Gap(6).Children(func() {
				// Brand + Plan pill
				goui.Row(c).AlignItems(goui.Center).Gap(8).Padding(4, 10).Children(func() {
					BrandLogo(c, 22, 17.5)
					planLabel := T("Free", "免费版")
					if plan == "pro" {
						planLabel = "Pro"
					}
					goui.Box(c).Padding(2, 7).Radius(6).Background(p.Bg).Border(1, p.Border).Children(func() {
						goui.Text(c, planLabel).FontSize(11).Bold().TextColor(p.Muted)
					})
				})

				goui.Box(c).Height(10)
				d.navItem(c, p, "account", T("Account", "账户"), tab == "account")
				d.navItem(c, p, "settings", T("Settings", "设置"), tab == "settings")
				d.navItem(c, p, "about", T("About", "关于"), tab == "about")

				goui.Box(c).Grow(1)

				// Bottom Upgrade Card (Free users see usage percentage + centered Upgrade button)
				if plan != "pro" {
					goui.Box(c).WidthPercent(100).Padding(14).Radius(14).Background(p.Bg).Border(1, p.Border).Children(func() {
						goui.Column(c).Gap(10).Children(func() {
							goui.Text(c, T("Get Pro", "升级到 Pro")).FontSize(13).Bold().TextColor(p.Ink)
							goui.Row(c).AlignItems(goui.Center).Justify(goui.SpaceBetween).Children(func() {
								goui.Text(c, fmt.Sprintf(T("%d%% used", "已用 %d%%"), usagePct)).FontSize(12).Bold().TextColor(p.Muted)
								goui.Text(c, T("Free", "免费")).FontSize(11.5).TextColor(p.SlateLight)
							})
							goui.Box(c).WidthPercent(100).Height(5).Radius(3).Background(p.Border).Children(func() {
								barPct := float32(usagePct)
								if barPct < 4 && usagePct > 0 {
									barPct = 4
								}
								goui.Box(c).WidthPercent(barPct).Height(5).Radius(3).Background(p.Teal)
							})
							if goui.ButtonBase(c).WidthPercent(100).Padding(9, 14).Radius(999).Background(p.Teal).Center().Children(func() {
								goui.Text(c, T("Upgrade", "升级")).FontSize(13.5).Bold().TextColor(p.OnTeal)
							}).Clicked() && d.cb.OnUpgrade != nil {
								go d.cb.OnUpgrade()
							}
						})
					})
				} else {
					goui.Box(c).WidthPercent(100).Padding(12).Radius(12).Background(p.TealSoft).Center().Children(func() {
						goui.Text(c, "SayEase Pro ✓").FontSize(13).Bold().TextColor(p.TealDark)
					})
				}
			})
		})

		// Right content area
		goui.Scroll(c).Grow(1).HeightPercent(100).Padding(26, 32).Children(func() {
			goui.Column(c).Gap(18).Children(func() {
				if statusMsg != "" {
					col := p.Teal
					if statusErr {
						col = p.DangerText
					}
					goui.Box(c).Padding(10, 14).Radius(10).Background(p.Surface).Border(1, p.Border).Children(func() {
						goui.Text(c, statusMsg).FontSize(13).TextColor(col)
					})
				}
				switch tab {
				case "account":
					d.renderAccount(c, p, accountEmail, plan, billingPlan, proUntil, usagePct)
				case "about":
					d.renderAbout(c, p)
				default:
					d.renderSettings(c, p, languages, mics, activeMic, vocab, autoStart, soundMuted)
				}
			})
		})
	})
}

func (d *Dashboard) navItem(c *goui.Context, p Palette, id, label string, active bool) {
	bg := goui.Transparent
	fg := p.Muted
	if active {
		bg = p.TealSoft
		fg = p.TealDark
	}
	if goui.ButtonBase(c).WidthPercent(100).Padding(9, 12).Radius(10).Background(bg).Justify(goui.Start).Children(func() {
		if active {
			goui.Text(c, label).FontSize(13.5).Bold().TextColor(fg)
		} else {
			goui.Text(c, label).FontSize(13.5).TextColor(fg)
		}
	}).Clicked() {
		d.SetTab(id)
	}
}

func proBillingTitle(billing string) string {
	switch billing {
	case "monthly":
		return T("Pro Monthly", "Pro 月付")
	case "yearly":
		return T("Pro Annual", "Pro 年付")
	case "lifetime":
		return T("Pro Lifetime", "Pro 终身")
	default:
		return "Pro"
	}
}

func formatAccessUntil(raw string) string {
	parsed, err := time.Parse(time.RFC3339, raw)
	if err != nil {
		return ""
	}
	local := parsed.Local()
	if Locale() == "zh-CN" {
		return "到期：" + local.Format("2006年1月2日 15:04")
	}
	return "Until " + local.Format("Jan 2, 2006, 3:04 PM")
}

func (d *Dashboard) renderAccount(c *goui.Context, p Palette, email, plan, billingPlan, proUntil string, usagePct int) {
	planLabel := T("Free", "免费版")
	if plan == "pro" {
		planLabel = proBillingTitle(billingPlan)
	}
	goui.Row(c).AlignItems(goui.Center).Gap(10).Children(func() {
		goui.Text(c, T("Account", "账户")).FontSize(22).Bold().TextColor(p.Ink)
		goui.Box(c).Padding(3, 8).Radius(6).Background(p.Surface).Border(1, p.Border).Children(func() {
			goui.Text(c, planLabel).FontSize(12).Bold().TextColor(p.Muted)
		})
	})

	card(c, p, T("Email", "邮箱"), T("Your signed-in SayEase account.", "您当前登录的 SayEase 账户。"), func() {
		goui.Row(c).AlignItems(goui.Center).Justify(goui.SpaceBetween).Children(func() {
			if email != "" {
				goui.Text(c, email).FontSize(14).Bold().TextColor(p.Ink)
				if SecondaryButton(c, T("Sign out", "退出登录")).Clicked() && d.cb.OnSignOut != nil {
					go d.cb.OnSignOut()
				}
			} else {
				goui.Text(c, T("Not signed in", "未登录")).FontSize(13.5).TextColor(p.Muted)
				if BrandButton(c, T("Continue with Google", "使用 Google 登录")).Clicked() && d.cb.OnSignIn != nil {
					go d.cb.OnSignIn()
				}
			}
		})
	})

	card(c, p, T("Subscription", "订阅"), T("Manage your SayEase plan and usage.", "管理您的 SayEase 方案与用量。"), func() {
		goui.Row(c).AlignItems(goui.Center).Justify(goui.SpaceBetween).Children(func() {
			goui.Column(c).Gap(2).Children(func() {
				goui.Text(c, planLabel).FontSize(14).Bold().TextColor(p.Ink)
				if plan != "pro" {
					goui.Text(c, fmt.Sprintf(T("Free quota used: %d%%", "免费额度已用：%d%%"), usagePct)).FontSize(12.5).TextColor(p.Muted)
				} else if until := formatAccessUntil(proUntil); until != "" {
					goui.Text(c, until).FontSize(12.5).TextColor(p.TealDark)
				}
			})
			if plan != "pro" {
				if BrandButton(c, T("Upgrade", "升级")).Clicked() && d.cb.OnUpgrade != nil {
					go d.cb.OnUpgrade()
				}
			}
		})
	})
}

func (d *Dashboard) renderSettings(c *goui.Context, p Palette, languages []core.Language, mics []string, activeMic string, vocab []string, autoStart bool, soundMuted bool) {
	goui.Text(c, T("Settings", "设置")).FontSize(22).Bold().TextColor(p.Ink)

	// Shortcuts
	card(c, p, T("Shortcuts", "快捷键"), T("Press once to start dictating, press again to insert.", "按一次开始说话，再按一次自动输入文字。"), func() {
		goui.Row(c).AlignItems(goui.Center).Justify(goui.SpaceBetween).Children(func() {
			goui.Column(c).Gap(2).Children(func() {
				goui.Text(c, T("Voice Dictation", "语音听写")).FontSize(14).Bold().TextColor(p.Ink)
				goui.Text(c, T("Tap to start and stop dictation anywhere.", "在任意应用中轻按开启或结束语音听写。")).FontSize(12).TextColor(p.Muted)
			})
			Keycap(c, "Right Alt", false)
		})
	})

	// Language (Interface Language + Dictation Language)
	card(c, p, T("Language", "语言"), "", func() {
		langOpts := make([]SelectOption, 0, len(languages))
		for _, lang := range languages {
			langOpts = append(langOpts, SelectOption{
				Value: lang.Code,
				Label: DictationLangLabel(lang),
			})
		}
		goui.Column(c).Gap(16).Children(func() {
			// Interface Language
			goui.Row(c).AlignItems(goui.Center).Justify(goui.SpaceBetween).Gap(16).Children(func() {
				goui.Column(c).Grow(1).Gap(3).Children(func() {
					goui.Text(c, T("Interface Language", "界面语言")).FontSize(14).Bold().TextColor(p.Ink)
					goui.Text(c, T("Choose the language used for the user interface.", "选择用户界面使用的语言。")).FontSize(12.5).TextColor(p.Muted)
				})
				if DropdownSelect(c, &d.selLocale, InterfaceLocaleOptions()) && d.cb.OnSelectUILocale != nil {
					next := d.selLocale
					go d.cb.OnSelectUILocale(next)
				}
			})

			goui.Box(c).WidthPercent(100).Height(1).Background(p.Border)

			goui.Row(c).AlignItems(goui.Center).Justify(goui.SpaceBetween).Gap(16).Children(func() {
				goui.Column(c).Grow(1).Gap(3).Children(func() {
					goui.Text(c, T("Dictation Language", "听写语言")).FontSize(14).Bold().TextColor(p.Ink)
					goui.Text(c, T("Choose the language you speak when dictating.", "选择语音听写时使用的语言。")).FontSize(12.5).TextColor(p.Muted)
				})
				if DropdownSelect(c, &d.selLang, langOpts) && d.cb.OnSelectLanguage != nil {
					next := d.selLang
					go d.cb.OnSelectLanguage(next)
				}
			})
		})
	})

	// Audio
	card(c, p, T("Audio", "音频"), T("Microphone input and interactive sound cues.", "麦克风输入与交互提示音。"), func() {
		goui.Column(c).Gap(12).Children(func() {
			goui.Text(c, T("Microphone", "麦克风")).FontSize(13).Bold().TextColor(p.Ink)
			goui.Column(c).Gap(6).Children(func() {
				allMics := append([]string{""}, mics...)
				for _, mic := range allMics {
					mic := mic
					label := mic
					if label == "" {
						label = T("System Default", "系统默认")
					}
					if mic == activeMic {
						if BrandButton(c, label+" ✓").Clicked() && d.cb.OnSelectMic != nil {
							go d.cb.OnSelectMic(mic)
						}
					} else {
						if SecondaryButton(c, label).Clicked() && d.cb.OnSelectMic != nil {
							go d.cb.OnSelectMic(mic)
						}
					}
				}
			})
			goui.Row(c).AlignItems(goui.Center).Justify(goui.SpaceBetween).Children(func() {
				goui.Column(c).Gap(2).Children(func() {
					goui.Text(c, T("Interaction Sounds", "交互提示音")).FontSize(13.5).Bold().TextColor(p.Ink)
					goui.Text(c, T("Play soft chimes on startup, record, and completion.", "启动、录音和完成时播放柔和提示音。")).FontSize(12).TextColor(p.Muted)
				})
				if !soundMuted {
					if BrandButton(c, T("On ✓", "开启 ✓")).Clicked() && d.cb.OnToggleSound != nil {
						go d.cb.OnToggleSound(true)
					}
				} else {
					if SecondaryButton(c, T("Off", "关闭")).Clicked() && d.cb.OnToggleSound != nil {
						go d.cb.OnToggleSound(false)
					}
				}
			})
		})
	})

	// Personal Dictionary
	card(c, p, T("Personal Dictionary", "个人词库"), T("Names, product terms, and technical words.", "人名、产品名和专业术语，确保精确拼写与大小写。"), func() {
		goui.Column(c).Gap(10).Children(func() {
			goui.Row(c).Gap(8).Children(func() {
				input := goui.TextInput(c, &d.newTerm).Grow(1).Background(p.Bg).TextColor(p.Ink).Border(1, p.Border).Placeholder(T("e.g. SayEase, Linear, Kubernetes", "例如：SayEase, Linear, Kubernetes"))
				addClicked := BrandButton(c, T("Add", "添加")).Clicked()
				if (addClicked || input.Submitted()) && strings.TrimSpace(d.newTerm) != "" {
					next := append(append([]string(nil), vocab...), strings.TrimSpace(d.newTerm))
					d.newTerm = ""
					if d.cb.OnSaveVocabulary != nil {
						go d.cb.OnSaveVocabulary(next)
					}
				}
			})
			if len(vocab) > 0 {
				goui.Row(c).Wrap().Gap(8).Children(func() {
					for idx, term := range vocab {
						idx, term := idx, term
						if SecondaryButton(c, term+"  ×").Clicked() {
							next := make([]string, 0, len(vocab)-1)
							next = append(next, vocab[:idx]...)
							next = append(next, vocab[idx+1:]...)
							if d.cb.OnSaveVocabulary != nil {
								go d.cb.OnSaveVocabulary(next)
							}
						}
					}
				})
			}
		})
	})

	// General (Appearance + Startup)
	card(c, p, T("General", "通用"), T("Appearance and startup behavior.", "外观主题与开机启动行为。"), func() {
		goui.Column(c).Gap(12).Children(func() {
			goui.Row(c).AlignItems(goui.Center).Justify(goui.SpaceBetween).Children(func() {
				goui.Text(c, T("Appearance", "外观")).FontSize(13.5).Bold().TextColor(p.Ink)
				goui.Row(c).Gap(8).Children(func() {
					if !p.Dark {
						BrandButton(c, T("Light ✓", "浅色 ✓"))
						if SecondaryButton(c, T("Dark", "深色")).Clicked() && d.cb.OnToggleTheme != nil {
							go d.cb.OnToggleTheme("dark")
						}
					} else {
						if SecondaryButton(c, T("Light", "浅色")).Clicked() && d.cb.OnToggleTheme != nil {
							go d.cb.OnToggleTheme("light")
						}
						BrandButton(c, T("Dark ✓", "深色 ✓"))
					}
				})
			})
			goui.Row(c).AlignItems(goui.Center).Justify(goui.SpaceBetween).Children(func() {
				goui.Column(c).Gap(2).Children(func() {
					goui.Text(c, T("Launch at login", "开机自启")).FontSize(13.5).Bold().TextColor(p.Ink)
					goui.Text(c, T("Open SayEase automatically when Windows starts.", "Windows 启动时自动运行 SayEase。")).FontSize(12).TextColor(p.Muted)
				})
				if autoStart {
					if BrandButton(c, T("On ✓", "开启 ✓")).Clicked() && d.cb.OnToggleStartup != nil {
						go d.cb.OnToggleStartup(false)
					}
				} else {
					if SecondaryButton(c, T("Off", "关闭")).Clicked() && d.cb.OnToggleStartup != nil {
						go d.cb.OnToggleStartup(true)
					}
				}
			})
		})
	})
}

func (d *Dashboard) renderAbout(c *goui.Context, p Palette) {
	goui.Text(c, T("About", "关于")).FontSize(22).Bold().TextColor(p.Ink)

	card(c, p, "SayEase Desktop", T("Fast, private voice typing for Windows.", "快速、私密的 Windows 语音输入工具。"), func() {
		goui.Column(c).Gap(14).Children(func() {
			goui.Row(c).AlignItems(goui.Center).Justify(goui.SpaceBetween).Children(func() {
				goui.Column(c).Gap(6).Children(func() {
					BrandLogo(c, 24, 19)
					goui.Text(c, T("Version v0.1.0 (Beta)", "版本 v0.1.0 (Beta)")).FontSize(12.5).TextColor(p.Muted)
				})
				if SecondaryButton(c, T("Setup Guide", "新手引导")).Clicked() && d.cb.OnOpenOnboarding != nil {
					go d.cb.OnOpenOnboarding()
				}
			})
			aboutLinkRow(c, p, T("Privacy Policy", "隐私政策"), "https://sayease.work/privacy", d.cb.OnOpenURL)
			aboutLinkRow(c, p, T("Terms of Service", "服务条款"), "https://sayease.work/terms", d.cb.OnOpenURL)
		})
	})
}

func aboutLinkRow(c *goui.Context, p Palette, label, targetURL string, open func(string)) {
	if goui.ButtonBase(c).WidthPercent(100).Padding(10, 12).Radius(10).Background(p.Bg).Border(1, p.Border).Justify(goui.SpaceBetween).Children(func() {
		goui.Text(c, label).FontSize(13.5).TextColor(p.Ink)
		goui.Text(c, "↗").FontSize(13.5).TextColor(p.Muted)
	}).Clicked() && open != nil {
		go open(targetURL)
	}
}
