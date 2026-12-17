// Package runtimeidentity owns the process-level service names shared by
// native Go API domains. Domain packages must not invent their own runtime
// identity merely because they migrated first.
package runtimeidentity

const (
	// DefaultBaseServiceName is the Python/backend service base used when
	// OTEL_SERVICE_NAME is absent.
	DefaultBaseServiceName = "chess-studio-backend"

	// GoServiceSuffix keeps Go telemetry distinct from Python while both
	// runtimes coexist.
	GoServiceSuffix = "-go"

)
