package ui

import (
	"sync"

	goui "github.com/egoist/mygo/ui"
)

const PillBarCount = 9

type PillMode int

const (
	PillListening PillMode = iota
	PillProcessing
	PillDone
)

type Pill struct {
	mu       sync.Mutex
	mode     PillMode
	bands    [PillBarCount]float32
	showHint bool
	progress float32 // 0.0 .. 1.0 during Processing / Done
}

func (p *Pill) SetListening(bands []float32, showHint bool) {
	p.mu.Lock()
	p.mode = PillListening
	for i := 0; i < PillBarCount; i++ {
		if i < len(bands) {
			p.bands[i] = bands[i]
		} else {
			p.bands[i] = 0
		}
	}
	p.showHint = showHint
	p.progress = 0
	p.mu.Unlock()
}

func (p *Pill) SetProcessing(progress float32) {
	if progress < 0 {
		progress = 0
	}
	if progress > 1 {
		progress = 1
	}
	p.mu.Lock()
	p.mode = PillProcessing
	p.showHint = false
	p.progress = progress
	p.mu.Unlock()
}

func (p *Pill) SetDone(progress float32) {
	if progress < 0 {
		progress = 0
	}
	if progress > 1 {
		progress = 1
	}
	p.mu.Lock()
	p.mode = PillDone
	p.showHint = false
	p.progress = progress
	p.mu.Unlock()
}

func (p *Pill) View(c *goui.Context) {
	pal := ActivePalette()
	p.mu.Lock()
	mode := p.mode
	bands := p.bands
	showHint := p.showHint
	progress := p.progress
	p.mu.Unlock()

	c.Root().Background(goui.Transparent)

	// Compact SayEase floating capsule (84x28, ~1/2 of previous size) following ActivePalette:
	//   Top: optional unified HintPill ("Press Right Alt again to finish")
	//   Bottom: 84x28 rounded capsule — 9 live Teal/Green waveform bars (listening)
	//           or full-capsule clipped left-to-right progress fill (processing/done, no text)
	pillBg := pal.Surface
	pillBorder := pal.CanvasEdge
	if !pal.Dark {
		pillBg = White
		pillBorder = LightPalette.Border
	}

	goui.Column(c).Fill().AlignItems(goui.Center).Justify(goui.End).Gap(6).Padding(0, 0, 4, 0).Children(func() {
		if mode == PillListening && showHint {
			HintPill(c, T("Press", "再次按"), "Right Alt", T("again to finish", "完成输入"))
		}

		if mode == PillProcessing || mode == PillDone {
			// Full-capsule clipped liquid progress fill (SayEase Teal -> Green on done), zero text.
			fillCol := goui.RGBA(0x14, 0x9C, 0x9A, 0x7A)
			if pal.Dark {
				fillCol = goui.RGBA(0x2D, 0xD4, 0xBF, 0x6E)
			}
			if mode == PillDone {
				fillCol = goui.RGBA(0x22, 0xC5, 0x5E, 0x8C)
				if pal.Dark {
					fillCol = goui.RGBA(0x4A, 0xDE, 0x80, 0x7E)
				}
			}

			goui.Box(c).Width(84).Height(28).Radius(14).Draw(func(pt *goui.Painter, r goui.Rect) {
				const rad float32 = 14
				pt.Fill(r, pillBg, rad)
				if progress > 0 {
					pt.Clip(r, rad, func() {
						fillRect := goui.Rect{
							X: r.X,
							Y: r.Y,
							W: r.W * progress,
							H: r.H,
						}
						pt.Fill(fillRect, fillCol, 0)
					})
				}
				pt.Stroke(r, pillBorder, rad, 1.2)
			})
			return
		}

		// Listening: 9 slender SayEase Teal/Green bars strictly driven by live mic loudness
		// (when silent, level == 0 -> flat 3px dots with zero fluctuation)
		goui.Box(c).Width(84).Height(28).Radius(14).Background(pillBg).Border(1.2, pillBorder).Center().Padding(4, 12).Children(func() {
			goui.Row(c).Gap(3).Center().Height(20).Children(func() {
				for i := 0; i < PillBarCount; i++ {
					h := barHeight(bands[i], i)
					col := pal.Teal
					if i%2 == 1 {
						col = pal.Green
					}
					goui.Box(c).Width(2.5).Height(h).Radius(1.25).Background(col)
				}
			})
		})
	})
}

// HintPill is the unified, extensible floating hint capsule shared across reminders.
func HintPill(c *goui.Context, prefix, highlight, suffix string) {
	pal := ActivePalette()
	bg := pal.Surface
	border := pal.Border
	if !pal.Dark {
		bg = White
	}
	goui.Box(c).Padding(5, 12).Radius(999).Background(bg).Border(1, border).Children(func() {
		goui.Row(c).AlignItems(goui.Center).Gap(5).Children(func() {
			if prefix != "" {
				goui.Text(c, prefix).FontSize(11.5).TextColor(pal.Muted)
			}
			if highlight != "" {
				goui.Text(c, highlight).FontSize(11.5).Bold().TextColor(pal.Teal)
			}
			if suffix != "" {
				goui.Text(c, suffix).FontSize(11.5).TextColor(pal.Muted)
			}
		})
	})
}

// NudgePill renders the standalone typing-reminder hint displayed right above the typing caret.
type NudgePill struct{}

func (n *NudgePill) View(c *goui.Context) {
	c.Root().Background(goui.Transparent)
	goui.Column(c).Fill().AlignItems(goui.Center).Justify(goui.End).Padding(0, 0, 4, 0).Children(func() {
		HintPill(c, T("Press", "按"), "Right Alt", T("to speak instead of typing", "语音输入更快"))
	})
}

func barHeight(level float32, index int) float32 {
	if level <= 0.001 {
		return 3.0 // strict silence: flat 3px dots, zero fluctuation
	}
	if level > 1 {
		level = 1
	}
	shape := [PillBarCount]float32{0.34, 0.52, 0.72, 0.90, 1.00, 0.90, 0.72, 0.52, 0.34}[index]
	return 3.0 + 15.0*level*shape
}
