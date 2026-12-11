//go:build windows

package injector

import "testing"

func TestCaretScreenPosDoesNotPanic(t *testing.T) {
	pos := CaretScreenPos()
	t.Logf("CaretScreenPos: %+v", pos)
}
