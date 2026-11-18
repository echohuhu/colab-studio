package proxy

import (
	"context"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"
)

var (
	cacheMu     sync.Mutex
	cachedProxy string
	cachedAt    time.Time
)

func parseScutilValue(output string, key string) string {
	re := regexp.MustCompile(`(?m)^\s*` + regexp.QuoteMeta(key) + `\s*:\s*(.+)$`)
	m := re.FindStringSubmatch(output)
	if len(m) < 2 {
		return ""
	}
	return strings.TrimSpace(m[1])
}

func DetectSystemProxyURL() string {
	for _, k := range []string{"HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"} {
		if v := strings.TrimSpace(os.Getenv(k)); v != "" {
			return v
		}
	}

	cacheMu.Lock()
	if !cachedAt.IsZero() && time.Since(cachedAt) < 30*time.Second {
		val := cachedProxy
		cacheMu.Unlock()
		return val
	}
	cacheMu.Unlock()

	detected := ""
	if runtime.GOOS == "darwin" {
		ctx, cancel := context.WithTimeout(context.Background(), 1500*time.Millisecond)
		defer cancel()
		out, err := exec.CommandContext(ctx, "scutil", "--proxy").Output()
		if err == nil {
			txt := string(out)
			if parseScutilValue(txt, "HTTPSEnable") == "1" {
				h := parseScutilValue(txt, "HTTPSProxy")
				p := parseScutilValue(txt, "HTTPSPort")
				if h != "" && p != "" {
					detected = "http://" + h + ":" + p
				}
			}
			if detected == "" && parseScutilValue(txt, "HTTPEnable") == "1" {
				h := parseScutilValue(txt, "HTTPProxy")
				p := parseScutilValue(txt, "HTTPPort")
				if h != "" && p != "" {
					detected = "http://" + h + ":" + p
				}
			}
		}
	}

	cacheMu.Lock()
	cachedProxy = detected
	cachedAt = time.Now()
	cacheMu.Unlock()
	return detected
}

func ResolveEffectiveProxyURL(settingValue string) string {
	raw := strings.TrimSpace(settingValue)
	if raw == "" || strings.EqualFold(raw, "auto") {
		return DetectSystemProxyURL()
	}
	if strings.EqualFold(raw, "none") || strings.EqualFold(raw, "direct") {
		return ""
	}
	return raw
}

func NewHTTPClient(proxySetting string, timeout time.Duration) *http.Client {
	tr := &http.Transport{}
	if proxyURL := ResolveEffectiveProxyURL(proxySetting); proxyURL != "" {
		if u, err := url.Parse(proxyURL); err == nil {
			tr.Proxy = http.ProxyURL(u)
		}
	}
	return &http.Client{
		Timeout:   timeout,
		Transport: tr,
	}
}
