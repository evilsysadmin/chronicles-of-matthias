// Package obshistory retains the client event contract used by gamesapi.
// Chronicles does not wire the historical Chess Studio Mongo recorder.
package obshistory

// FrontendEvent is one sanitized client telemetry event (record_client_event).
type FrontendEvent struct {
	EventType  string
	MetricName string
	Value      *float64
	ErrorName  string
	Context    string
	Release    string
}
