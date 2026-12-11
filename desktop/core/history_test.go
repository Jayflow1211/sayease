package core

import (
	"path/filepath"
	"testing"
	"time"
)

func TestHistoryAppendAndWordCount(t *testing.T) {
	path := filepath.Join(t.TempDir(), "history.json")
	now := time.Unix(1700000000, 0)

	store, err := AppendHistory(path, "Hello world from SayEase.", now)
	if err != nil {
		t.Fatal(err)
	}
	if len(store.Entries) != 1 || store.TotalWords != 4 {
		t.Fatalf("unexpected store: %+v", store)
	}

	store, err = AppendHistory(path, "Second note here.", now.Add(time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	if len(store.Entries) != 2 || store.Entries[0].Text != "Second note here." || store.TotalWords != 7 {
		t.Fatalf("unexpected second store: %+v", store)
	}
}
