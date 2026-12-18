package main

import "testing"

func TestTrustCloudflareFromEnvPreservesBoundaryPolicy(t *testing.T) {
	tests := []struct {
		name string
		env  map[string]string
		want bool
	}{
		{"unset", nil, false},
		{"empty environment", map[string]string{"ENVIRONMENT": ""}, false},
		{"development", map[string]string{"ENVIRONMENT": "development"}, false},
		{"production", map[string]string{"ENVIRONMENT": "production"}, false},
		{"staging", map[string]string{"ENVIRONMENT": "staging"}, true},
		{"stage alias", map[string]string{"ENVIRONMENT": " Stage "}, true},
		{"case folded", map[string]string{"ENVIRONMENT": "STAGING"}, true},
		{"unrecognized environment", map[string]string{"ENVIRONMENT": "staging-other"}, false},
		{"explicit empty disables staging", map[string]string{"ENVIRONMENT": "staging", "TRUST_CLOUDFLARE_CLIENT_IP": ""}, false},
		{"explicit false disables staging", map[string]string{"ENVIRONMENT": "staging", "TRUST_CLOUDFLARE_CLIENT_IP": "false"}, false},
		{"explicit unknown disables staging", map[string]string{"ENVIRONMENT": "staging", "TRUST_CLOUDFLARE_CLIENT_IP": "invalid"}, false},
		{"explicit true outside staging", map[string]string{"ENVIRONMENT": "production", "TRUST_CLOUDFLARE_CLIENT_IP": " true "}, true},
		{"legacy true alias", map[string]string{"TRUST_CLOUDFLARE_CLIENT_IP": "YES"}, true},
		{"legacy on alias", map[string]string{"TRUST_CLOUDFLARE_CLIENT_IP": "on"}, true},
		{"legacy numeric alias", map[string]string{"TRUST_CLOUDFLARE_CLIENT_IP": "1"}, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			lookup := func(key string) (string, bool) {
				value, ok := tt.env[key]
				return value, ok
			}
			if got := trustCloudflareFromEnv(lookup); got != tt.want {
				t.Fatalf("trustCloudflareFromEnv = %t, want %t", got, tt.want)
			}
		})
	}
}
