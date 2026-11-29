package main

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/jpeg"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const captureID = "2026-11-29-12345678-1234-4234-8234-123456789abc"

func testJPEG(t *testing.T) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := jpeg.Encode(&b, image.NewRGBA(image.Rect(0, 0, 4, 3)), nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}
func photoAgent(t *testing.T) *Agent {
	t.Helper()
	return &Agent{cfg: Config{PhotoArchive: filepath.Join(t.TempDir(), "photos"), Station: "1", Listen: "127.0.0.1:15103", Hosted: "http://127.0.0.1:1", Local: "http://127.0.0.1:1", Hub: "http://127.0.0.1:1"}, status: Status{Mode: "online"}}
}
func photoRequest(a *Agent, method, path, content string, body []byte) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "http://127.0.0.1:15103/station-photos/"+path, bytes.NewReader(body))
	r.Header.Set("Origin", "http://127.0.0.1:15103")
	r.Header.Set("X-Station-Archive", "1")
	r.Header.Set("Content-Type", content)
	w := httptest.NewRecorder()
	a.handler().ServeHTTP(w, r)
	return w
}
func TestReviewOriginalPrivateAndIdempotent(t *testing.T) {
	a := photoAgent(t)
	body := testJPEG(t)
	for i := 0; i < 2; i++ {
		if w := photoRequest(a, "POST", captureID+"/original", "image/jpeg", body); w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	dir, _ := a.reviewDir(captureID)
	for path, want := range map[string]os.FileMode{dir: 0700, filepath.Join(dir, "original.jpg"): 0600} {
		st, err := os.Stat(path)
		if err != nil || st.Mode().Perm() != want {
			t.Fatal(path, st, err)
		}
	}
	changed := append(append([]byte{}, body...), 0)
	if w := photoRequest(a, "POST", captureID+"/original", "image/jpeg", changed); w.Code != 409 {
		t.Fatal(w.Code)
	}
	if w := photoRequest(a, "GET", captureID+"/original", "", nil); w.Code != 405 {
		t.Fatal(w.Code)
	}
	if w := photoRequest(a, "POST", captureID+"/original", "image/jpeg", []byte("not a JPEG")); w.Code != 400 {
		t.Fatal(w.Code)
	}
}
func TestReviewRejectsForeignOriginHostAndPaths(t *testing.T) {
	a := photoAgent(t)
	for _, change := range []func(*http.Request){func(r *http.Request) { r.Header.Del("Origin") }, func(r *http.Request) { r.Header.Set("Origin", "https://attacker.example") }, func(r *http.Request) { r.Header.Del("X-Station-Archive") }, func(r *http.Request) { r.Host = "attacker.example" }} {
		r := httptest.NewRequest("POST", "http://127.0.0.1:15103/station-photos/"+captureID+"/original", bytes.NewReader(testJPEG(t)))
		r.Header.Set("Origin", "http://127.0.0.1:15103")
		r.Header.Set("X-Station-Archive", "1")
		r.Header.Set("Content-Type", "image/jpeg")
		change(r)
		w := httptest.NewRecorder()
		a.handler().ServeHTTP(w, r)
		if w.Code != 403 {
			t.Fatal(w.Code)
		}
	}
	for _, id := range []string{"../escape", "2026-99-99-12345678-1234-4234-8234-123456789abc", "alice@example.com"} {
		if _, err := a.reviewDir(id); err == nil {
			t.Fatal(id)
		}
	}
	if _, err := os.Stat(a.cfg.PhotoArchive); !os.IsNotExist(err) {
		t.Fatal("Rejected uploads created photo directory", err)
	}
}
func TestReviewPendingSurvivesSupervisorRestartAndModeSwitch(t *testing.T) {
	body := testJPEG(t)
	ready := false
	statusReads := 0
	mediaReads := 0
	backend := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/photobooth/api/photobooth/sessions/session-123":
			if r.Header.Get("X-Station") != "1" {
				t.Error("Missing station identity")
			}
			statusReads++
			if !ready {
				json.NewEncoder(w).Encode(map[string]string{"stage": "processing"})
				return
			}
			json.NewEncoder(w).Encode(map[string]string{"stage": "done", "strip_url": "/media/photobooth/session-123/strip.jpg"})
		case "/photobooth/media/photobooth/session-123/strip.jpg":
			mediaReads++
			w.Write(body)
		default:
			t.Error(r.URL.Path)
			http.NotFound(w, r)
		}
	}))
	defer backend.Close()
	a := photoAgent(t)
	a.cfg.Hosted = backend.URL
	if w := photoRequest(a, "POST", captureID+"/session", "application/json", []byte(`{"session_id":"session-123"}`)); w.Code != 409 {
		t.Fatal(w.Code)
	}
	photoRequest(a, "POST", captureID+"/original", "image/jpeg", body)
	for _, input := range []string{`{"session_id":"session-123","mode":"offline"}`, `{"session_id":"../escape"}`} {
		if w := photoRequest(a, "POST", captureID+"/session", "application/json", []byte(input)); w.Code != 400 {
			t.Fatal(w.Code)
		}
	}
	if w := photoRequest(a, "POST", captureID+"/session", "application/json", []byte(`{"session_id":"session-123"}`)); w.Code != 200 {
		t.Fatal(w.Code, w.Body)
	}
	a.reviewPending(context.Background())
	dir, _ := a.reviewDir(captureID)
	if !reviewExists(dir, "pending.json") || reviewExists(dir, "strip.jpg") {
		t.Fatal("Pending job lost")
	}
	// Recreate the agent with no controller and a different active runtime.
	ready = true
	b := &Agent{cfg: a.cfg, status: Status{Mode: "offline"}}
	b.reviewPending(context.Background())
	got, err := os.ReadFile(filepath.Join(dir, "strip.jpg"))
	if err != nil || !bytes.Equal(got, body) {
		t.Fatal(err)
	}
	if reviewExists(dir, "pending.json") || !reviewExists(dir, "session.json") || statusReads != 2 || mediaReads != 1 {
		t.Fatal(statusReads, mediaReads)
	}
	if w := photoRequest(b, "POST", captureID+"/session", "application/json", []byte(`{"session_id":"different"}`)); w.Code != 409 {
		t.Fatal(w.Code)
	}
}
func TestReviewNeverFetchesUntrustedMedia(t *testing.T) {
	for _, location := range []string{"https://attacker.example/strip.jpg", "//attacker.example/strip.jpg", "/media/photobooth/../secret/strip.jpg", "/media/photobooth/a/strip.jpg?secret=1", "/other/strip.jpg"} {
		t.Run(location, func(t *testing.T) {
			calls := 0
			backend := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				json.NewEncoder(w).Encode(map[string]string{"strip_url": location})
			}))
			defer backend.Close()
			a := photoAgent(t)
			a.cfg.Hosted = backend.URL
			dir, _ := a.reviewDir(captureID)
			if err := a.reviewStrip(context.Background(), dir, reviewJob{"session-123", "1", "online"}); err == nil || calls != 1 {
				t.Fatal(err, calls)
			}
		})
	}
}
func TestReviewCapabilityAndReadOnlyStatus(t *testing.T) {
	a := photoAgent(t)
	w := photoRequest(a, "GET", "status", "", nil)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"photo_archive":true`) {
		t.Fatal(w.Code, w.Body.String())
	}
	if _, err := os.Stat(a.cfg.PhotoArchive); !os.IsNotExist(err) {
		t.Fatal("Status created folders", err)
	}
}
