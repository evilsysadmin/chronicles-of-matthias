package identityauth

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

type productionProbeTransport func(*http.Request) (*http.Response, error)

func (f productionProbeTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func TestProductionVerifierPinsIssuerProofAndFreshnessPath(t *testing.T) {
	public, private, err := ed25519.GenerateKey(nil)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	credential := "soc1_" + base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{0x61}, 32))
	c := Claims{Issuer: ProductionIssuer, Audience: Audience, Subject: testSubject,
		Version: 7, JTI: base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{0x55}, 16)),
		Issued: now.Unix() - 2, NotBefore: now.Unix() - 2, Expires: now.Unix() + 100}
	var jwks, fresh int
	mode := "active"
	reply := func(r *http.Request, code int, value any) (*http.Response, error) {
		raw, _ := json.Marshal(value)
		return &http.Response{StatusCode: code, Header: make(http.Header),
			Body: io.NopCloser(bytes.NewReader(raw)), Request: r}, nil
	}
	client := &http.Client{Transport: productionProbeTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Scheme != "https" || r.URL.Host != "id.shadowops.dpdns.org" || r.URL.RawQuery != "" ||
			r.Header.Get("Cookie") != "" || r.Header.Get("Origin") != "" {
			t.Fatal("unpinned production request")
		}
		switch r.URL.Path {
		case "/api/identity/jwks":
			jwks++
			if r.Method != "GET" || r.Header.Get("Authorization") != "" {
				t.Fatal("credentials sent to public JWKS")
			}
			return reply(r, 200, map[string]any{"keys": []any{map[string]string{
				"kty": "OKP", "crv": "Ed25519", "use": "sig", "alg": "EdDSA", "kid": "fixture",
				"x": base64.RawURLEncoding.EncodeToString(public)}}})
		case productionFreshnessPath:
			fresh++
			if r.Method != "POST" || r.Header.Get("Authorization") != "Bearer "+credential {
				t.Fatal("wrong production service proof")
			}
			var request map[string]any
			if json.NewDecoder(r.Body).Decode(&request) != nil || len(request) != 3 ||
				request["subject"] != c.Subject || request["token_jti"] != c.JTI || request["session_version"] != float64(c.Version) {
				t.Fatal("freshness request not bound to verified claims")
			}
			if mode == "revoked" {
				return reply(r, 401, nil)
			}
			if mode == "down" {
				return reply(r, 503, nil)
			}
			if mode == "redirect" {
				res, _ := reply(r, 307, nil)
				res.Header.Set("Location", "https://id-staging.shadowops.dpdns.org/api/identity/freshness")
				return res, nil
			}
			issuer := ProductionIssuer
			if mode == "staging evidence" {
				issuer = Issuer
			}
			return reply(r, 200, map[string]any{"issuer": issuer, "audience": Audience,
				"subject": c.Subject, "session_version": c.Version, "token_jti": c.JTI,
				"checked_at": now.Unix(), "account_active": true, "session_active": true, "token_active": true})
		default:
			t.Fatal("unexpected production endpoint")
			return nil, ErrUnavailable
		}
	})}
	v, err := NewProductionVerifierWithClient("production", credential, client)
	if err != nil {
		t.Fatal(err)
	}
	token := sign(t, private, c, nil)
	for i := 0; i < 2; i++ {
		got, err := v.Verify(context.Background(), token, now)
		if err != nil || got.ProfileKey() != ProductionProfilePrefix+testSubject ||
			strings.HasPrefix(got.ProfileKey(), ProfilePrefix) {
			t.Fatal("production UUID not isolated", err)
		}
	}
	if jwks != 1 || fresh != 2 {
		t.Fatal("freshness cached or JWKS not reused")
	}
	for _,mutate := range []func(*Claims){
		func(x *Claims){ x.Issuer = Issuer },
		func(x *Claims){ x.Audience = "bridgesquad" },
	} {
		wrong := c
		mutate(&wrong)
		if _,err := v.Verify(context.Background(), sign(t, private, wrong, nil), now); !errors.Is(err, ErrInvalid) {
			t.Fatal("wrong issuer/audience admitted")
		}
	}
	if fresh != 2 {
		t.Fatal("foreign token reached authority")
	}
	for _,failure := range []struct{ mode string; want error }{
		{"revoked",ErrInvalid},{"down",ErrUnavailable},{"redirect",ErrUnavailable},{"staging evidence",ErrInvalid},
	} {
		mode = failure.mode
		if _,err := v.Verify(context.Background(),token,now); !errors.Is(err,failure.want) {
			t.Fatalf("%s: wrong failure %v",mode,err)
		}
	}
}

func TestProductionVerifierIsExplicitAndDoesNotActivateStagingOrLegacy(t *testing.T) {
	proof := "soc1_" + base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{0x61},32))
	for _,env := range []string{"","staging","prod","development"} {
		if _,err := NewProductionVerifier(env,proof); !errors.Is(err,ErrInvalid) {
			t.Fatal("unexpected environment admitted")
		}
	}
	if _,err := NewProductionVerifier("production","invalid"); !errors.Is(err,ErrInvalid) {
		t.Fatal("malformed proof admitted")
	}
	if _,err := NewProductionVerifierWithClient("production",proof,nil); !errors.Is(err,ErrInvalid) {
		t.Fatal("nil client admitted")
	}
	if (ProductionClaims{Issuer:Issuer,Subject:testSubject}).ProfileKey() != "" ||
		(ProductionClaims{Issuer:ProductionIssuer,Subject:"admin"}).ProfileKey() != "" {
		t.Fatal("legacy or staging subject mapped to production")
	}
	if _,err := NewStagingVerifier("production",proof); !errors.Is(err,ErrInvalid) {
		t.Fatal("staging verifier admitted production")
	}
}
