package gamesapi

import "testing"

func TestQueryIntSharedAcrossChroniclesRoutes(t *testing.T) {
	for _, tc := range []struct {
		raw, want string
	}{
		{"0", "0"},
		{"  +001_024.000 ", "1024"},
		{"-3", "-3"},
		{"18446744073709551616", "18446744073709551616"},
	} {
		t.Run(tc.raw, func(t *testing.T) {
			n := queryInt(tc.raw)
			if n == nil || n.String() != tc.want {
				t.Fatalf("queryInt(%q) = %v; want %s", tc.raw, n, tc.want)
			}
		})
	}
	for _, raw := range []string{"", "_1", "1_", "1__2", "1.25", "1e3", "NaN"} {
		t.Run("invalid/"+raw, func(t *testing.T) {
			if n := queryInt(raw); n != nil {
				t.Fatalf("queryInt(%q) = %v; want nil", raw, n)
			}
		})
	}
}
