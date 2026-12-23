//go:build darwin

package injector

import "errors"

// Foreground is a compile stub until the macOS paste path is implemented.
func Foreground() uintptr { return 0 }

// Focus is a compile stub.
func Focus(uintptr) bool { return false }

// Copy is a compile stub.
func Copy(string) error {
	return errors.New("clipboard copy is not implemented on macOS yet")
}

// Paste is a compile stub.
func Paste(string) error {
	return errors.New("paste is not implemented on macOS yet")
}
