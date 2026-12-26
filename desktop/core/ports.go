package core

import "context"

type TranscribeRequest struct {
	SessionID     uint64
	PCM16k        []float32
	Language      string
	Hotwords      []string
	SceneHint     string // privacy-safe coarse scene: "default" | "email" | "chat" | "code"
	CursorContext string // optional zero-retention text immediately before cursor
}

type TranscribeResult struct {
	Text     string
	Language string
	AudioMs  int64
	InferMs  int64
	Meta     string // optional diagnostic summary (profile, models, phase ms, format errors)
}

type ASREngine interface {
	ID() string
	Load(ctx context.Context, spec ModelSpec, modelDir string) error
	Transcribe(ctx context.Context, req TranscribeRequest) (TranscribeResult, error)
	Unload() error
}

type AudioFrame struct {
	PCM   []float32
	Level float32
}
