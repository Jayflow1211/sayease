//go:build darwin

package injector

// DetectWindowScene is a compile stub until the macOS accessibility scene lookup exists.
func DetectWindowScene(uintptr) string { return "default" }
