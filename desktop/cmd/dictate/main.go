package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"time"

	"github.com/sayease/desktop/core"
	"github.com/sayease/desktop/infra/asr/sherpa"
	"github.com/sayease/desktop/infra/audio"
	"github.com/sayease/desktop/infra/holdkey"
	"github.com/sayease/desktop/infra/injector"
)

func main() {
	modelDir := filepath.Join("models", "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8")
	if len(os.Args) > 1 {
		modelDir = os.Args[1]
	}
	models, err := core.LoadModels(filepath.Join("configs", "models.json"))
	if err != nil {
		exit(err)
	}
	spec, ok := models.Lookup(models.DefaultModel)
	if !ok {
		exit(fmt.Errorf("starter model %s is missing", models.StarterModel))
	}
	engine := sherpa.New()
	if err := engine.Load(context.Background(), spec, modelDir); err != nil {
		exit(err)
	}
	defer engine.Unload()

	hook, err := holdkey.Start()
	if err != nil {
		exit(err)
	}
	defer hook.Stop()
	microphone, err := audio.Start()
	if err != nil {
		exit(err)
	}
	defer microphone.Close()

	fmt.Println("SayEase is listening. Press Right Alt to start, and press it again to stop. Press Ctrl+C to quit.")
	var listening bool
	var held bool
	var pressedAt time.Time
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	for {
		select {
		case <-ctx.Done():
			return
		case event := <-hook.Events():
			if event.Escape {
				if listening {
					_ = microphone.End()
					listening = false
					fmt.Println("cancelled")
				}
				continue
			}
			if event.Down {
				if !held {
					held = true
					pressedAt = time.Now()
				}
				continue
			}
			held = false
			if pressedAt.IsZero() || time.Since(pressedAt) > 1200*time.Millisecond {
				continue
			}
			if !listening {
				microphone.Begin()
				listening = true
				fmt.Println("listening")
				continue
			}
			time.Sleep(150 * time.Millisecond)
			samples := microphone.End()
			listening = false
			result, err := engine.Transcribe(context.Background(), core.TranscribeRequest{PCM16k: samples, Language: "en"})
			if err != nil {
				fmt.Println("transcribe:", err)
				continue
			}
			text := core.CleanTranscript(result.Text, []string{"um", "uh"}, []string{"SayEase"})
			fmt.Printf("text: %s (%dms, %d samples)\n", text, result.InferMs, len(samples))
			if text != "" {
				if err := injector.Paste(text); err != nil {
					fmt.Println("paste:", err)
				}
			}
		}
	}
}

func exit(err error) {
	fmt.Fprintln(os.Stderr, err)
	os.Exit(1)
}
