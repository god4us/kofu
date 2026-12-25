package storage

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/google/uuid"
)

type LocalStorageAdapter struct {
	baseDir       string
	publicBaseURL string
}

func NewLocalStorageAdapter(baseDir, publicBaseURL string) *LocalStorageAdapter {
	return &LocalStorageAdapter{
		baseDir:       baseDir,
		publicBaseURL: strings.TrimRight(publicBaseURL, "/"),
	}
}

func (l *LocalStorageAdapter) Mode() string {
	return "local"
}

func (l *LocalStorageAdapter) BaseDir() string {
	return l.baseDir
}

func (l *LocalStorageAdapter) UploadImage(_ context.Context, _ string, _ string, data []byte) (string, error) {
	ext, _, err := ValidateImagePayload(data)
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(l.baseDir, 0o755); err != nil {
		return "", fmt.Errorf("create upload dir: %w", err)
	}
	key := uuid.NewString() + ext
	cleanBase, err := filepath.Abs(l.baseDir)
	if err != nil {
		return "", fmt.Errorf("resolve upload dir: %w", err)
	}
	target := filepath.Join(cleanBase, filepath.Base(key))
	if !strings.HasPrefix(target, cleanBase+string(filepath.Separator)) {
		return "", fmt.Errorf("invalid upload path")
	}
	if err := os.WriteFile(target, data, 0o644); err != nil {
		return "", fmt.Errorf("write upload file: %w", err)
	}
	return l.publicBaseURL + "/" + key, nil
}

func (l *LocalStorageAdapter) Delete(_ context.Context, key string) error {
	cleanBase, err := filepath.Abs(l.baseDir)
	if err != nil {
		return fmt.Errorf("resolve upload dir: %w", err)
	}
	safeName := filepath.Base(strings.TrimSpace(key))
	if safeName == "" || safeName == "." || safeName == ".." {
		return fmt.Errorf("invalid file key")
	}
	target := filepath.Join(cleanBase, safeName)
	if !strings.HasPrefix(target, cleanBase+string(filepath.Separator)) {
		return fmt.Errorf("invalid delete path")
	}
	if err := os.Remove(target); err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("remove upload file: %w", err)
	}
	return nil
}
