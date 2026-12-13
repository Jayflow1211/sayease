//go:build windows

package applink

import (
	"os"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

var procAllowSetForegroundWindow = windows.NewLazySystemDLL("user32.dll").NewProc("AllowSetForegroundWindow")

const asfwAny = ^uintptr(0) // ASFW_ANY (0xFFFFFFFF)

func allowForeground(pid int) {
	target := asfwAny
	if pid > 0 {
		target = uintptr(pid)
	}
	_, _, _ = procAllowSetForegroundWindow.Call(target)
}

// RegisterCurrentExecutable makes sayease:// open this executable, so the
// browser can show its Open SayEase prompt after checkout.
func RegisterCurrentExecutable() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	key, _, err := registry.CreateKey(registry.CURRENT_USER, `Software\Classes\sayease`, registry.SET_VALUE|registry.CREATE_SUB_KEY)
	if err != nil {
		return err
	}
	defer key.Close()
	if err := key.SetStringValue("", "SayEase"); err != nil {
		return err
	}
	if err := key.SetStringValue("URL Protocol", ""); err != nil {
		return err
	}
	cmd, _, err := registry.CreateKey(key, `shell\open\command`, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer cmd.Close()
	return cmd.SetStringValue("", `"`+exe+`" "%1"`)
}
