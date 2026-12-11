package asr

import (
	"context"
	"fmt"

	"github.com/sayease/desktop/core"
)

type Factory func() core.ASREngine

var engines = map[string]Factory{}

func Register(id string, factory Factory) {
	engines[id] = factory
}

func New(id string) (core.ASREngine, error) {
	factory, ok := engines[id]
	if !ok {
		return nil, fmt.Errorf("asr engine %q is not registered", id)
	}
	return factory(), nil
}

type Unavailable struct {
	Name string
}

func (u Unavailable) ID() string { return u.Name }

func (u Unavailable) Load(context.Context, core.ModelSpec, string) error {
	return fmt.Errorf("%s runtime is not linked in this build", u.Name)
}

func (u Unavailable) Transcribe(context.Context, core.TranscribeRequest) (core.TranscribeResult, error) {
	return core.TranscribeResult{}, fmt.Errorf("%s runtime is not linked in this build", u.Name)
}

func (u Unavailable) Unload() error { return nil }

func init() {
	Register("sherpa-onnx", func() core.ASREngine { return Unavailable{Name: "sherpa-onnx"} })
	Register("whisper-cpp", func() core.ASREngine { return Unavailable{Name: "whisper-cpp"} })
}
