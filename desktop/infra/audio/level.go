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

// HasSpeech returns true only when the captured 16kHz PCM contains sustained
// voice energy rather than silence, ambient room hum, or a brief hotkey click.
// This prevents sending silent clips to Whisper (which otherwise hallucinates
// phrases like "Thank you.", "you.", or echoes the prompt vocabulary).
func HasSpeech(pcm []float32) bool {
	const (
		frameSize        = 320  // 20ms @ 16kHz
		minTotalSamples  = 1600 // 100ms minimum
		trailingTrim     = 1600 // ignore final 100ms where the stop-hotkey click happens
		minVoicedFrames  = 6    // >= 120ms total voiced energy
		minConsecFrames  = 4    // >= 80ms continuous voice (filters key clicks & desk bumps)
		frameLevelThresh = 0.08 // ~ -48 dBFS
	)
	if len(pcm) < minTotalSamples {
		return false
	}
	end := len(pcm)
	if end > trailingTrim+minTotalSamples {
		end -= trailingTrim
	}
	voiced := 0
	run := 0
	maxRun := 0
	for off := 0; off+frameSize <= end; off += frameSize {
		if RMSLevel(pcm[off:off+frameSize]) >= frameLevelThresh {
			voiced++
			run++
			if run > maxRun {
				maxRun = run
			}
		} else {
			run = 0
		}
	}
	return voiced >= minVoicedFrames && maxRun >= minConsecFrames
}

// TrimSilence removes dead leading and trailing silence from 16kHz PCM while
// keeping 160ms of natural padding around speech so ASR never clips word edges.
func TrimSilence(pcm []float32) []float32 {
	const (
		frameSize        = 320  // 20ms @ 16kHz
		padSamples       = 2560 // 160ms padding on each side
		frameLevelThresh = 0.06 // ~ -50 dBFS
	)
	if len(pcm) <= padSamples*2 {
		return pcm
	}
	firstVoiced := -1
	lastVoiced := -1
	for off := 0; off+frameSize <= len(pcm); off += frameSize {
		if RMSLevel(pcm[off:off+frameSize]) >= frameLevelThresh {
			if firstVoiced < 0 {
				firstVoiced = off
			}
			lastVoiced = off + frameSize
		}
	}
	if firstVoiced < 0 || lastVoiced <= firstVoiced {
		return pcm
	}
	start := firstVoiced - padSamples
	if start < 0 {
		start = 0
	}
	end := lastVoiced + padSamples
	if end > len(pcm) {
		end = len(pcm)
	}
	return pcm[start:end]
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
