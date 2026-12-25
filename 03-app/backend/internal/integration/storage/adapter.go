package storage

import (
	"context"
	"errors"
	"net/http"
	"strings"
)

const MaxImageBytes = 5 << 20 // 5 MB

var (
	ErrUnsupportedImageType = errors.New("hanya format gambar JPG, PNG, atau WebP yang diizinkan")
	ErrImageTooLarge        = errors.New("ukuran gambar maksimal 5 MB")
)

type StorageAdapter interface {
	Mode() string
	UploadImage(ctx context.Context, filename, contentType string, data []byte) (publicURL string, err error)
	Delete(ctx context.Context, key string) error
}

// ValidateImagePayload checks size and magic bytes (ignoring spoofed filename/headers).
func ValidateImagePayload(data []byte) (ext string, mime string, err error) {
	if len(data) == 0 {
		return "", "", ErrUnsupportedImageType
	}
	if len(data) > MaxImageBytes {
		return "", "", ErrImageTooLarge
	}

	detected := http.DetectContentType(data)
	switch {
	case strings.HasPrefix(detected, "image/jpeg"):
		return ".jpg", "image/jpeg", nil
	case strings.HasPrefix(detected, "image/png"):
		return ".png", "image/png", nil
	case strings.HasPrefix(detected, "image/webp"):
		return ".webp", "image/webp", nil
	// Go's DetectContentType sometimes reports RIFF WEBP properly; double check bytes just in case
	case len(data) >= 12 && string(data[0:4]) == "RIFF" && string(data[8:12]) == "WEBP":
		return ".webp", "image/webp", nil
	default:
		return "", "", ErrUnsupportedImageType
	}
}
