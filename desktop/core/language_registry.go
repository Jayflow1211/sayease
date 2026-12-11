package core

import (
	"encoding/json"
	"fmt"
	"os"
)

type Language struct {
	Code             string   `json:"code"`
	Name             string   `json:"name"`
	NativeName       string   `json:"native_name"`
	RecommendedModel string   `json:"recommended_model"`
	FallbackModels   []string `json:"fallback_models"`
	CleanupProfile   string   `json:"cleanup_profile"`
	Fillers          []string `json:"fillers"`
}

type LanguageCatalog struct {
	SchemaVersion   int        `json:"schema_version"`
	DefaultLanguage string     `json:"default_language"`
	Languages       []Language `json:"languages"`
}

func LoadLanguages(path string) (LanguageCatalog, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return LanguageCatalog{}, err
	}
	return ParseLanguages(raw)
}

func ParseLanguages(raw []byte) (LanguageCatalog, error) {
	var catalog LanguageCatalog
	if err := json.Unmarshal(raw, &catalog); err != nil {
		return LanguageCatalog{}, err
	}
	if catalog.DefaultLanguage == "" {
		return LanguageCatalog{}, fmt.Errorf("languages: default_language is required")
	}
	seen := map[string]struct{}{}
	for _, lang := range catalog.Languages {
		if lang.Code == "" || lang.RecommendedModel == "" {
			return LanguageCatalog{}, fmt.Errorf("languages: code and recommended_model are required")
		}
		if _, ok := seen[lang.Code]; ok {
			return LanguageCatalog{}, fmt.Errorf("languages: duplicate code %s", lang.Code)
		}
		seen[lang.Code] = struct{}{}
	}
	if _, ok := seen[catalog.DefaultLanguage]; !ok {
		return LanguageCatalog{}, fmt.Errorf("languages: default %s is not listed", catalog.DefaultLanguage)
	}
	return catalog, nil
}

func (c LanguageCatalog) Lookup(code string) (Language, bool) {
	for _, lang := range c.Languages {
		if lang.Code == code {
			return lang, true
		}
	}
	return Language{}, false
}
