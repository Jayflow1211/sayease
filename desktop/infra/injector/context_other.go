//go:build !windows

package injector

import "strings"

// ReadCursorContext is a no-op stub on non-Windows platforms until AX support is wired.
func ReadCursorContext() string { return "" }

// SanitizeCursorContext normalizes whitespace and caps context to 240 runes.
func SanitizeCursorContext(raw string) string {
	cleaned := strings.Join(strings.Fields(raw), " ")
	if cleaned == "" {
		return ""
	}
	runes := []rune(cleaned)
	if len(runes) > 240 {
		runes = runes[len(runes)-240:]
	}
	return string(runes)
}
