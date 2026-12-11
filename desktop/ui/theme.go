package ui

import (
	"sync"

	goui "github.com/egoist/mygo/ui"
)

type Palette struct {
	Dark       bool
	Bg         goui.Color
	Surface    goui.Color
	Canvas     goui.Color
	CanvasEdge goui.Color
	Border     goui.Color
	SlateLight goui.Color
	Ink        goui.Color
	Muted      goui.Color
	Teal       goui.Color
	TealDark   goui.Color
	TealSoft   goui.Color
	Green      goui.Color
	LiveGreen  goui.Color
	DangerText goui.Color
	OnTeal     goui.Color
}

var (
	LightPalette = Palette{
		Dark:       false,
		Bg:         goui.RGB(0xF8, 0xFA, 0xFC),
		Surface:    goui.RGB(0xFF, 0xFF, 0xFF),
		Canvas:     goui.RGB(0xEE, 0xF8, 0xF6),
		CanvasEdge: goui.RGB(0xC7, 0xE6, 0xE2),
		Border:     goui.RGB(0xE2, 0xE8, 0xF0),
		SlateLight: goui.RGB(0x94, 0xA3, 0xB8),
		Ink:        goui.RGB(0x0F, 0x17, 0x2A),
		Muted:      goui.RGB(0x47, 0x55, 0x69),
		Teal:       goui.RGB(0x14, 0x9C, 0x9A),
		TealDark:   goui.RGB(0x0F, 0x76, 0x6E),
		TealSoft:   goui.RGB(0xE6, 0xF8, 0xF8),
		Green:      goui.RGB(0x22, 0xC5, 0x5E),
		LiveGreen:  goui.RGB(0x3E, 0xE6, 0x80),
		DangerText: goui.RGB(0xB9, 0x1C, 0x1C),
		OnTeal:     goui.RGB(0xFF, 0xFF, 0xFF),
	}

	DarkPalette = Palette{
		Dark:       true,
		Bg:         goui.RGB(0x0B, 0x0F, 0x14),
		Surface:    goui.RGB(0x13, 0x1A, 0x22),
		Canvas:     goui.RGB(0x0E, 0x16, 0x1A),
		CanvasEdge: goui.RGB(0x1D, 0x35, 0x36),
		Border:     goui.RGB(0x22, 0x2E, 0x3A),
		SlateLight: goui.RGB(0x64, 0x74, 0x8B),
		Ink:        goui.RGB(0xF1, 0xF5, 0xF9),
		Muted:      goui.RGB(0x94, 0xA3, 0xB8),
		Teal:       goui.RGB(0x14, 0x9C, 0x9A),
		TealDark:   goui.RGB(0x2D, 0xD4, 0xBF),
		TealSoft:   goui.RGB(0x12, 0x2B, 0x2C),
		Green:      goui.RGB(0x22, 0xC5, 0x5E),
		LiveGreen:  goui.RGB(0x3E, 0xE6, 0x80),
		DangerText: goui.RGB(0xF8, 0x71, 0x71),
		OnTeal:     goui.RGB(0xFF, 0xFF, 0xFF),
	}

	// Keep static color aliases used by pill.go
	White  = LightPalette.Surface
	Border = LightPalette.Border
	Teal   = LightPalette.Teal
	Green  = LightPalette.Green
	Mint   = goui.RGB(0x5E, 0xEA, 0xD4)

	themeMu   sync.RWMutex
	themeName = "light"
)

func SetTheme(name string) {
	themeMu.Lock()
	if name == "dark" {
		themeName = "dark"
	} else {
		themeName = "light"
	}
	themeMu.Unlock()
}

func ThemeName() string {
	themeMu.RLock()
	defer themeMu.RUnlock()
	return themeName
}

func ActivePalette() Palette {
	if ThemeName() == "dark" {
		return DarkPalette
	}
	return LightPalette
}

func BrandButton(c *goui.Context, label string) goui.Element {
	p := ActivePalette()
	return goui.ButtonBase(c).Padding(9, 18).Radius(999).Background(p.Teal).Children(func() {
		goui.Text(c, label).FontSize(13.5).Bold().TextColor(p.OnTeal)
	})
}

