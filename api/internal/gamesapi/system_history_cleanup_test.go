package gamesapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

type systemCounterFixture struct{}

func (systemCounterFixture) CountOnline(context.Context, string, []string) (int, error) {
	return 7, nil
}

func TestSystemStatusWithoutLegacyHistory(t *testing.T) {
	h := &SystemHandler{
		base:    &Handler{now: time.Now},
		counter: systemCounterFixture{},
	}
	w := httptest.NewRecorder()
	h.status(w, httptest.NewRequest(http.MethodGet, StatusPattern, nil))
	var response struct {
		OK                bool `json:"ok"`
		OnlineUsers       int  `json:"onlineUsers"`
		PresenceAvailable bool `json:"presenceAvailable"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	if w.Code != http.StatusOK || !response.OK || response.OnlineUsers != 7 || !response.PresenceAvailable {
		t.Fatalf("unexpected status response: %d %s", w.Code, w.Body.String())
	}
}

type systemMetricsFixture struct {
	events int
	lines  []string
}

func (m *systemMetricsFixture) RecordFrontend(_, _ string, _ *float64, _, _ string) {
	m.events++
}

func (m *systemMetricsFixture) LogLine(line string) {
	m.lines = append(m.lines, line)
}

func TestClientTelemetryKeepsConfiguredMetricsWithoutLegacyHistory(t *testing.T) {
	metrics := &systemMetricsFixture{}
	h := &SystemHandler{metrics: metrics}
	h.recordClientEvent(clientEvent{EventType: "unknown"}, "player")
	h.recordClientEvent(clientEvent{EventType: "web_vital"}, "player")
	if metrics.events != 0 || len(metrics.lines) != 0 {
		t.Fatal("invalid events should not reach metrics")
	}
	h.recordClientEvent(clientEvent{EventType: "frontend_error"}, "player")
	if metrics.events != 1 || len(metrics.lines) != 1 {
		t.Fatalf("configured metrics missed valid event: %+v", metrics)
	}
	var event map[string]any
	if err := json.Unmarshal([]byte(metrics.lines[0]), &event); err != nil {
		t.Fatal(err)
	}
	if event["event_type"] != "frontend_error" || event["username"] != "player" {
		t.Fatalf("unexpected telemetry log: %+v", event)
	}
}
