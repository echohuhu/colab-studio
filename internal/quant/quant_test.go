package quant

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/echohuhu/colab-studio/internal/types"
)

type testVector struct {
	Name  string `json:"name"`
	Quant string `json:"quant"`
	Files [][2]json.RawMessage `json:"files"`
	Input struct {
		VramMib         int     `json:"vram_mib"`
		Ctx             int     `json:"ctx"`
		ModelCtx        int     `json:"model_ctx"`
		KvBytesPerToken int64   `json:"kv_bytes_per_token"`
		MmprojBytes     int64   `json:"mmproj_bytes"`
		Kv              *string `json:"kv"`
	} `json:"input"`
	Expect *struct {
		Quant string `json:"quant"`
		Kv    string `json:"kv"`
		Ctx   int    `json:"ctx"`
	} `json:"expect"`
	ExpectErrorFitting []string `json:"expect_error_fitting"`
}

func buildTestGgufHeader(kvs []struct {
	key  string
	typ  uint32
	sval string
	uval uint32
}) []byte {
	var buf bytes.Buffer
	pushU32 := func(v uint32) { _ = binary.Write(&buf, binary.LittleEndian, v) }
	pushU64 := func(v uint64) { _ = binary.Write(&buf, binary.LittleEndian, v) }
	pushStr := func(s string) {
		pushU64(uint64(len(s)))
		buf.WriteString(s)
	}

	buf.WriteString("GGUF")
	pushU32(3)
	pushU64(0)
	pushU64(uint64(len(kvs)))
	for _, kv := range kvs {
		pushStr(kv.key)
		pushU32(kv.typ)
		if kv.typ == 8 {
			pushStr(kv.sval)
		} else if kv.typ == 4 {
			pushU32(kv.uval)
		}
	}
	return buf.Bytes()
}

func TestQuantLabelAndDraftExclusion(t *testing.T) {
	if got := QuantLabel("model-UD-Q4_K_XL-00001-of-00003.gguf"); got != "UD-Q4_K_XL" {
		t.Fatalf("got %q want UD-Q4_K_XL", got)
	}
	if got := QuantLabel("Qwen3.8-27B-Uncensored-IQ3_M.gguf"); got != "IQ3_M" {
		t.Fatalf("got %q want IQ3_M", got)
	}
	if got := QuantLabel("Qwen3.8-27B-Uncensored-noMTP-Q4_K_M.gguf"); got != "NOMTP-Q4_K_M" {
		t.Fatalf("got %q want NOMTP-Q4_K_M", got)
	}
	if got := QuantLabel("mmproj-Qwen3.8-27B-Uncensored-f16.gguf"); got != "F16" {
		t.Fatalf("got %q want F16", got)
	}

	variants, mmprojs := GroupGgufFiles([]types.GgufFileEntry{
		{Path: "Qwen3.8-27B-Uncensored-Q4_K_M.gguf", Size: 16_800_000_000},
		{Path: "Qwen3.8-27B-Uncensored-noMTP-Q4_K_M.gguf", Size: 16_500_000_000},
		{Path: "Qwen3.8-27B-Uncensored-draft-Q4_0.gguf", Size: 1_700_000_000},
		{Path: "mmproj-Qwen3.8-27B-Uncensored-F16.gguf", Size: 950_000_000},
	})
	if len(variants) != 2 || variants[0].Quant != "Q4_K_M" || variants[1].Quant != "NOMTP-Q4_K_M" {
		t.Fatalf("unexpected variants: %+v", variants)
	}
	if variants[0].Size != 16_800_000_000 {
		t.Fatalf("unexpected size: %d", variants[0].Size)
	}
	if len(mmprojs) != 1 {
		t.Fatalf("unexpected mmproj count: %d", len(mmprojs))
	}
}

