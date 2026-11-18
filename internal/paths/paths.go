package paths

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

func HomeDir() string {
	if h := strings.TrimSpace(os.Getenv("HOME")); h != "" {
		return h
	}
	h, err := os.UserHomeDir()
	if err == nil && h != "" {
		return h
	}
	return "."
}

func DataDir() string {
	if override := strings.TrimSpace(os.Getenv("COLAB_STUDIO_DATA_DIR")); override != "" {
		if abs, err := filepath.Abs(override); err == nil {
			return abs
		}
		return override
	}
	home := HomeDir()
	switch runtime.GOOS {
	case "darwin":
		return filepath.Join(home, "Library", "Application Support", "colab-studio")
	case "windows":
		localAppData := strings.TrimSpace(os.Getenv("LOCALAPPDATA"))
		if localAppData == "" {
			localAppData = filepath.Join(home, "AppData", "Local")
		}
		return filepath.Join(localAppData, "colab-studio")
	default:
		xdg := strings.TrimSpace(os.Getenv("XDG_DATA_HOME"))
		if xdg == "" {
			xdg = filepath.Join(home, ".local", "share")
		}
		return filepath.Join(xdg, "colab-studio")
	}
}

func AccountsConfigPath(dataDir string) string {
	if dataDir == "" {
		dataDir = DataDir()
	}
	return filepath.Join(dataDir, "accounts.json")
}

func SettingsPath(dataDir string) string {
	if dataDir == "" {
		dataDir = DataDir()
	}
	return filepath.Join(dataDir, "settings.json")
}

func UserPluginsDir(dataDir string) string {
	if dataDir == "" {
		dataDir = DataDir()
	}
	return filepath.Join(dataDir, "plugins")
}

func AccountSessionConfigPath(accountID string, dataDir string) string {
	if dataDir == "" {
		dataDir = DataDir()
	}
	return filepath.Join(dataDir, "accounts", accountID, "sessions.json")
}

func DefaultCliSessionsPath() string {
	return filepath.Join(HomeDir(), ".config", "colab-cli", "sessions.json")
}
