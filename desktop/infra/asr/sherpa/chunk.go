package sherpa

import "math"

const sampleRate = 16000

// splitAtSilence splits 16kHz PCM audio into chunks of at most maxSec seconds,
// cutting at the quietest 20ms frame inside the trailing 40% of each window so
// words are not sliced in half and models with sequence-length limits never
// receive oversized buffers.
func splitAtSilence(pcm []float32, maxSec int) [][]float32 {
	maxSamples := maxSec * sampleRate
	if maxSamples <= 0 || len(pcm) <= maxSamples {
		return [][]float32{pcm}
	}
	frameLen := sampleRate / 50 // 20ms = 320 samples
	minSamples := (maxSamples * 6) / 10
	var chunks [][]float32
	start := 0
	for start < len(pcm) {
		remain := len(pcm) - start
		if remain <= maxSamples {
			chunks = append(chunks, pcm[start:])
			break
		}
		bestCut := start + maxSamples
		bestEnergy := math.MaxFloat64
		for pos := start + minSamples; pos+frameLen <= start+maxSamples; pos += frameLen {
			var sum float64
			for _, s := range pcm[pos : pos+frameLen] {
				sum += float64(s * s)
			}
			if sum < bestEnergy {
				bestEnergy = sum
				bestCut = pos + frameLen/2
			}
		}
		chunks = append(chunks, pcm[start:bestCut])
		start = bestCut
	}
	return chunks
}