func SecondaryButton(c *goui.Context, label string) goui.Element {
	p := ActivePalette()
	return goui.ButtonBase(c).Padding(9, 16).Radius(999).Background(p.Surface).Border(1, p.Border).Children(func() {
		goui.Text(c, label).FontSize(13.5).TextColor(p.Ink)
	})
}

func LinkButton(c *goui.Context, label string) goui.Element {
	p := ActivePalette()
	return goui.ButtonBase(c).Padding(4, 2).Background(goui.Transparent).Children(func() {
		goui.Text(c, label).FontSize(13).TextColor(p.Muted)
	})
}

func Keycap(c *goui.Context, label string, active bool) {
	p := ActivePalette()
	bg := p.TealSoft
	border := p.CanvasEdge
	fg := p.TealDark
	if active {
		bg = p.Teal
		border = p.TealDark
		fg = p.OnTeal
	}
	goui.Box(c).Padding(3, 9).Radius(7).Background(bg).Border(1, border).Children(func() {
		goui.Text(c, label).FontSize(12.5).Bold().TextColor(fg)
	})
}

// BrandMark draws the 4-bar SayEase waveform icon matching the website & Chrome extension.
func BrandMark(c *goui.Context, size float32) {
	p := ActivePalette()
	barW := size * 0.125
	if barW < 2.5 {
		barW = 2.5
	}
	gap := size * 0.09
	if gap < 2 {
		gap = 2
	}
	rad := barW / 2
	innerCol := p.Teal
	outerCol := Mint
	if p.Dark {
		innerCol = goui.RGB(0x20, 0xB8, 0xB5)
		outerCol = Mint
	}
	heights := [4]float32{
		size * 0.28,
		size * 0.62,
		size * 0.80,
		size * 0.46,
	}
	cols := [4]goui.Color{outerCol, innerCol, innerCol, outerCol}
	goui.Row(c).Height(size).AlignItems(goui.Center).Gap(gap).Children(func() {
		for i := 0; i < 4; i++ {
			goui.Box(c).Width(barW).Height(heights[i]).Radius(rad).Background(cols[i])
		}
	})
}

// BrandLogo renders the unified SayEase lockup (4-bar waveform mark + bold SayEase wordmark).
func BrandLogo(c *goui.Context, iconSize, fontSize float32) {
	p := ActivePalette()
	textCol := p.Teal
	if p.Dark {
		textCol = Mint
	}
	goui.Row(c).AlignItems(goui.Center).Gap(iconSize * 0.34).Children(func() {
		BrandMark(c, iconSize)
		goui.Text(c, "SayEase").FontSize(fontSize).Bold().TextColor(textCol)
	})
}

// DropdownSelect renders a sleek rounded select box matching our Light/Dark palette.
func DropdownSelect(c *goui.Context, selected *string, options []SelectOption) bool {
	p := ActivePalette()
	currentLabel := *selected
	for _, opt := range options {
		if opt.Value == *selected {
			currentLabel = opt.Label
			break
		}
	}
	sel := goui.SelectBase(c, selected)
	sel.Trigger.MinWidth(216).Padding(8, 14).Radius(10).Background(p.Bg).Border(1, p.Border).Justify(goui.SpaceBetween).AlignItems(goui.Center).Gap(12).Children(func() {
		goui.Text(c, currentLabel).FontSize(13).TextColor(p.Ink)
		goui.Text(c, "▾").FontSize(12).TextColor(p.Muted)
	})
	sel.Popup(func(panel goui.Element) {
		panel.MinWidth(216).Padding(6).Radius(12).Background(p.Surface).Border(1, p.Border)
		for _, opt := range options {
			opt := opt
			isSelected := opt.Value == *selected
			item := sel.Item(opt.Value).Padding(8, 12).Radius(8).Justify(goui.SpaceBetween).AlignItems(goui.Center).Gap(10)
			if item.Highlighted() {
				item.Background(p.TealSoft)
			}
			item.Children(func() {
				fg := p.Ink
				if isSelected || item.Highlighted() {
					fg = p.TealDark
				}
				if isSelected {
					goui.Text(c, opt.Label).FontSize(13).Bold().TextColor(fg)
					goui.Text(c, "✓").FontSize(12.5).Bold().TextColor(p.Teal)
				} else {
					goui.Text(c, opt.Label).FontSize(13).TextColor(fg)
				}
			})
		}
	})
	return sel.Trigger.Changed()
}
