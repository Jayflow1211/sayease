//go:build darwin

package autostart

import "errors"

// IsEnabled is a compile stub until the macOS login item is implemented.
func IsEnabled() bool { return false }

// SetEnabled is a compile stub until the macOS login item is implemented.
func SetEnabled(bool) error {
	return errors.New("launch at login is not implemented on macOS yet")
}
