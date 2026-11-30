package main

import (
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestUsageSurvivesRestartAndRequiresSignedAcknowledgement(t *testing.T) {
	dir := t.TempDir()
	event := usageEvent{strings.Repeat("a", 32), "photo-booth", "2026-11-30T15:00:00.000Z"}
	a := &Agent{cfg: Config{Support: dir}}
	if err := a.saveUsage(event); err != nil {
		t.Fatal(err)
	}
	if err := a.saveUsage(event); err != nil {
		t.Fatal(err)
	}
	a = &Agent{cfg: Config{Support: dir, Station: "4", Key: strings.Repeat("12", 32)}}
	if len(a.pendingUsage()) != 1 {
		t.Fatal("receipt did not survive restart")
	}
	forged := true
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var request envelope
		json.NewDecoder(r.Body).Decode(&request)
		var payload struct {
			Usage []usageEvent `json:"usage"`
		}
		json.Unmarshal([]byte(request.Payload), &payload)
		if len(payload.Usage) != 1 || payload.Usage[0] != event {
			t.Error("pending receipt missing")
		}
		body := `{"usage_ack":["` + event.ID + `"]}`
		key, _ := hex.DecodeString(a.cfg.Key)
		at := time.Now().Unix()
		response := envelope{at, request.Nonce, body, sign(key, "REPLY", r.URL.Path, at, request.Nonce, body)}
		if forged {
			response.Signature = "forged"
		}
		json.NewEncoder(w).Encode(response)
	}))
	defer hub.Close()
	a.cfg.Hub = hub.URL
	a.client = hub.Client()
	if _, err := a.pollOnce(); err == nil {
		t.Fatal("accepted forged acknowledgement")
	}
	if len(a.pendingUsage()) != 1 {
		t.Fatal("forged acknowledgement deleted receipt")
	}
	forged = false
	if _, err := a.pollOnce(); err != nil {
		t.Fatal(err)
	}
	if len(a.pendingUsage()) != 0 {
		t.Fatal("acknowledged receipt remains")
	}
}
func TestUsageLocalEndpointRequiresSameOriginAndDoesNotProxy(t *testing.T) {
	a := &Agent{cfg: Config{Support: t.TempDir(), Listen: "127.0.0.1:15103", Station: "1", Hub: "http://127.0.0.1:1", Hosted: "http://127.0.0.1:1", Local: "http://127.0.0.1:1"}}
	body := `{"id":"` + strings.Repeat("b", 32) + `","demo":"loan","opened_at":"2026-11-30T15:00:00.000Z"}`
	for _, origin := range []string{"http://evil.invalid", "http://127.0.0.1:15103"} {
		r := httptest.NewRequest("POST", "http://127.0.0.1:15103/station-usage", strings.NewReader(body))
		r.Header.Set("Origin", origin)
		r.Header.Set("X-Station-Usage", "1")
		w := httptest.NewRecorder()
		a.handler().ServeHTTP(w, r)
		want := 403
		if origin == "http://127.0.0.1:15103" {
			want = 200
		}
		if w.Code != want {
			t.Fatalf("got %d want %d: %s", w.Code, want, w.Body.String())
		}
	}
	if len(a.pendingUsage()) != 1 {
		t.Fatal("not saved while laptop is absent")
	}
}
