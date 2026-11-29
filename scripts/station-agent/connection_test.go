package main

import (
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestConnectionSaveRequiresOriginAndVerifiedLaptop(t *testing.T) {
	key := strings.Repeat("12", 32)
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req envelope
		json.NewDecoder(r.Body).Decode(&req)
		k, _ := hex.DecodeString(key)
		at := time.Now().Unix()
		payload := `{"command":null}`
		json.NewEncoder(w).Encode(envelope{at, req.Nonce, payload, sign(k, "REPLY", r.URL.Path, at, req.Nonce, payload)})
	}))
	defer hub.Close()
	a := &Agent{cfg: Config{Hub: hub.URL, Station: "1", Key: key, Support: t.TempDir()}, client: hub.Client()}
	for _, origin := range []string{"http://evil.test", "http://127.0.0.1:15103"} {
		req := httptest.NewRequest("POST", "http://127.0.0.1:15103/station-connection/settings", strings.NewReader(`{"hub":"`+hub.URL+`"}`))
		req.Header.Set("Origin", origin)
		req.Header.Set("X-Station-Connection", "1")
		w := httptest.NewRecorder()
		a.connection(w, req)
		if origin == "http://evil.test" {
			if w.Code != 403 {
				t.Fatal(w.Code)
			}
		} else {
			if w.Code != 200 {
				t.Fatal(w.Code, w.Body.String())
			}
			if a.hubOrigin() != hub.URL {
				t.Fatal("not applied")
			}
			if _, e := os.Stat(filepath.Join(a.cfg.Support, "control-hub.json")); e != nil {
				t.Fatal(e)
			}
		}
	}
	req := httptest.NewRequest("POST", "http://127.0.0.1:15103/station-connection/settings", strings.NewReader(`{"hub":"http://127.0.0.1:1"}`))
	req.Header.Set("Origin", "http://127.0.0.1:15103")
	req.Header.Set("X-Station-Connection", "1")
	w := httptest.NewRecorder()
	a.connection(w, req)
	if w.Code != 502 || a.hubOrigin() != hub.URL {
		t.Fatal("failed connection replaced working address")
	}
}
func TestConnectionAddressPolicy(t *testing.T) {
	for _, s := range []string{"https://example.com", "http://8.8.8.8", "http://192.168.1.2/x", "http://user:pass@192.168.1.2"} {
		if validHub(s) {
			t.Fatal(s)
		}
	}
	if !validHub("http://192.168.1.2:15101") {
		t.Fatal("LAN rejected")
	}
}
