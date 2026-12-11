package audio

import "math"

// RMSLevel converts a PCM slice ([-1, 1]) into a perceptually scaled [0, 1]
// loudness value using a dBFS curve tuned for laptop & headset microphones
// (including low-gain Intel Smart Sound digital mic arrays where normal speech
// RMS sits around 0.005–0.030, i.e. -46 to -30 dBFS).
// Ambient silence below -52 dBFS strictly maps to 0 so the waveform stays still.
func RMSLevel(samples []float32) float32 {
	if len(samples) == 0 {
		return 0
	}
	var sum float64
	for _, s := range samples {
		v := float64(s)
		sum += v * v
	}
	rms := math.Sqrt(sum / float64(len(samples)))
	if rms <= 1e-6 {
		return 0
	}
	db := 20 * math.Log10(rms)
	const (
		floorDB = -52.0 // strict silence gate: no sound -> zero fluctuation
		ceilDB  = -18.0 // loud speech ceiling
	)
	if db <= floorDB {
		return 0
	}
	if db >= ceilDB {
		return 1
	}
	norm := (db - floorDB) / (ceilDB - floorDB)
	return float32(math.Pow(norm, 0.85))
}

// WindowBands splits the most recent ~200ms (3200 samples @ 16kHz) of PCM into
// `bars` overlapping 40ms windows so each waveform bar responds dynamically to
// real voice loudness changes across time.
func WindowBands(pcm []float32, bars int) []float32 {
	out := make([]float32, bars)
	if bars <= 0 || len(pcm) == 0 {
		return out
	}
	const (
		spanSamples = 3200 // 200ms @ 16kHz
		winSamples  = 640  // 40ms @ 16kHz
	)
	end := len(pcm)
	start := end - spanSamples
	if start < 0 {
		start = 0
	}
	recent := pcm[start:end]
	if len(recent) <= winSamples {
		lv := RMSLevel(recent)
		for i := range out {
			out[i] = lv
		}
		return out
	}
	step := float64(len(recent)-winSamples) / float64(max(1, bars-1))
	for i := 0; i < bars; i++ {
		wStart := int(math.Round(float64(i) * step))
		wEnd := wStart + winSamples
		if wEnd > len(recent) {
			wEnd = len(recent)
			wStart = max(0, wEnd-winSamples)
		}
		out[i] = RMSLevel(recent[wStart:wEnd])
	}
	return out
}
