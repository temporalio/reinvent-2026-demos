package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

func TestRuntimeFollowsBoothInternetWithoutControlLaptop(t *testing.T) {
	var reachable atomic.Bool
	reachable.Store(true)
	hosted := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !reachable.Load() {
			http.Error(w, "unreachable", 503)
			return
		}
		if r.URL.Path == "/runtime-config.json" {
			io.WriteString(w, `{"mode":"hosted"}`)
			return
		}
		io.WriteString(w, "hosted demo")
	}))
	defer hosted.Close()
	local := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/runtime-config.json" {
			io.WriteString(w, `{"mode":"local"}`)
			return
		}
		io.WriteString(w, "local demo")
	}))
	defer local.Close()
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { http.Error(w, "laptop unplugged", 503) }))
	defer hub.Close()
	a := &Agent{cfg: Config{Hosted: hosted.URL, Local: local.URL, Hub: hub.URL, Listen: "127.0.0.1:15103", Station: "4", Key: strings.Repeat("12", 32), Support: t.TempDir()}, client: hosted.Client(), simulate: false, status: Status{Mode: "online", Preference: "auto", LocalReady: true, Browser: true}}
	chrome := filepath.Join(t.TempDir(), "chrome")
	if err := os.WriteFile(chrome, []byte("#!/bin/sh\nexec sleep 60\n"), 0700); err != nil {
		t.Fatal(err)
	}
	a.cfg.Chrome = chrome
	if err := a.startBrowser(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(a.stopBrowser)
	originalPID := a.browser.Process.Pid
	check := func(want string) {
		t.Helper()
		if err := a.reconcileConnectivity(a.check(a.cfg.Hosted)); err != nil {
			t.Fatal(err)
		}
		if a.snapshot().Mode != want {
			t.Fatalf("wanted %s, got %+v", want, a.snapshot())
		}
	}
	route := func(want string) {
		t.Helper()
		w := httptest.NewRecorder()
		a.handler().ServeHTTP(w, httptest.NewRequest("GET", "http://127.0.0.1:15103/loan/", nil))
		if w.Code != 200 || w.Body.String() != want {
			t.Fatalf("route: %d %q", w.Code, w.Body.String())
		}
	}
	if _, err := a.pollOnce(); err == nil {
		t.Fatal("expected disconnected laptop")
	}
	check("online")
	route("hosted demo")
	if !a.snapshot().Internet {
		t.Fatal("laptop outage was treated as internet outage")
	}
	reachable.Store(false)
	check("online")
	if a.browser.Process.Pid != originalPID {
		t.Fatal("single failed check restarted kiosk")
	}
	check("offline")
	if a.browser.Process.Pid == originalPID {
		t.Fatal("failover did not reopen kiosk")
	}
	offlinePID := a.browser.Process.Pid
	route("local demo")
	reachable.Store(true)
	check("offline")
	check("online")
	if a.browser.Process.Pid == offlinePID {
		t.Fatal("recovery did not reopen kiosk")
	}
	route("hosted demo")
	if !a.snapshot().Browser {
		t.Fatal("kiosk did not reopen")
	}
	// Losing the laptop again cannot undo recovered hosted routing.
	if _, err := a.pollOnce(); err == nil {
		t.Fatal("expected disconnected laptop")
	}
	check("online")
	route("hosted demo")
}

func TestConnectivityDoesNotFlapOrOverrideExplicitOffline(t *testing.T) {
	a := &Agent{simulate: false, status: Status{Mode: "online", Preference: "auto"}}
	for _, up := range []bool{false, true, false, true, false, true} {
		if err := a.reconcileConnectivity(up); err != nil {
			t.Fatal(err)
		}
		if a.snapshot().Mode != "online" {
			t.Fatal("one failed sample changed runtime")
		}
	}
	a.status.Mode = "offline"
	a.status.Preference = "offline"
	for i := 0; i < 3; i++ {
		if err := a.reconcileConnectivity(true); err != nil {
			t.Fatal(err)
		}
	}
	if a.snapshot().Mode != "offline" || !a.snapshot().Internet {
		t.Fatal("explicit offline preference lost")
	}
	a.status.Preference = "auto"
	a.status.Mode = "starting"
	if err := a.reconcileConnectivity(true); err != nil {
		t.Fatal(err)
	}
	if a.snapshot().Mode != "starting" {
		t.Fatal("interrupted startup")
	}
}