func TestFitParityWithPythonWorker(t *testing.T) {
	vecPath := filepath.Join("..", "..", "tests", "data", "quant_fit_vectors.json")
	raw, err := os.ReadFile(vecPath)
	if err != nil {
		t.Fatalf("read vectors: %v", err)
	}
	var vectors []testVector
	if err := json.Unmarshal(raw, &vectors); err != nil {
		t.Fatalf("unmarshal vectors: %v", err)
	}

	for _, vec := range vectors {
		entries := make([]types.GgufFileEntry, 0, len(vec.Files))
		for _, pair := range vec.Files {
			var p string
			var sz int64
			if err := json.Unmarshal(pair[0], &p); err != nil {
				t.Fatalf("unmarshal path: %v", err)
			}
			if err := json.Unmarshal(pair[1], &sz); err != nil {
				t.Fatalf("unmarshal size: %v", err)
			}
			entries = append(entries, types.GgufFileEntry{Path: p, Size: sz})
		}
		variants, _ := GroupGgufFiles(entries)
		kv := ""
		if vec.Input.Kv != nil {
			kv = *vec.Input.Kv
		}
		inp := FitInput{
			VramMib:         vec.Input.VramMib,
			Ctx:             vec.Input.Ctx,
			ModelCtx:        vec.Input.ModelCtx,
			KvBytesPerToken: vec.Input.KvBytesPerToken,
			MmprojBytes:     vec.Input.MmprojBytes,
			Kv:              kv,
		}
		if vec.Quant == "auto" {
			fit := FitAuto(variants, inp)
			if fit == nil || vec.Expect == nil {
				t.Fatalf("%s: expected fit, got nil", vec.Name)
			}
			if fit.Quant != vec.Expect.Quant || fit.Kv != vec.Expect.Kv || fit.Ctx != vec.Expect.Ctx {
				t.Fatalf("%s: got %+v, want %+v", vec.Name, fit, vec.Expect)
			}
		} else {
			fit, fitting, _ := FitFixed(variants, vec.Quant, inp)
			if fit != nil {
				t.Fatalf("%s: expected nil fit, got %+v", vec.Name, fit)
			}
			if len(fitting) != len(vec.ExpectErrorFitting) {
				t.Fatalf("%s: fitting=%v want=%v", vec.Name, fitting, vec.ExpectErrorFitting)
			}
			for i := range fitting {
				if fitting[i] != vec.ExpectErrorFitting[i] {
					t.Fatalf("%s: fitting[%d]=%q want %q", vec.Name, i, fitting[i], vec.ExpectErrorFitting[i])
				}
			}
		}
	}

	workerPath := filepath.Join("..", "..", "plugins", "llama-cpp", "worker.py")
	out, err := exec.Command("python3", workerPath, "--fit-self-test", vecPath).CombinedOutput()
	if err != nil {
		t.Fatalf("python fit-self-test failed: %v\n%s", err, string(out))
	}
}

func TestBinaryGgufMetadataExtraction(t *testing.T) {
	header := buildTestGgufHeader([]struct {
		key  string
		typ  uint32
		sval string
		uval uint32
	}{
		{key: "general.architecture", typ: 8, sval: "qwen35"},
		{key: "qwen35.context_length", typ: 4, uval: 262144},
		{key: "qwen35.block_count", typ: 4, uval: 64},
		{key: "qwen35.full_attention_interval", typ: 4, uval: 4},
		{key: "qwen35.attention.head_count", typ: 4, uval: 24},
		{key: "qwen35.attention.head_count_kv", typ: 4, uval: 4},
		{key: "qwen35.attention.key_length", typ: 4, uval: 256},
		{key: "qwen35.attention.value_length", typ: 4, uval: 256},
		{key: "qwen35.nextn_predict_layers", typ: 4, uval: 1},
	})
	meta := ExtractGgufMetadata(ParseGgufMetadata(header))
	if meta.Architecture != "qwen35" {
		t.Fatalf("arch=%q", meta.Architecture)
	}
	if meta.ContextLength == nil || *meta.ContextLength != 262144 {
		t.Fatalf("ctx=%v", meta.ContextLength)
	}
	if !meta.HasMtp {
		t.Fatalf("expected hasMtp=true")
	}
	if meta.KvBytesPerToken == nil || *meta.KvBytesPerToken != 65536 {
		t.Fatalf("kvBytesPerToken=%v", meta.KvBytesPerToken)
	}
}
