package gamesapi

// Shared integer query parser used by Chronicles run and feedback validation.

import (
	"math/big"
	"strings"
)

// queryInt mirrors pydantic's lax str -> int for a query parameter: the
// surrounding whitespace, a sign, ASCII digits with single underscores and
// an all-zero fraction are accepted; nil when it is not an integer.
func queryInt(raw string) *big.Int {
	s := strings.TrimSpace(raw)
	sign := ""
	if s != "" && (s[0] == '+' || s[0] == '-') {
		if s[0] == '-' {
			sign = "-"
		}
		s = s[1:]
	}
	if whole, frac, hasDot := strings.Cut(s, "."); hasDot {
		if frac == "" || strings.Trim(frac, "0") != "" {
			return nil
		}
		s = whole
	}
	if s == "" || s[0] == '_' || s[len(s)-1] == '_' || strings.Contains(s, "__") {
		return nil
	}
	digits := strings.ReplaceAll(s, "_", "")
	for i := 0; i < len(digits); i++ {
		if digits[i] < '0' || digits[i] > '9' {
			return nil
		}
	}
	n, ok := new(big.Int).SetString(sign+digits, 10)
	if !ok {
		return nil
	}
	return n
}
