package identityauth

import (
	"context"
	"net/http"
	"time"
)

const ProductionIssuer = "https://id.shadowops.dpdns.org"
const ProductionProfilePrefix = "shadowops:production:"
const productionFreshnessPath = "/api/identity/freshness/chronicles"

// ProductionVerifier is deliberately a separate type. It is not wired into
// authentication middleware or startup. Existing staging and legacy identity
// routes cannot accept these claims by accidentally sharing a verifier.
type ProductionVerifier struct {
	verifier *Verifier
}

// ProductionClaims keeps its namespace separate from staging and legacy
// username keys. A verified UUID is NOT proof of ownership of an old profile;
// migration still requires an independently reviewed account mapping.
type ProductionClaims Claims

func (c ProductionClaims) ProfileKey() string {
	if c.Issuer != ProductionIssuer || !subjectValid(c.Subject) {
		return ""
	}
	return ProductionProfilePrefix + c.Subject
}

func NewProductionVerifier(environment, credential string) (*ProductionVerifier, error) {
	return NewProductionVerifierWithClient(environment, credential, &http.Client{})
}

// The environment is explicit, URLs are fixed, and the transport never follows
// redirects or uses browser cookies. Proof must be independently provisioned.
func NewProductionVerifierWithClient(environment, credential string, client *http.Client) (*ProductionVerifier, error) {
	if environment != "production" {
		return nil, ErrInvalid
	}
	v, err := newPinnedVerifier(ProductionIssuer, productionFreshnessPath, credential, client)
	if err != nil {
		return nil, err
	}
	return &ProductionVerifier{verifier: v}, nil
}

func (v *ProductionVerifier) Verify(ctx context.Context, raw string, now time.Time) (ProductionClaims, error) {
	if v == nil || v.verifier == nil || v.verifier.issuer != ProductionIssuer || v.verifier.freshnessPath != productionFreshnessPath {
		return ProductionClaims{}, ErrInvalid
	}
	c, err := v.verifier.Verify(ctx, raw, now)
	if err != nil {
		return ProductionClaims{}, err
	}
	return ProductionClaims(c), nil
}
