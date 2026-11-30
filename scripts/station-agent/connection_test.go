package main

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"net"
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

func TestLocalModeControlsDoNotNeedLaptop(t *testing.T) {
	a := &Agent{cfg: Config{Support: t.TempDir(), Hub: "http://127.0.0.1:1"}, commands: make(chan command, 1), status: Status{Mode: "online", Preference: "auto", Internet: true}}
	send := func(origin, body string) int {
		req := httptest.NewRequest("POST", "http://127.0.0.1:15103/station-connection/settings", strings.NewReader(body))
		req.Header.Set("Origin", origin)
		req.Header.Set("X-Station-Connection", "1")
		w := httptest.NewRecorder()
		a.connection(w, req)
		return w.Code
	}
	if got := send("http://evil.test", `{"preference":"offline"}`); got != 403 {
		t.Fatal(got)
	}
	for _, body := range []string{`{"preference":"restart"}`, `{"preference":"auto","hub":"http://127.0.0.1:1"}`, `{"preference":"offline","reset":true}`} {
		if got := send("http://127.0.0.1:15103", body); got != 400 {
			t.Fatal(got)
		}
	}
	for _, mode := range []string{"offline", "auto"} {
		if got := send("http://127.0.0.1:15103", `{"preference":"`+mode+`"}`); got != 202 {
			t.Fatal(got)
		}
		if got := send("http://127.0.0.1:15103", `{"preference":"auto"}`); got != 409 {
			t.Fatal("overwrote queued command", got)
		}
		cmd := <-a.commands
		if cmd.Kind != mode || len(cmd.ID) != 32 || cmd.Expires < time.Now().Unix() {
			t.Fatalf("invalid queued command %+v", cmd)
		}
	}
}

func TestBonjourAddressPolicy(t *testing.T) {
	for _, host := range []string{"control-laptop.local", "MacBook-Pro.local"} {
		if !validHub("http://" + host + ":15101") {
			t.Fatal(host)
		}
	}
	for _, host := range []string{".local", "-bad.local", "bad_.local", "a.b.local", "control.local.evil.com"} {
		if validHub("http://" + host + ":15101") {
			t.Fatal(host)
		}
	}
}

func TestBonjourLaptopAddressRequiresPairedReply(t *testing.T) {
	key := strings.Repeat("12", 32)
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var request envelope
		json.NewDecoder(r.Body).Decode(&request)
		k, _ := hex.DecodeString(key)
		at := time.Now().Unix()
		payload := `{"command":null}`
		json.NewEncoder(w).Encode(envelope{at, request.Nonce, payload, sign(k, "REPLY", r.URL.Path, at, request.Nonce, payload)})
	}))
	defer hub.Close()
	// Emulate Bonjour resolution; production uses the Mac's .local resolver.
	client := &http.Client{Transport: &http.Transport{Proxy: nil, DialContext: func(ctx context.Context, network, address string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, network, hub.Listener.Addr().String())
	}}}
	defer client.CloseIdleConnections()
	a := &Agent{cfg: Config{Key: key, Station: "4", Support: t.TempDir()}, client: client}
	req := httptest.NewRequest("POST", "http://127.0.0.1:15103/station-connection/settings", strings.NewReader(`{"hub":"http://control-laptop.local:15101"}`))
	req.Header.Set("Origin", "http://127.0.0.1:15103")
	req.Header.Set("X-Station-Connection", "1")
	w := httptest.NewRecorder()
	a.connection(w, req)
	if w.Code != 200 || a.hubOrigin() != "http://control-laptop.local:15101" {
		t.Fatal(w.Code, w.Body.String())
	}
}
