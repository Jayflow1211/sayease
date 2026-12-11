package sherpa

import "testing"

func TestSplitAtSilenceCutsInsideQuietPause(t *testing.T) {
	pcm := make([]float32, 16000*14) // 14s
	for i := range pcm {
		pcm[i] = 0.3
	}
	// Insert a 200ms silence at 6.5s (inside the 4.8s..8s search window).
	pauseStart := int(16000 * 6.5)
	for i := pauseStart; i < pauseStart+3200; i++ {
		pcm[i] = 0
	}
	chunks := splitAtSilence(pcm, 8)
	if len(chunks) != 2 {
		t.Fatalf("expected 2 chunks, got %d", len(chunks))
	}
	if len(chunks[0]) < pauseStart || len(chunks[0]) > pauseStart+3200 {
		t.Fatalf("cut at %d, expected inside [%d, %d]", len(chunks[0]), pauseStart, pauseStart+3200)
	}
	if len(chunks[0])+len(chunks[1]) != len(pcm) {
		t.Fatalf("lost samples: %d + %d != %d", len(chunks[0]), len(chunks[1]), len(pcm))
	}
}
