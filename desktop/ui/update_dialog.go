package ui

import (
	"sync"

	goui "github.com/egoist/mygo/ui"
)

const (
	UpdateDialogWidth  = 340
	UpdateDialogHeight = 132
)

// UpdateDialog offers a restart once a newer installer has been downloaded and verified.
type UpdateDialog struct {
	mu         sync.Mutex
	version    string
	restarting bool
	OnRestart  func()
	OnClose    func()
}

func (d *UpdateDialog) SetVersion(version string) {
	d.mu.Lock()
	d.version = version
	d.restarting = false
	d.mu.Unlock()
}

func (d *UpdateDialog) View(c *goui.Context) {
	p := ActivePalette()
	d.mu.Lock()
	version := d.version
	restarting := d.restarting
	d.mu.Unlock()

	c.Root().Background(goui.Transparent)
	goui.Box(c).Padding(6).Children(func() {
		goui.Column(c).Width(UpdateDialogWidth-12).Padding(12, 14).Gap(8).Radius(12).Background(p.Surface).Border(1, p.Border).Children(func() {
			goui.Row(c).AlignItems(goui.Center).Gap(8).Children(func() {
				goui.Box(c).Width(16).Height(16).Radius(8).Background(goui.RGB(0x3B, 0x82, 0xF6)).Center().Children(func() {
					goui.Text(c, "i").FontSize(11).Bold().TextColor(goui.RGB(0xFF, 0xFF, 0xFF))
				})
				goui.Text(c, T("Update available", "有可用更新")).FontSize(13).Bold().TextColor(p.Ink)
				if version != "" {
					goui.Text(c, "v"+version).FontSize(11.5).TextColor(p.Muted)
				}
				goui.Box(c).Grow(1)
				if goui.ButtonBase(c).Width(20).Height(20).Radius(4).Background(goui.Transparent).Center().Children(func() {
					goui.Text(c, "×").FontSize(14).TextColor(p.Muted)
				}).Clicked() && !restarting && d.OnClose != nil {
					d.OnClose()
				}
			})
			goui.Text(c, T("Restart now to get the latest features and improvements.", "立即重启以体验最新功能和改进。")).FontSize(12.5).TextColor(p.Ink)
			goui.Row(c).Children(func() {
				goui.Box(c).Grow(1)
				label := T("Restart", "重启")
				if restarting {
					label = T("Restarting…", "正在重启…")
				}
				btn := goui.ButtonBase(c).Padding(5, 16).Radius(8).Background(p.Bg).Border(1, p.Border)
				if btn.Hovered() && !restarting {
					btn.Border(1, p.SlateLight)
				}
				btn.Children(func() {
					goui.Text(c, label).FontSize(12.5).TextColor(p.Ink)
				})
				if btn.Clicked() {
					d.restart()
				}
			})
		})
	})
}

func (d *UpdateDialog) restart() {
	d.mu.Lock()
	if d.restarting || d.OnRestart == nil {
		d.mu.Unlock()
		return
	}
	d.restarting = true
	onRestart := d.OnRestart
	d.mu.Unlock()
	onRestart()
}

// RestartFailed re-enables the button after the installer could not be launched.
func (d *UpdateDialog) RestartFailed() {
	d.mu.Lock()
	d.restarting = false
	d.mu.Unlock()
}
