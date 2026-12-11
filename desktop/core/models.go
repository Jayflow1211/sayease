package core

import (
	"encoding/json"
	"fmt"
	"os"
)

type ModelSpec struct {
	ID        string            `json:"id"`
	Name      string            `json:"name"`
	Tier      string            `json:"tier"`
	Engine    string            `json:"engine"`
	Arch      string            `json:"arch"`
	Languages []string          `json:"languages"`
	SizeBytes int64             `json:"size_bytes"`
	SHA256    string            `json:"sha256"`
	Mirrors   []string          `json:"mirrors"`
	Files     map[string]string `json:"files"`
}

type ModelCatalog struct {
	SchemaVersion int         `json:"schema_version"`
	DefaultModel  string      `json:"default_model"`
	StarterModel  string      `json:"starter_model"`
	Models        []ModelSpec `json:"models"`
}

func LoadModels(path string) (ModelCatalog, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return ModelCatalog{}, err
	}
	return ParseModels(raw)
}

func ParseModels(raw []byte) (ModelCatalog, error) {
	var catalog ModelCatalog
	if err := json.Unmarshal(raw, &catalog); err != nil {
		return ModelCatalog{}, err
	}
	seen := map[string]struct{}{}
	for _, model := range catalog.Models {
		if model.ID == "" || model.Engine == "" || len(model.Mirrors) == 0 {
			return ModelCatalog{}, fmt.Errorf("models: id, engine, and mirrors are required")
		}
		if _, ok := seen[model.ID]; ok {
			return ModelCatalog{}, fmt.Errorf("models: duplicate id %s", model.ID)
		}
		seen[model.ID] = struct{}{}
	}
	if _, ok := seen[catalog.DefaultModel]; !ok {
		return ModelCatalog{}, fmt.Errorf("models: default %s is not listed", catalog.DefaultModel)
	}
	if _, ok := seen[catalog.StarterModel]; !ok {
		return ModelCatalog{}, fmt.Errorf("models: starter %s is not listed", catalog.StarterModel)
	}
	return catalog, nil
}

func (c ModelCatalog) Lookup(id string) (ModelSpec, bool) {
	for _, model := range c.Models {
		if model.ID == id {
			return model, true
		}
	}
	return ModelSpec{}, false
}
