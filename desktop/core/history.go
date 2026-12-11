package core

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const maxHistoryEntries = 50

type HistoryEntry struct {
	ID        string `json:"id"`
	Text      string `json:"text"`
	Words     int    `json:"words"`
	CreatedAt int64  `json:"created_at"`
}

type HistoryStore struct {
	Entries    []HistoryEntry `json:"entries"`
	TotalWords int            `json:"total_words"`
}

func LoadHistory(path string) (HistoryStore, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return HistoryStore{}, nil
		}
		return HistoryStore{}, err
	}
	var store HistoryStore
	if err := json.Unmarshal(raw, &store); err != nil {
		return HistoryStore{}, nil
	}
	return store, nil
}

func AppendHistory(path string, text string, now time.Time) (HistoryStore, error) {
	cleaned := strings.TrimSpace(text)
	store, err := LoadHistory(path)
	if err != nil || cleaned == "" {
		return store, err
	}
	words := len(strings.Fields(cleaned))
	entry := HistoryEntry{
		ID:        newUUID(),
		Text:      cleaned,
		Words:     words,
		CreatedAt: now.Unix(),
	}
	store.Entries = append([]HistoryEntry{entry}, store.Entries...)
	if len(store.Entries) > maxHistoryEntries {
		store.Entries = store.Entries[:maxHistoryEntries]
	}
	store.TotalWords += words
	if err := saveHistory(path, store); err != nil {
		return store, err
	}
	return store, nil
}

func ClearHistory(path string) (HistoryStore, error) {
	store, _ := LoadHistory(path)
	store.Entries = nil
	if err := saveHistory(path, store); err != nil {
		return store, err
	}
	return store, nil
}

func saveHistory(path string, store HistoryStore) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	raw, err := json.MarshalIndent(store, "", "  ")
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
