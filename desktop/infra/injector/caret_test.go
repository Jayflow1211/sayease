//go:build windows

package injector

import "testing"

func TestIsValidCaretSize(t *testing.T) {
	valid := [][2]int{
		{0, 24},
		{1, 37},
		{2, 28},
		{18, 42},
		{64, 80},
	}
	for _, tc := range valid {
		if !isValidCaretSize(tc[0], tc[1]) {
			t.Errorf("expected %dx%d to be valid caret size", tc[0], tc[1])
		}
	}

	invalid := [][2]int{
		{800, 216}, // xterm.js / Electron hidden textarea container box
		{400, 32},  // full-line input box
		{1, 200},   // tall container
		{0, 0},     // empty rect
		{-1, 20},
	}
	for _, tc := range invalid {
		if isValidCaretSize(tc[0], tc[1]) {
			t.Errorf("expected %dx%d to be rejected as container box, not caret", tc[0], tc[1])
		}
	}
}
