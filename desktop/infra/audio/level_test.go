package audio

import (
	"math"
	"testing"
)

func sinePCM(n int, amp float32) []float32 {
	out := make([]float32, n)
	for i := range out {
		out[i] = amp * float32(math.Sin(2*math.Pi*440*float64(i)/16000))
	}
	return out
}

func TestRMSLevelPerceptualRange(t *testing.T) {
	silent := RMSLevel(sinePCM(1600, 0.002))  // RMS ~0.0014 (-57 dBFS) -> strict 0
	soft := RMSLevel(sinePCM(1600, 0.009))    // RMS ~0.0064 (-44 dBFS)
	normal := RMSLevel(sinePCM(1600, 0.025))  // RMS ~0.0177 (-35 dBFS)
	loud := RMSLevel(sinePCM(1600, 0.12))     // RMS ~0.085  (-21 dBFS)

	if silent != 0 {
		t.Fatalf("expected ambient noise to map strictly to 0, got %f", silent)
	}
	if soft < 0.20 || soft > 0.50 {
		t.Fatalf("expected soft speech in [0.20, 0.50], got %f", soft)
	}
	if normal <= soft || normal < 0.50 {
		t.Fatalf("expected normal speech > soft and >= 0.50, got soft=%f normal=%f", soft, normal)
	}
	if loud <= normal || loud < 0.85 {
		t.Fatalf("expected loud speech > normal and >= 0.85, got normal=%f loud=%f", normal, loud)
	}
}

func TestWindowBandsTracksLoudnessOverTime(t *testing.T) {
	pcm := append(sinePCM(1600, 0.0005), sinePCM(1600, 0.05)...)
	bands := WindowBands(pcm, 9)
	if len(bands) != 9 {
		t.Fatalf("expected 9 bands, got %d", len(bands))
	}
	if bands[0] != 0 {
		t.Fatalf("expected early silent band strictly 0, got %f", bands[0])
	}
	if bands[8] < 0.65 {
		t.Fatalf("expected recent loud band >= 0.65, got %f", bands[8])
	}
}

func TestHasSpeechRejectsSilenceAndKeyClickAcceptsVoice(t *testing.T) {
	// 1. Pure silence / ambient hum -> false
	silence := sinePCM(32000, 0.001)
	if HasSpeech(silence) {
		t.Fatalf("expected silence to have HasSpeech=false")
	}

	// 2. Silence + single 30ms mechanical keystroke click -> false
	click := sinePCM(32000, 0.0005)
	for i := 8000; i < 8480; i++ {
		click[i] = 0.08 * float32(math.Sin(float64(i)))
	}
	if HasSpeech(click) {
		t.Fatalf("expected single key click to have HasSpeech=false")
	}

	// 3. Silence + stop-hotkey click in final 80ms -> false
	endClick := sinePCM(32000, 0.0005)
	for i := 30800; i < 31800; i++ {
		endClick[i] = 0.09
	}
	if HasSpeech(endClick) {
		t.Fatalf("expected trailing stop-hotkey click to have HasSpeech=false")
	}

	// 4. Short 200ms spoken word (soft laptop mic amp=0.015) -> true
	speech := append(sinePCM(4000, 0.0005), sinePCM(3200, 0.015)...)
	speech = append(speech, sinePCM(4000, 0.0005)...)
	if !HasSpeech(speech) {
		t.Fatalf("expected 200ms soft speech to have HasSpeech=true")
	}
}

func TestTrimSilenceKeepsPaddingAndDropsDeadAir(t *testing.T) {
	// 2s silence + 1s voice + 2s silence = 5s (80,000 samples)
	pcm := append(sinePCM(32000, 0.0005), sinePCM(16000, 0.04)...)
	pcm = append(pcm, sinePCM(32000, 0.0005)...)
	trimmed := TrimSilence(pcm)
	// Should keep 1s voice + ~0.32s padding = ~21,120 samples (< 26,000)
	if len(trimmed) < 16000 || len(trimmed) > 26000 {
		t.Fatalf("expected trimmed length in [16000, 26000], got %d", len(trimmed))
	}
	if !HasSpeech(trimmed) {
		t.Fatalf("trimmed audio must still preserve speech")
	}
}
