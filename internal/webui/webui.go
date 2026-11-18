package webui

import (
	"bytes"
	"embed"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"path/filepath"
	"strings"
	"time"
)

//go:embed dist
var DistFS embed.FS

var fallbackMime = map[string]string{
	".html":  "text/html; charset=utf-8",
	".js":    "application/javascript; charset=utf-8",
	".mjs":   "application/javascript; charset=utf-8",
	".css":   "text/css; charset=utf-8",
	".json":  "application/json; charset=utf-8",
	".svg":   "image/svg+xml",
	".png":   "image/png",
	".ico":   "image/x-icon",
	".woff2": "font/woff2",
}

// Handler serves the embedded Vite React SPA with fallback to index.html.
func Handler() http.Handler {
	sub, err := fs.Sub(DistFS, "dist")
	if err != nil {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			http.Error(w, "Colab Studio UI not built", http.StatusNotFound)
		})
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		clean := path.Clean("/" + r.URL.Path)
		rel := strings.TrimPrefix(clean, "/")
		if rel == "" {
			rel = "index.html"
		}

		data, readErr := fs.ReadFile(sub, rel)
		if readErr != nil {
			rel = "index.html"
			data, readErr = fs.ReadFile(sub, rel)
			if readErr != nil {
				http.Error(w, "Colab Studio UI not built", http.StatusNotFound)
				return
			}
		}

		ext := strings.ToLower(filepath.Ext(rel))
		ct := mime.TypeByExtension(ext)
		if ct == "" {
			ct = fallbackMime[ext]
		}
		if ct != "" {
			w.Header().Set("Content-Type", ct)
		}
		if strings.HasPrefix(rel, "assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		http.ServeContent(w, r, filepath.Base(rel), time.Time{}, bytes.NewReader(data))
	})
}
