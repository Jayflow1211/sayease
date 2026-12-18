package ui

import (
	"sync"

	goui "github.com/egoist/mygo/ui"
)

const (
	CopyDialogWidth      = 380
	copyDialogTextHeight = 72
)

// CopyDialog shows a finished transcript when no text field was detected,
// so the user can copy it and paste somewhere else.
type CopyDialog struct {
	mu        sync.Mutex
	text      string
	copied    bool
	OnCopy    func(text string) error
	OnChanged func()
	OnClose   func()
}

func (d *CopyDialog) SetText(text string) {
	d.mu.Lock()
	d.text = text
	d.copied = false
	d.mu.Unlock()
}

func (d *CopyDialog) Text() string {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.text
}

// CopyDialogHeight is fixed so the copy button stays put when the transcript is long.
func CopyDialogHeight(string) int {
	return 188
}

func (d *CopyDialog) View(c *goui.Context) {
	p := ActivePalette()
	d.mu.Lock()
	text := d.text
	copied := d.copied
	d.mu.Unlock()

	c.Root().Background(goui.Transparent)
	goui.Box(c).Padding(6).Children(func() {
		goui.Column(c).Width(CopyDialogWidth-12).Padding(12, 14).Gap(10).Radius(12).Background(p.Surface).Border(1, p.Border).Children(func() {
			goui.Row(c).AlignItems(goui.Center).Gap(8).Children(func() {
				goui.Box(c).Width(16).Height(16).Radius(8).Background(goui.RGB(0x3B, 0x82, 0xF6)).Center().Children(func() {
					goui.Text(c, "i").FontSize(11).Bold().TextColor(goui.RGB(0xFF, 0xFF, 0xFF))
				})
				goui.Text(c, T("Copy the last transcription", "复制最后的转录")).FontSize(13).Bold().TextColor(p.Ink)
				goui.Box(c).Grow(1)
				if goui.ButtonBase(c).Width(20).Height(20).Radius(4).Background(goui.Transparent).Center().Children(func() {
					goui.Text(c, "×").FontSize(14).TextColor(p.Muted)
				}).Clicked() && d.OnClose != nil {
					d.OnClose()
				}
			})
			goui.Box(c).Width(CopyDialogWidth - 40).Height(copyDialogTextHeight).Children(func() {
				goui.Scroll(c).Fill().Children(func() {
					goui.Text(c, "\""+text+"\"").FontSize(13.5).TextColor(p.Ink)
				})
			})
			goui.Row(c).Center().Children(func() {
				label := T("Copy", "复制")
				if copied {
					label = T("Copied", "已复制")
				}
				btn := goui.ButtonBase(c).Padding(5, 16).Radius(8).Background(p.Bg).Border(1, p.Border)
				if btn.Hovered() && !copied {
					btn.Border(1, p.SlateLight)
				}
				btn.Children(func() {
					goui.Row(c).Center().Gap(6).Children(func() {
						if copied {
							goui.Text(c, "✓").FontSize(12).Bold().TextColor(p.Green)
						}
						goui.Text(c, label).FontSize(12.5).TextColor(p.Ink)
					})
				})
				if btn.Clicked() {
					d.copy()
				}
			})
		})
	})
}

func (d *CopyDialog) copy() {
	d.mu.Lock()
	text := d.text
	onCopy := d.OnCopy
	d.mu.Unlock()
	if text == "" || onCopy == nil {
		return
	}
	if err := onCopy(text); err != nil {
		return
	}
	d.mu.Lock()
	d.copied = true
	changed := d.OnChanged
	d.mu.Unlock()
	if changed != nil {
		changed()
	}
}
