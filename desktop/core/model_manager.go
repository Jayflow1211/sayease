package core

import (
	"archive/tar"
	"compress/bzip2"
	"compress/gzip"
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

type ModelStatus struct {
	Installed bool
	Dir       string
	SizeBytes int64
}

type ModelManager struct {
	RootDir     string
	FallbackDir string
	Client      *http.Client
}

func NewModelManager(rootDir, fallbackDir string) *ModelManager {
	return &ModelManager{
		RootDir:     rootDir,
		FallbackDir: fallbackDir,
	}
}

func (m *ModelManager) Status(spec ModelSpec) ModelStatus {
	for _, dir := range m.candidateDirs(spec) {
		if hasModelFiles(dir, spec) {
			return ModelStatus{
				Installed: true,
				Dir:       dir,
				SizeBytes: dirSize(dir),
			}
		}
	}
	return ModelStatus{
		Installed: false,
		Dir:       filepath.Join(m.RootDir, spec.ID),
		SizeBytes: spec.SizeBytes,
	}
}

func (m *ModelManager) Install(ctx context.Context, spec ModelSpec, onProgress func(DownloadProgress)) (string, error) {
	if status := m.Status(spec); status.Installed {
		return status.Dir, nil
	}
	if err := os.MkdirAll(m.RootDir, 0o755); err != nil {
		return "", err
	}
	archivePath := filepath.Join(m.RootDir, spec.ID+".archive")
	if err := DownloadFile(ctx, m.Client, spec.Mirrors, archivePath, spec.SHA256, onProgress); err != nil {
		return "", err
	}
	defer os.Remove(archivePath)

	stagingDir := filepath.Join(m.RootDir, spec.ID+".staging")
	_ = os.RemoveAll(stagingDir)
	if err := os.MkdirAll(stagingDir, 0o755); err != nil {
		return "", err
	}
	if err := extractArchive(archivePath, stagingDir); err != nil {
		_ = os.RemoveAll(stagingDir)
		return "", err
	}

	sourceDir := locateExtractedRoot(stagingDir, spec)
	if !hasModelFiles(sourceDir, spec) {
		_ = os.RemoveAll(stagingDir)
		return "", fmt.Errorf("extracted archive for %s is missing required model files", spec.ID)
	}

	finalDir := filepath.Join(m.RootDir, spec.ID)
	_ = os.RemoveAll(finalDir)
	if sourceDir == stagingDir {
		if err := os.Rename(stagingDir, finalDir); err != nil {
			_ = os.RemoveAll(stagingDir)
			return "", err
		}
	} else {
		if err := os.Rename(sourceDir, finalDir); err != nil {
			_ = os.RemoveAll(stagingDir)
			return "", err
		}
		_ = os.RemoveAll(stagingDir)
	}
	return finalDir, nil
}

func (m *ModelManager) Delete(spec ModelSpec) error {
	target := filepath.Join(m.RootDir, spec.ID)
	return os.RemoveAll(target)
}

func (m *ModelManager) candidateDirs(spec ModelSpec) []string {
	dirs := []string{filepath.Join(m.RootDir, spec.ID)}
	if m.FallbackDir != "" {
		dirs = append(dirs, filepath.Join(m.FallbackDir, spec.ID))
		if entries, err := os.ReadDir(m.FallbackDir); err == nil {
			for _, entry := range entries {
				if entry.IsDir() {
					dirs = append(dirs, filepath.Join(m.FallbackDir, entry.Name()))
				}
			}
		}
	}
	return dirs
}

func hasModelFiles(dir string, spec ModelSpec) bool {
	if len(spec.Files) == 0 {
		return false
	}
	for _, rel := range spec.Files {
		if rel == "" {
			continue
		}
		info, err := os.Stat(filepath.Join(dir, rel))
		if err != nil || info.IsDir() || info.Size() == 0 {
			return false
		}
	}
	return true
}

func locateExtractedRoot(stagingDir string, spec ModelSpec) string {
	if hasModelFiles(stagingDir, spec) {
		return stagingDir
	}
	entries, err := os.ReadDir(stagingDir)
	if err != nil {
		return stagingDir
	}
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		candidate := filepath.Join(stagingDir, entry.Name())
		if hasModelFiles(candidate, spec) {
			return candidate
		}
	}
	return stagingDir
}

func extractArchive(archivePath, destDir string) error {
	file, err := os.Open(archivePath)
	if err != nil {
		return err
	}
	defer file.Close()

	magic := make([]byte, 3)
	n, err := io.ReadFull(file, magic)
	if err != nil && err != io.ErrUnexpectedEOF {
		return err
	}
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return err
	}

	var reader io.Reader = file
	switch {
	case n >= 3 && magic[0] == 'B' && magic[1] == 'Z' && magic[2] == 'h':
		reader = bzip2.NewReader(file)
	case n >= 2 && magic[0] == 0x1f && magic[1] == 0x8b:
		gz, err := gzip.NewReader(file)
		if err != nil {
			return err
		}
		defer gz.Close()
		reader = gz
	}

	tr := tar.NewReader(reader)
	cleanDest := filepath.Clean(destDir) + string(os.PathSeparator)
	for {
		header, err := tr.Next()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		target := filepath.Join(destDir, filepath.Clean(header.Name))
		if !strings.HasPrefix(filepath.Clean(target)+string(os.PathSeparator), cleanDest) && filepath.Clean(target) != filepath.Clean(destDir) {
			return fmt.Errorf("archive path escapes destination: %s", header.Name)
		}
		switch header.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(target, 0o755); err != nil {
				return err
			}
		case tar.TypeReg:
			if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
				return err
			}
			out, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
			if err != nil {
				return err
			}
			if _, err := io.Copy(out, tr); err != nil {
				out.Close()
				return err
			}
			if err := out.Close(); err != nil {
				return err
			}
		}
	}
}

func dirSize(dir string) int64 {
	var total int64
	_ = filepath.Walk(dir, func(_ string, info os.FileInfo, err error) error {
		if err == nil && !info.IsDir() {
			total += info.Size()
		}
		return nil
	})
	return total
}
