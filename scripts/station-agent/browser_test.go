package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"
)

func browserFixture(t *testing.T, handler http.HandlerFunc) *Agent {
	t.Helper()
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	parsed, _ := url.Parse(server.URL)
	support := t.TempDir()
	profile := filepath.Join(support, "browser")
	if err := os.MkdirAll(profile, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(profile, "DevToolsActivePort"), []byte(parsed.Port()+"\n/devtools/browser/test\n"), 0600); err != nil {
		t.Fatal(err)
	}
	return &Agent{cfg: Config{Support: support, Listen: "127.0.0.1:15103", Station: "4"}}
}

func TestBoothPageOpen(t *testing.T) {
	for _, tc := range []struct {
		name, targetType, targetURL string
		want                        bool
	}{
		{"station connection settings", "page", "http://127.0.0.1:15103/station-connection", true},
		{"station diagnostics", "page", "http://127.0.0.1:15103/station-status", true},
		{"launcher settings", "page", "http://127.0.0.1:15103/config?station=4&managed=1", true},
		{"localhost alias", "page", "http://localhost:15103/?station=4&managed=1", true},
		{"unknown local page", "page", "http://127.0.0.1:15103/missing", false},
		{"foreign staff page", "page", "http://example.com:15103/station-connection", false},
		{"correct station", "page", "http://127.0.0.1:15103/?station=4&managed=1&demo=photo-booth", true},
		{"other station", "page", "http://127.0.0.1:15103/?station=1&managed=1", false},
		{"different origin", "page", "https://reinvent-booth.tmprl-demo.cloud/?station=4&managed=1", false},
		{"unmanaged", "page", "http://127.0.0.1:15103/?station=4", false},
		{"nested frame", "iframe", "http://127.0.0.1:15103/?station=4&managed=1", false},
		{"new tab", "page", "chrome://newtab/", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			a := browserFixture(t, func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != "/json/list" {
					t.Error(r.URL.Path)
				}
				json.NewEncoder(w).Encode([]map[string]string{{"type": tc.targetType, "url": tc.targetURL}})
			})
			got, err := a.boothPageOpen()
			if err != nil || got != tc.want {
				t.Fatalf("open=%v err=%v", got, err)
			}
		})
	}
}

func TestWatchBrowserRecoversClosedTab(t *testing.T) {
	var available atomic.Bool
	available.Store(true)
	a := browserFixture(t, func(w http.ResponseWriter, r *http.Request) {
		if !available.Load() {
			http.Error(w, "unavailable", 503)
			return
		}
		w.Write([]byte("[]"))
	})
	// A live process with no page reproduces macOS Chrome after closing its window.
	chrome := filepath.Join(t.TempDir(), "chrome")
	if err := os.WriteFile(chrome, []byte("#!/bin/sh\nexec sleep 60\n"), 0700); err != nil {
		t.Fatal(err)
	}
	a.cfg.Chrome = chrome
	if err := a.startBrowser(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(a.stopBrowser)
	original := a.browser.Process.Pid
	if err := a.watchBrowser(time.Now()); err != nil {
		t.Fatal(err)
	}
	if a.browser.Process.Pid != original {
		t.Fatal("restarted during startup grace period")
	}
	a.browserStarted = time.Now().Add(-time.Minute)
	available.Store(false)
	if err := a.watchBrowser(time.Now()); err != nil {
		t.Fatal(err)
	}
	if a.browser.Process.Pid != original {
		t.Fatal("restarted on inspection failure")
	}
	available.Store(true)
	if err := a.watchBrowser(time.Now()); err != nil {
		t.Fatal(err)
	}
	if a.browser.Process.Pid != original {
		t.Fatal("restarted after only one missing page probe")
	}
	if err := a.watchBrowser(time.Now()); err != nil {
		t.Fatal(err)
	}
	if a.browser.Process.Pid == original {
		t.Fatal("closed tab was not recovered")
	}
	args := a.browser.Args
	want := "http://127.0.0.1:15103/?station=4&managed=1&boot="
	if len(args) == 0 || len(args[len(args)-1]) < len(want) || args[len(args)-1][:len(want)] != want {
		t.Fatalf("incorrect station URL: %v", args)
	}
}
