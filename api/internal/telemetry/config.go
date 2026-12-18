// Package telemetry contains inherited configuration and handler event contracts.
package telemetry

import (
	"net/url"
	"strings"

	"github.com/evilsysadmin/chess-studio/backend-go/internal/runtimeidentity"
)

var signalSuffix = map[string]string{
	"traces":  "/v1/traces",
	"metrics": "/v1/metrics",
	"logs":    "/v1/logs",
}

// Config retains the inherited settings contract. The standalone API consumes TrustCloudflare.
type Config struct {
	ServiceName     string
	Environment     string
	Release         string
	MetricsEndpoint string
	LogsEndpoint    string
	MetricsEnabled  bool
	LogsEnabled     bool
	Headers         map[string]string
	// TrustCloudflare mirrors _trust_cloudflare_client_ip: CF-Connecting-IP
	// and CF-IPCountry count only behind the closed Cloudflare boundary.
	TrustCloudflare bool

	// The rest of tracing_settings: traces and Admin's diagnostics.
	TracesEndpoint    string
	TracesEnabled     bool
	HeadersConfigured bool
	Sampler           string
	SamplerArg        string
	Protocol          string
}

var cloudflareTunnelEnvironments = map[string]bool{"staging": true, "stage": true}

// ConfigFromEnv preserves the inherited environment parsing contract. A variable
// set to an empty string is not the same as an unset one.
func ConfigFromEnv(lookup func(string) (string, bool)) Config {
	get := func(key string) string {
		value, _ := lookup(key)
		return strings.TrimSpace(value)
	}
	// setting is str(env.get(key) or default).strip().
	setting := func(key, fallback string) string {
		value, _ := lookup(key)
		if value == "" {
			value = fallback
		}
		return strings.TrimSpace(value)
	}
	traces := resolvedSignalEndpoint(get, "traces")
	metrics := resolvedSignalEndpoint(get, "metrics")
	logs := resolvedSignalEndpoint(get, "logs")
	base := get("OTEL_SERVICE_NAME")
	if base == "" {
		base = runtimeidentity.DefaultBaseServiceName
	}
	if len(base) > 80 {
		base = base[:80]
	}
	environment := strings.ToLower(get("ENVIRONMENT"))
	if environment == "" {
		environment = "development"
	}
	if len(environment) > 40 {
		environment = environment[:40]
	}
	trust := cloudflareTunnelEnvironments[environment]
	if raw, ok := lookup("TRUST_CLOUDFLARE_CLIENT_IP"); ok {
		trust = truthy(raw)
	}
	return Config{
		ServiceName:     base + runtimeidentity.GoServiceSuffix,
		Environment:     environment,
		Release:         get("GIT_COMMIT_SHA"),
		MetricsEndpoint: metrics,
		LogsEndpoint:    logs,
		MetricsEnabled:  enabled(get("OTEL_METRICS_ENABLED"), metrics),
		LogsEnabled:     enabled(get("OTEL_LOGS_ENABLED"), logs),
		Headers:         parseOTLPHeaders(get("OTEL_EXPORTER_OTLP_HEADERS")),
		TrustCloudflare: trust,

		TracesEndpoint:    traces,
		TracesEnabled:     enabled(get("OTEL_TRACES_ENABLED"), traces),
		HeadersConfigured: get("OTEL_EXPORTER_OTLP_HEADERS") != "",
		Sampler:           truncateRunes(setting("OTEL_TRACES_SAMPLER", "parentbased_traceidratio"), 80),
		SamplerArg:        truncateRunes(setting("OTEL_TRACES_SAMPLER_ARG", "0.20"), 32),
		Protocol:          truncateRunes(strings.ToLower(setting("OTEL_EXPORTER_OTLP_PROTOCOL", "http/protobuf")), 40),
	}
}

func truthy(value string) bool {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "1", "true", "yes", "on":
		return true
	}
	return false
}

// enabled mirrors tracing._enabled: an explicit falsy value disables, and
// nothing is enabled without an endpoint.
func enabled(explicit, endpoint string) bool {
	if explicit != "" && !truthy(explicit) {
		return false
	}
	return endpoint != ""
}

// resolvedSignalEndpoint mirrors tracing._resolved_signal_endpoint.
func resolvedSignalEndpoint(get func(string) string, signal string) string {
	suffix := signalSuffix[signal]
	if explicit := get("OTEL_EXPORTER_OTLP_" + strings.ToUpper(signal) + "_ENDPOINT"); explicit != "" {
		return explicit
	}
	generic := get("OTEL_EXPORTER_OTLP_ENDPOINT")
	if generic == "" {
		return ""
	}
	parsed, err := url.Parse(generic)
	if err != nil {
		return strings.TrimRight(generic, "/") + suffix
	}
	path := strings.TrimRight(parsed.Path, "/")
	for _, known := range []string{"/v1/traces", "/v1/metrics", "/v1/logs"} {
		if strings.HasSuffix(path, known) {
			path = strings.TrimRight(strings.TrimSuffix(path, known), "/")
			break
		}
	}
	parsed.Path = path + suffix
	parsed.RawPath = ""
	return parsed.String()
}

// parseOTLPHeaders mirrors tracing._parse_otlp_headers (percent-decoded).
func parseOTLPHeaders(value string) map[string]string {
	headers := map[string]string{}
	for _, chunk := range strings.Split(value, ",") {
		chunk = strings.TrimSpace(chunk)
		key, raw, ok := strings.Cut(chunk, "=")
		if !ok {
			continue
		}
		key = unquote(strings.TrimSpace(key))
		if key == "" {
			continue
		}
		headers[key] = unquote(strings.TrimSpace(raw))
	}
	return headers
}

// unquote is urllib.parse.unquote: invalid escapes stay literal, "+" stays "+".
func unquote(s string) string {
	if !strings.Contains(s, "%") {
		return s
	}
	var out []byte
	for i := 0; i < len(s); i++ {
		if s[i] == '%' && i+2 < len(s) && isHex(s[i+1]) && isHex(s[i+2]) {
			out = append(out, unhex(s[i+1])<<4|unhex(s[i+2]))
			i += 2
			continue
		}
		out = append(out, s[i])
	}
	return string(out)
}

func isHex(c byte) bool {
	return ('0' <= c && c <= '9') || ('a' <= c && c <= 'f') || ('A' <= c && c <= 'F')
}

func unhex(c byte) byte {
	switch {
	case '0' <= c && c <= '9':
		return c - '0'
	case 'a' <= c && c <= 'f':
		return c - 'a' + 10
	default:
		return c - 'A' + 10
	}
}

func truncateRunes(s string, n int) string {
	if len(s) <= n {
		return s
	}
	runes := []rune(s)
	if len(runes) <= n {
		return s
	}
	return string(runes[:n])
}
