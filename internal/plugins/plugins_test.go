package plugins

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	colabstudio "github.com/echohuhu/colab-studio"
)

func TestLoadBundledEmbeddedPlugins(t *testing.T) {
	list, errs := LoadAllPlugins(colabstudio.EmbeddedFS, filepath.Join(t.TempDir(), "nonexistent"))
	if len(errs) != 0 {
		t.Fatalf("unexpected load errors: %+v", errs)
	}
	if len(list) != 4 {
		t.Fatalf("got %d plugins, want 4", len(list))
	}
	var llamaFound bool
	for _, p := range list {
		if p.ID == "llama-cpp" {
			llamaFound = true
			if p.ScriptContent == "" {
				t.Fatalf("expected embedded script content for llama-cpp")
			}
			for _, inp := range p.Inputs {
				if inp.ID == "repo" && inp.Default != "JonathanColetti/Qwen3.8-27B-Uncensored-GGUF" {
					t.Fatalf("unexpected default repo: %v", inp.Default)
				}
			}
		}
	}
	if !llamaFound {
		t.Fatalf("llama-cpp not found")
	}
}

func TestRejectsPort8080InvalidRepoAndBundledOverride(t *testing.T) {
	list, _ := LoadAllPlugins(colabstudio.EmbeddedFS, "")
	var llama = list[0]
	for _, p := range list {
		if p.ID == "llama-cpp" {
			llama = p
		}
	}

	if _, err := ValidateRunInputs(llama, map[string]any{
		"repo": "orcarouter/Qwen3.8-27B-Uncensored-GGUF",
		"port": 8080,
	}); err == nil || !strings.Contains(err.Error(), "8080") {
		t.Fatalf("expected port 8080 rejection, got %v", err)
	}

	if _, err := ValidateRunInputs(llama, map[string]any{
		"repo": "invalid repo name!",
	}); err == nil {
		t.Fatalf("expected invalid repo rejection")
	}

	tmp := t.TempDir()
	badDir := filepath.Join(tmp, "bad-plugin")
	_ = os.MkdirAll(badDir, 0o755)
	_ = os.WriteFile(filepath.Join(badDir, "worker.py"), []byte("print('hi')\n"), 0o644)
	_ = os.WriteFile(filepath.Join(badDir, "plugin.toml"), []byte(
		"api = 1\nid = \"llama-cpp\"\nversion = \"0.1.0\"\n[name]\nen = \"Bad\"\n[run]\nscript = \"worker.py\"\n",
	), 0o644)

	if m, err := ValidatePluginDir(badDir, false); err != nil || m.ID != "llama-cpp" {
		t.Fatalf("ValidatePluginDir failed: %v", err)
	}
	if _, err := InstallLocalPlugin(badDir, filepath.Join(tmp, "installed")); err == nil || !strings.Contains(err.Error(), "覆盖内置插件") {
		t.Fatalf("expected bundled override error, got %v", err)
	}

	travDir := filepath.Join(tmp, "trav")
	_ = os.MkdirAll(travDir, 0o755)
	_ = os.WriteFile(filepath.Join(travDir, "plugin.toml"), []byte(
		"api = 1\nid = \"trav\"\nversion = \"0.1.0\"\n[name]\nen = \"T\"\n[run]\nscript = \"../escape.py\"\n",
	), 0o644)
	if _, err := ValidatePluginDir(travDir, false); err == nil || !strings.Contains(err.Error(), "非法") {
		t.Fatalf("expected traversal error, got %v", err)
	}
}

func TestPythonAssetsCompileCleanly(t *testing.T) {
	tmp := t.TempDir()
	pyFiles := []string{
		filepath.Join("..", "..", "assets", "account_helper.py"),
		filepath.Join("..", "..", "assets", "watchdog.py"),
		filepath.Join("..", "..", "plugins", "llama-cpp", "worker.py"),
		filepath.Join("..", "..", "plugins", "ollama", "worker.py"),
		filepath.Join("..", "..", "plugins", "vllm", "worker.py"),
		filepath.Join("..", "..", "plugins", "comfyui", "worker.py"),
	}
	for i, f := range pyFiles {
		cfile := filepath.Join(tmp, filepath.Base(f)+string(rune('0'+i))+".pyc")
		out, err := exec.Command("python3", "-c",
			"import py_compile, sys; py_compile.compile(sys.argv[1], cfile=sys.argv[2], doraise=True)",
			f, cfile,
		).CombinedOutput()
		if err != nil {
			t.Fatalf("py_compile %s failed: %v\n%s", f, err, string(out))
		}
	}
}
