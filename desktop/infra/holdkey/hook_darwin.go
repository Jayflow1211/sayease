//go:build darwin

package holdkey

import "errors"

// Event is one hotkey transition. The macOS event tap fills this in Phase 3.
type Event struct {
	Down      bool
	Escape    bool
	Typing    bool
	WordBreak bool
}

// Hook is a compile stub until the macOS event tap exists.
type Hook struct {
	events chan Event
}

// Start is a compile stub. Phase 3 replaces it with a Right Option event tap.
func Start() (*Hook, error) {
	return nil, errors.New("global hotkey is not implemented on macOS yet")
}

// Events returns the hotkey event stream.
func (h *Hook) Events() <-chan Event {
	if h == nil {
		return nil
	}
	return h.events
}

// Stop is a compile stub.
func (h *Hook) Stop() {}
