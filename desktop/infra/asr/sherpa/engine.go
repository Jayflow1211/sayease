package sherpa

import (
	"context"
	"fmt"
	"path/filepath"
	"strings"
	"time"

	sherpa "github.com/k2-fsa/sherpa-onnx-go/sherpa_onnx"

	"github.com/sayease/desktop/core"
)

type Engine struct {
	recognizer  *sherpa.OfflineRecognizer
	maxChunkSec int
}

func New() *Engine { return &Engine{} }

func (e *Engine) ID() string   { return "sherpa-onnx" }
func (e *Engine) Name() string { return "local" }

func (e *Engine) Load(_ context.Context, spec core.ModelSpec, modelDir string) error {
	config := sherpa.OfflineRecognizerConfig{}
	config.ModelConfig.NumThreads = 4
	config.ModelConfig.Tokens = filepath.Join(modelDir, file(spec, "tokens", "tokens.txt"))
	switch spec.Arch {
	case "moonshine":
		e.maxChunkSec = 8
		config.ModelConfig.Moonshine.Encoder = filepath.Join(modelDir, file(spec, "encoder", "encoder_model.ort"))
		config.ModelConfig.Moonshine.MergedDecoder = filepath.Join(modelDir, file(spec, "merged_decoder", "decoder_model_merged.ort"))
	case "nemo_transducer":
		e.maxChunkSec = 16
		config.ModelConfig.ModelType = "nemo_transducer"
		config.ModelConfig.Transducer.Encoder = filepath.Join(modelDir, file(spec, "encoder", "encoder.int8.onnx"))
		config.ModelConfig.Transducer.Decoder = filepath.Join(modelDir, file(spec, "decoder", "decoder.int8.onnx"))
		config.ModelConfig.Transducer.Joiner = filepath.Join(modelDir, file(spec, "joiner", "joiner.int8.onnx"))
	default:
		return fmt.Errorf("sherpa engine does not load %s models yet", spec.Arch)
	}
	recognizer := sherpa.NewOfflineRecognizer(&config)
	if recognizer == nil {
		return fmt.Errorf("failed to load %s model from %s", spec.Arch, modelDir)
	}
	e.recognizer = recognizer
	return nil
}

func (e *Engine) Transcribe(_ context.Context, req core.TranscribeRequest) (core.TranscribeResult, error) {
	if e.recognizer == nil {
		return core.TranscribeResult{}, fmt.Errorf("sherpa engine is not loaded")
	}
	if len(req.PCM16k) == 0 {
		return core.TranscribeResult{}, fmt.Errorf("no audio captured")
	}
	started := time.Now()
	pcm := normalizeGain(req.PCM16k)
	maxSec := e.maxChunkSec
	if maxSec <= 0 {
		maxSec = 16
	}
	chunks := splitAtSilence(pcm, maxSec)
	parts := make([]string, 0, len(chunks))
	for _, chunk := range chunks {
		if len(chunk) < sampleRate/10 {
			continue
		}
		stream := sherpa.NewOfflineStream(e.recognizer)
		stream.AcceptWaveform(sampleRate, chunk)
		e.recognizer.Decode(stream)
		part := strings.TrimSpace(stream.GetResult().Text)
		sherpa.DeleteOfflineStream(stream)
		if part != "" {
			parts = append(parts, part)
		}
	}
	text := strings.Join(parts, " ")
	return core.TranscribeResult{
		Text:     text,
		Language: req.Language,
		AudioMs:  int64(len(req.PCM16k)) * 1000 / sampleRate,
		InferMs:  time.Since(started).Milliseconds(),
	}, nil
}

func (e *Engine) TranscribeFile(path string) (core.TranscribeResult, error) {
	if e.recognizer == nil {
		return core.TranscribeResult{}, fmt.Errorf("sherpa engine is not loaded")
	}
	wave := sherpa.ReadWave(path)
	if wave == nil {
		return core.TranscribeResult{}, fmt.Errorf("failed to read %s", path)
	}
	started := time.Now()
	stream := sherpa.NewOfflineStream(e.recognizer)
	defer sherpa.DeleteOfflineStream(stream)
	stream.AcceptWaveform(wave.SampleRate, wave.Samples)
	e.recognizer.Decode(stream)
	result := stream.GetResult()
	return core.TranscribeResult{
		Text:     strings.TrimSpace(result.Text),
		Language: "en",
		AudioMs:  int64(len(wave.Samples)) * 1000 / int64(wave.SampleRate),
		InferMs:  time.Since(started).Milliseconds(),
	}, nil
}

func (e *Engine) Unload() error {
	if e.recognizer != nil {
		sherpa.DeleteOfflineRecognizer(e.recognizer)
		e.recognizer = nil
	}
	return nil
}

func file(spec core.ModelSpec, key, fallback string) string {
	if spec.Files != nil && spec.Files[key] != "" {
		return spec.Files[key]
	}
	return fallback
}

func normalizeGain(samples []float32) []float32 {
	var peak float32
	for _, s := range samples {
		if s < 0 {
			s = -s
		}
		if s > peak {
			peak = s
		}
	}
	if peak < 0.002 || peak >= 0.5 {
		return samples
	}
	gain := float32(0.7) / peak
	if gain > 12 {
		gain = 12
	}
	out := make([]float32, len(samples))
	for i, s := range samples {
		v := s * gain
		if v > 1 {
			v = 1
		} else if v < -1 {
			v = -1
		}
		out[i] = v
	}
	return out
}
