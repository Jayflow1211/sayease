//go:build darwin

package injector

// CaretPos describes the typing caret. The macOS accessibility path fills this in Phase 3.
type CaretPos struct {
	X, Y     int
	W, H     int
	MonLeft  int
	MonTop   int
	HMonitor uintptr
	Source   string
	OK       bool
}

// CaretScreenPos is a compile stub.
func CaretScreenPos() CaretPos { return CaretPos{} }
