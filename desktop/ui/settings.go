package ui

import (
	"strings"
	"sync"

	goui "github.com/egoist/mygo/ui"

	"github.com/sayease/desktop/core"
)

type SettingsCallbacks struct {
	OnSelectLanguage func(code string)
	OnSelectMic      func(name string)
	OnSaveVocabulary func(terms []string)
	OnToggleTheme    func(theme string)
}

type Settings struct {
	mu           sync.Mutex
	languages    []core.Language
	activeLang   string
	mics         []string
	activeMic    string
	vocabulary   []string
	accountEmail string
	statusMsg    string
	statusError  bool
	newTerm      string
	cb           SettingsCallbacks
}

func NewSettings(cb SettingsCallbacks) *Settings {
	return &Settings{cb: cb}
}

func (s *Settings) Update(languages []core.Language, activeLang string, mics []string, activeMic string, vocab []string, accountEmail string) {
	s.mu.Lock()
	s.languages = append([]core.Language(nil), languages...)
	s.activeLang = activeLang
	s.mics = append([]string(nil), mics...)
	s.activeMic = activeMic
	s.vocabulary = append([]string(nil), vocab...)
	s.accountEmail = accountEmail
	s.mu.Unlock()
}

func (s *Settings) SetStatus(msg string, isErr bool) {
	s.mu.Lock()
	s.statusMsg = msg
	s.statusError = isErr
	s.mu.Unlock()
}

func (s *Settings) View(c *goui.Context) {
	p := ActivePalette()
	s.mu.Lock()
	languages := append([]core.Language(nil), s.languages...)
	activeLang := s.activeLang
	mics := append([]string(nil), s.mics...)
	activeMic := s.activeMic
	vocab := append([]string(nil), s.vocabulary...)
	accountEmail := s.accountEmail
	statusMsg := s.statusMsg
	statusErr := s.statusError
	s.mu.Unlock()

	c.Root().Background(p.Bg)
	goui.Scroll(c).Fill().Padding(20).Children(func() {
		goui.Column(c).Gap(16).Children(func() {
			goui.Row(c).AlignItems(goui.Center).Gap(10).Children(func() {
				BrandLogo(c, 24, 20)
				goui.Text(c, "Settings").FontSize(20).Bold().TextColor(p.Ink)
			})
			goui.Text(c, "Press Right Alt anywhere to dictate. Zero audio retention.").FontSize(13).TextColor(p.Muted)

			if statusMsg != "" {
				col := p.Teal
				if statusErr {
					col = p.DangerText
				}
				goui.Box(c).Padding(10, 14).Radius(10).Background(p.Surface).Border(1, p.Border).Children(func() {
					goui.Text(c, statusMsg).FontSize(13).TextColor(col)
				})
			}

			// Appearance Card (Light / Dark)
			card(c, p, "Appearance", "Switch between Light (white + teal) and Dark (black + teal) theme.", func() {
				goui.Row(c).Gap(10).Children(func() {
					if !p.Dark {
						BrandButton(c, "Light ✓")
						if SecondaryButton(c, "Dark").Clicked() && s.cb.OnToggleTheme != nil {
							go s.cb.OnToggleTheme("dark")
						}
					} else {
						if SecondaryButton(c, "Light").Clicked() && s.cb.OnToggleTheme != nil {
							go s.cb.OnToggleTheme("light")
						}
						BrandButton(c, "Dark ✓")
					}
				})
			})

			// Account Card
			if accountEmail != "" {
				card(c, p, "Account", "Signed in via Google.", func() {
					goui.Text(c, accountEmail).FontSize(13.5).Bold().TextColor(p.Ink)
				})
			}

			// Language Card
			card(c, p, "Dictation Language", "Choose your preferred dictation language.", func() {
				goui.Row(c).Wrap().Gap(8).Children(func() {
					for _, lang := range languages {
						lang := lang
						label := lang.Name
						if lang.Code == activeLang {
							if BrandButton(c, label+" ✓").Clicked() && s.cb.OnSelectLanguage != nil {
								go s.cb.OnSelectLanguage(lang.Code)
							}
						} else {
							if SecondaryButton(c, label).Clicked() && s.cb.OnSelectLanguage != nil {
								go s.cb.OnSelectLanguage(lang.Code)
							}
						}
					}
				})
			})

			// Microphone Card
			card(c, p, "Microphone", "Pick your active input device.", func() {
				goui.Column(c).Gap(8).Children(func() {
					allMics := append([]string{""}, mics...)
					for _, mic := range allMics {
						mic := mic
						label := mic
						if label == "" {
							label = "System Default"
						}
						if mic == activeMic {
							if BrandButton(c, label+" ✓").Clicked() && s.cb.OnSelectMic != nil {
								go s.cb.OnSelectMic(mic)
							}
						} else {
							if SecondaryButton(c, label).Clicked() && s.cb.OnSelectMic != nil {
								go s.cb.OnSelectMic(mic)
							}
						}
					}
				})
			})

			// Personal Dictionary Card
			card(c, p, "Personal Dictionary", "Names, product terms, and technical words.", func() {
				goui.Column(c).Gap(10).Children(func() {
					goui.Row(c).Gap(8).Children(func() {
						input := goui.TextInput(c, &s.newTerm).Grow(1).Background(p.Bg).TextColor(p.Ink).Border(1, p.Border).Placeholder("e.g. SayEase, Linear, Kubernetes")
						addClicked := BrandButton(c, "Add").Clicked()
						if (addClicked || input.Submitted()) && strings.TrimSpace(s.newTerm) != "" {
							next := append(append([]string(nil), vocab...), strings.TrimSpace(s.newTerm))
							s.newTerm = ""
							if s.cb.OnSaveVocabulary != nil {
								go s.cb.OnSaveVocabulary(next)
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
									if s.cb.OnSaveVocabulary != nil {
										go s.cb.OnSaveVocabulary(next)
									}
								}
							}
						})
					}
				})
			})
		})
	})
}

func card(c *goui.Context, p Palette, title, subtitle string, body func()) {
	goui.Box(c).Padding(16, 18).Radius(14).Background(p.Surface).Border(1, p.Border).Children(func() {
		goui.Column(c).Gap(10).Children(func() {
			goui.Column(c).Gap(2).Children(func() {
				goui.Text(c, title).FontSize(15).Bold().TextColor(p.Ink)
				if subtitle != "" {
					goui.Text(c, subtitle).FontSize(12).TextColor(p.Muted)
				}
			})
			body()
		})
	})
}
