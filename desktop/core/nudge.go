package core

import "time"

type NudgeAction int

const (
	NudgeNone NudgeAction = iota
	NudgeShow
	NudgeDismiss
)

const (
	nudgeMinKeysWithBreak    = 18
	nudgeMinKeysAny          = 24
	nudgeBurstIdleReset      = 4 * time.Second
	nudgeTypingPauseReset    = 2500 * time.Millisecond
	nudgeDismissTypingWindow = 5 * time.Second
	nudgeAutoHideAfter       = 10 * time.Second
)

// TypingNudge tracks anonymous typing cadence (never key contents) to gently remind
// the user they can dictate with Right Alt at most twice per day: once in the morning
// (00:00-11:59) and once in the afternoon (12:00-23:59).
type TypingNudge struct {
	LastAMDate string
	LastPMDate string

	showing        bool
	shownAt        time.Time
	postTypingFrom time.Time
	postLastKeyAt  time.Time
	burstKeys      int
	burstHasBreak  bool
	lastKeyAt      time.Time
}

func NewTypingNudge(lastAMDate, lastPMDate string) *TypingNudge {
	return &TypingNudge{
		LastAMDate: lastAMDate,
		LastPMDate: lastPMDate,
	}
}

func (n *TypingNudge) Showing() bool {
	return n.showing
}

// OnTypingKey records one anonymous printable typing keystroke (no character data).
func (n *TypingNudge) OnTypingKey(now time.Time, isBreak bool) NudgeAction {
	if n.showing {
		// Track continuous typing after the nudge appears. If the user keeps typing
		// continuously for 5 seconds, they clearly prefer typing right now -> dismiss.
		if n.postTypingFrom.IsZero() || (!n.postLastKeyAt.IsZero() && now.Sub(n.postLastKeyAt) > nudgeTypingPauseReset) {
			n.postTypingFrom = now
		}
		n.postLastKeyAt = now
		if now.Sub(n.postTypingFrom) >= nudgeDismissTypingWindow {
			n.Dismiss()
			return NudgeDismiss
		}
		return NudgeNone
	}

	if n.slotUsed(now) {
		n.burstKeys = 0
		n.burstHasBreak = false
		return NudgeNone
	}

	if !n.lastKeyAt.IsZero() && now.Sub(n.lastKeyAt) > nudgeBurstIdleReset {
		n.burstKeys = 0
		n.burstHasBreak = false
	}
	n.lastKeyAt = now
	n.burstKeys++
	if isBreak {
		n.burstHasBreak = true
	}

	if (n.burstKeys >= nudgeMinKeysWithBreak && n.burstHasBreak) || n.burstKeys >= nudgeMinKeysAny {
		n.markSlotUsed(now)
		n.showing = true
		n.shownAt = now
		n.postTypingFrom = time.Time{}
		n.postLastKeyAt = time.Time{}
		n.burstKeys = 0
		n.burstHasBreak = false
		return NudgeShow
	}
	return NudgeNone
}

// OnTick auto-hides the nudge after nudgeAutoHideAfter so it never lingers indefinitely.
func (n *TypingNudge) OnTick(now time.Time) NudgeAction {
	if n.showing && now.Sub(n.shownAt) >= nudgeAutoHideAfter {
		n.Dismiss()
		return NudgeDismiss
	}
	return NudgeNone
}

// Dismiss clears any active nudge and resets the current burst.
func (n *TypingNudge) Dismiss() {
	n.showing = false
	n.shownAt = time.Time{}
	n.postTypingFrom = time.Time{}
	n.postLastKeyAt = time.Time{}
	n.burstKeys = 0
	n.burstHasBreak = false
}

func (n *TypingNudge) slotUsed(now time.Time) bool {
	today := now.Format("2006-01-02")
	if now.Hour() < 12 {
		return n.LastAMDate == today
	}
	return n.LastPMDate == today
}

func (n *TypingNudge) markSlotUsed(now time.Time) {
	today := now.Format("2006-01-02")
	if now.Hour() < 12 {
		n.LastAMDate = today
	} else {
		n.LastPMDate = today
	}
}
