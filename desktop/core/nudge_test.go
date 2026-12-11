package core

import (
	"testing"
	"time"
)

func TestTypingNudgeShowsOnceAMAndOncePMAndDismissesAfter5sContinuedTyping(t *testing.T) {
	n := NewTypingNudge("", "")
	am := time.Date(2026, 12, 10, 9, 30, 0, 0, time.Local)

	// Type a short sentence in the morning (17 letters + 1 space = 18 keys)
	var action NudgeAction
	for i := 0; i < 18; i++ {
		action = n.OnTypingKey(am.Add(time.Duration(i)*120*time.Millisecond), i == 5)
	}
	if action != NudgeShow || !n.Showing() {
		t.Fatalf("expected NudgeShow after typing a sentence in AM, got action=%v showing=%v", action, n.Showing())
	}
	if n.LastAMDate != "2026-12-10" {
		t.Fatalf("expected LastAMDate=2026-12-10, got %q", n.LastAMDate)
	}

	// Continuous typing for < 5s after nudge appears must keep it visible
	shownAt := am.Add(17 * 120 * time.Millisecond)
	firstPost := shownAt.Add(300 * time.Millisecond)
	for _, offset := range []time.Duration{0, 1 * time.Second, 2 * time.Second, 3 * time.Second, 4800 * time.Millisecond} {
		if got := n.OnTypingKey(firstPost.Add(offset), false); got != NudgeNone || !n.Showing() {
			t.Fatalf("expected NudgeNone while continued typing < 5s (offset=%v), got %v showing=%v", offset, got, n.Showing())
		}
	}

	// Reaching >= 5s of continuous typing dismisses the nudge
	if got := n.OnTypingKey(firstPost.Add(5100*time.Millisecond), false); got != NudgeDismiss || n.Showing() {
		t.Fatalf("expected NudgeDismiss after 5s continued typing, got %v showing=%v", got, n.Showing())
	}

	// Typing another full sentence later in the SAME morning must NOT show again
	amLater := time.Date(2026, 12, 10, 11, 0, 0, 0, time.Local)
	for i := 0; i < 30; i++ {
		if got := n.OnTypingKey(amLater.Add(time.Duration(i)*100*time.Millisecond), i%5 == 0); got != NudgeNone {
			t.Fatalf("expected no second AM nudge, got %v at key %d", got, i)
		}
	}

	// Typing a sentence in the afternoon (PM) SHOULD show once
	pm := time.Date(2026, 12, 10, 14, 15, 0, 0, time.Local)
	action = NudgeNone
	for i := 0; i < 18; i++ {
		action = n.OnTypingKey(pm.Add(time.Duration(i)*120*time.Millisecond), i == 6)
	}
	if action != NudgeShow || n.LastPMDate != "2026-12-10" {
		t.Fatalf("expected PM NudgeShow, got action=%v LastPMDate=%q", action, n.LastPMDate)
	}

	// Stays visible at 9s, then auto-hides on tick after 10 seconds if user stops typing
	pmShown := pm.Add(17 * 120 * time.Millisecond)
	if got := n.OnTick(pmShown.Add(9 * time.Second)); got != NudgeNone || !n.Showing() {
		t.Fatalf("expected NudgeNone at 9s, got %v showing=%v", got, n.Showing())
	}
	if got := n.OnTick(pmShown.Add(10 * time.Second)); got != NudgeDismiss || n.Showing() {
		t.Fatalf("expected NudgeDismiss after 10s timeout, got %v showing=%v", got, n.Showing())
	}

	// Second sentence in the SAME afternoon must NOT show again
	pmLater := time.Date(2026, 12, 10, 17, 0, 0, 0, time.Local)
	for i := 0; i < 30; i++ {
		if got := n.OnTypingKey(pmLater.Add(time.Duration(i)*100*time.Millisecond), i%5 == 0); got != NudgeNone {
			t.Fatalf("expected no second PM nudge, got %v at key %d", got, i)
		}
	}

	// Next morning SHOULD show again
	nextAM := time.Date(2026, 12, 11, 9, 0, 0, 0, time.Local)
	action = NudgeNone
	for i := 0; i < 18; i++ {
		action = n.OnTypingKey(nextAM.Add(time.Duration(i)*120*time.Millisecond), i == 4)
	}
	if action != NudgeShow || n.LastAMDate != "2026-12-11" {
		t.Fatalf("expected next day AM NudgeShow, got action=%v LastAMDate=%q", action, n.LastAMDate)
	}
}
