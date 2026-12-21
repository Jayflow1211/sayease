package core

import (
	"context"
	"fmt"
)

// Transcriber is the strategy interface implemented by both remote (cloud) and
// local (on-device) speech backends so callers never couple to either one.
type Transcriber interface {
	Name() string
	Transcribe(ctx context.Context, req TranscribeRequest) (TranscribeResult, error)
}

// TextFormatter formats raw ASR text into scene-aware polished output (e.g. cloud /v1/format).
type TextFormatter interface {
	FormatText(ctx context.Context, text, language, sceneHint string, hotwords []string) (string, error)
}

// HybridRouter routes speech requests according to RoutingPolicy with automatic
// resilience fallback, keeping engine selection completely invisible to the UI.
type HybridRouter struct {
	Policy    RoutingPolicy
	Remote    Transcriber
	Local     Transcriber
	Formatter TextFormatter
}

func (r HybridRouter) Name() string { return string(r.Policy) }

func (r HybridRouter) Transcribe(ctx context.Context, req TranscribeRequest) (TranscribeResult, error) {
	switch r.Policy {
	case RouteLocalOnly:
		if r.Local == nil {
			return TranscribeResult{}, fmt.Errorf("no local engine configured")
		}
		return r.Local.Transcribe(ctx, req)
	case RouteCloudOnly:
		if r.Remote == nil {
			return TranscribeResult{}, fmt.Errorf("no cloud engine configured")
		}
		return r.Remote.Transcribe(ctx, req)
	case RouteLocalASRRemoteLLM:
		if r.Local == nil {
			if r.Remote != nil {
				return r.Remote.Transcribe(ctx, req)
			}
			return TranscribeResult{}, fmt.Errorf("no local engine configured for hybrid mode")
		}
		res, err := r.Local.Transcribe(ctx, req)
		if err != nil || res.Text == "" {
			return res, err
		}
		if r.Formatter != nil {
			if formatted, ferr := r.Formatter.FormatText(ctx, res.Text, req.Language, req.SceneHint, req.Hotwords); ferr == nil && formatted != "" {
				res.Text = formatted
			}
		}
		return res, nil
	default: // RouteCloudFirst
		if r.Remote != nil {
			res, err := r.Remote.Transcribe(ctx, req)
			if err == nil && res.Text != "" {
				return res, nil
			}
			if r.Local == nil {
				return res, err
			}
		}
		if r.Local != nil {
			return r.Local.Transcribe(ctx, req)
		}
		return TranscribeResult{}, fmt.Errorf("no speech backend available")
	}
}
