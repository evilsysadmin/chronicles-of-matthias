package telemetry

// LoginFailure is one rejected login, as main.login reports it.
type LoginFailure struct {
	RequestID         string
	AttemptedUsername string
	Password          string
	FingerprintKey    string
	AccountExists     bool
	// Reason is "unknown_user" or "bad_password".
	Reason string
	// SyntheticSource is set only for a trusted staging smoke identity.
	SyntheticSource string
}

// BillingCost is one provider's current-cycle cost.
type BillingCost struct {
	Provider string
	Amount   float64
	Currency string
}
