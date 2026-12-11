package main

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"

	"github.com/sayease/desktop/core"
	"github.com/sayease/desktop/infra/asr/sherpa"
)

func main() {
	modelsPath := flag.String("models", filepath.Join("configs", "models.json"), "model catalog")
	languagesPath := flag.String("languages", filepath.Join("configs", "languages.json"), "language catalog")
	modelID := flag.String("model", "", "model id to run")
	modelDir := flag.String("model-dir", "", "extracted model directory")
	wav := flag.String("wav", "", "16 kHz wav file to transcribe")
	flag.Parse()

	models, err := core.LoadModels(*modelsPath)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	languages, err := core.LoadLanguages(*languagesPath)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if *wav != "" {
		if *modelID == "" || *modelDir == "" {
			fmt.Fprintln(os.Stderr, "--wav requires --model and --model-dir")
			os.Exit(1)
		}
		spec, ok := models.Lookup(*modelID)
		if !ok {
			fmt.Fprintf(os.Stderr, "unknown model %s\n", *modelID)
			os.Exit(1)
		}
		engine := sherpa.New()
		if err := engine.Load(nil, spec, *modelDir); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		defer engine.Unload()
		result, err := engine.TranscribeFile(*wav)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		fmt.Printf("text: %s\naudio_ms: %d\ninfer_ms: %d\n", result.Text, result.AudioMs, result.InferMs)
		return
	}

	fmt.Printf("Default model: %s\nStarter model: %s\nDefault language: %s\n\n", models.DefaultModel, models.StarterModel, languages.DefaultLanguage)
	fmt.Println("Models")
	for _, model := range models.Models {
		fmt.Printf("- %s  engine=%s  languages=%v  bytes=%d\n", model.ID, model.Engine, model.Languages, model.SizeBytes)
	}
	fmt.Println("\nLanguages")
	for _, language := range languages.Languages {
		fmt.Printf("- %s (%s) -> %s\n", language.Code, language.Name, language.RecommendedModel)
	}
}
