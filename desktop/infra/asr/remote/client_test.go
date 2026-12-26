package remote

import (
	"encoding/binary"
	"math"
	"testing"
)

func TestEncodeUploadAudioUsesLosslessPCMForNormalClips(t *testing.T) {
	// 5 seconds of 16kHz mono speech-like sine tone -> 16-bit PCM WAV (~160 KB).
	pcm := make([]float32, 16000*5)
	for i := range pcm {
		pcm[i] = float32(0.25 * math.Sin(2*math.Pi*440*float64(i)/16000.0))
	}
	wav := encodeWAV16k(pcm)
	data, contentType := encodeUploadAudio(pcm)
	if contentType != "audio/wav" {
		t.Fatalf("expected audio/wav, got %q", contentType)
	}
	if len(data) < 44 || string(data[0:4]) != "RIFF" || string(data[8:12]) != "WAVE" {
		t.Fatalf("expected valid RIFF WAVE header")
	}
	formatTag := binary.LittleEndian.Uint16(data[20:22])
	if formatTag != 1 {
		t.Fatalf("expected WAVE_FORMAT_PCM (1), got %d", formatTag)
	}
	bitsPerSample := binary.LittleEndian.Uint16(data[34:36])
	if bitsPerSample != 16 {
		t.Fatalf("expected 16-bit PCM, got %d", bitsPerSample)
	}
	if len(data) != len(wav) {
		t.Fatalf("expected exact 16-bit PCM WAV length %d, got %d", len(wav), len(data))
	}
}

func TestEncodeUploadAudioFallsBackToMuLawForVeryLongClips(t *testing.T) {
	// 140 seconds exceeds maxPCMWAVBytes (4.3 MB) as 16-bit PCM, so it falls back to 8-bit u-law (~2.24 MB).
	pcm := make([]float32, 16000*140)
	data, contentType := encodeUploadAudio(pcm)
	if contentType != "audio/wav" {
		t.Fatalf("expected audio/wav, got %q", contentType)
	}
	formatTag := binary.LittleEndian.Uint16(data[20:22])
	if formatTag != 7 {
		t.Fatalf("expected WAVE_FORMAT_MULAW (7) fallback for oversized clip, got %d", formatTag)
	}
	if len(data) >= 4_500_000 {
		t.Fatalf("expected fallback payload under server 4.5 MB cap, got %d bytes", len(data))
	}
}
