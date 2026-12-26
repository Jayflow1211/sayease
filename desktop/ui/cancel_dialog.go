package ui

import (
	"sync"

	goui "github.com/egoist/mygo/ui"
)

const (
	CancelDialogWidth  = 340
	CancelDialogHeight = 56
)

// CancelDialog tells the user dictation was canceled and offers Undo.
type CancelDialog struct {
	mu     sync.Mutex
	OnUndo func()
}

func (d *CancelDialog) View(c *goui.Context) {
	p := ActivePalette()
	d.mu.Lock()
	onUndo := d.OnUndo
	d.mu.Unlock()

	c.Root().Background(goui.Transparent)
	goui.Box(c).Padding(6).Children(func() {
		goui.Row(c).Width(CancelDialogWidth-12).Height(CancelDialogHeight-12).Padding(0, 12).Gap(8).Radius(12).Background(p.Surface).Border(1, p.Border).AlignItems(goui.Center).Children(func() {
			goui.Box(c).Width(16).Height(16).Radius(8).Background(goui.RGB(0x3B, 0x82, 0xF6)).Center().Children(func() {
				goui.Text(c, "i").FontSize(11).Bold().TextColor(goui.RGB(0xFF, 0xFF, 0xFF))
			})
			goui.Text(c, T("Transcription canceled", "转录已取消")).FontSize(13).Bold().TextColor(p.Ink)
			goui.Box(c).Grow(1)
			btn := goui.ButtonBase(c).Padding(5, 12).Radius(8).Background(p.Bg).Border(1, p.Border)
			if btn.Hovered() {
				btn.Border(1, p.SlateLight)
			}
			btn.Children(func() {
				goui.Text(c, T("Undo", "撤销")).FontSize(12.5).TextColor(p.Ink)
			})
			if btn.Clicked() && onUndo != nil {
				onUndo()
			}
		})
	})
}
