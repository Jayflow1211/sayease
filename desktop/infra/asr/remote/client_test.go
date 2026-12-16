package remote

import (
	"encoding/binary"
	"math"
	"testing"
)

func TestEncodeUploadAudioUsesHalfSizeMuLawWAV(t *testing.T) {
	// 5 seconds of 16kHz mono speech-like sine tone -> raw PCM WAV is ~160 KB.
	pcm := make([]float32, 16000*5)
	for i := range pcm {
		pcm[i] = float32(0.25 * math.Sin(2*math.Pi*440*float64(i)/16000.0))
	}
	wav := encodeWAV16k(pcm)
	data, contentType := encodeUploadAudio(pcm)
	if contentType != "audio/wav" {
		t.Fatalf("expected audio/wav, got %q", contentType)
	}
	if len(data) < 58 || string(data[0:4]) != "RIFF" || string(data[8:12]) != "WAVE" {
		t.Fatalf("expected valid RIFF WAVE header")
	}
	formatTag := binary.LittleEndian.Uint16(data[20:22])
	if formatTag != 7 {
		t.Fatalf("expected WAVE_FORMAT_MULAW (7), got %d", formatTag)
	}
	if len(data)*2 > len(wav)+128 {
		t.Fatalf("expected ~2x compression: mulaw=%d bytes, pcm_wav=%d bytes", len(data), len(wav))
	}
	t.Logf("5s audio: pcm_wav=%d bytes -> mulaw_wav=%d bytes (%.2fx smaller)", len(wav), len(data), float64(len(wav))/float64(len(data)))
}
