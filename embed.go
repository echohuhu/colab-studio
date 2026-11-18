package colabstudio

import "embed"

// EmbeddedFS bundles runtime Python helpers and built-in deployment plugins
// into the single Colab Studio binary.
//
//go:embed plugins assets
var EmbeddedFS embed.FS
