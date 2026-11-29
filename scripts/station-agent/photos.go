package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image/jpeg"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const maxReviewPhoto = 32 << 20

var reviewCapturePattern = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$`)
var reviewSessionPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,100}$`)
var reviewStripPattern = regexp.MustCompile(`^/media/photobooth/[A-Za-z0-9_/-]+/strip\.jpg$`)
var errReviewConflict = errors.New("review copy already exists with different contents")
var errReviewJPEG = errors.New("invalid review JPEG")

type reviewJob struct {
	Session string `json:"session_id"`
	Station string `json:"station"`
	Mode    string `json:"mode"`
}

func (a *Agent) reviewDir(id string) (string, error) {
	if a.cfg.PhotoArchive == "" || !filepath.IsAbs(a.cfg.PhotoArchive) || !reviewCapturePattern.MatchString(id) {
		return "", errors.New("invalid review capture")
	}
	if _, err := time.Parse("2006-01-02", id[:10]); err != nil {
		return "", err
	}
	return filepath.Join(a.cfg.PhotoArchive, id[:10], id[11:]), nil
}
func saveReviewJPEG(dir, name string, body []byte) error {
	c, err := jpeg.DecodeConfig(bytes.NewReader(body))
	if err != nil || c.Width < 1 || c.Height < 1 || int64(c.Width)*int64(c.Height) > 50_000_000 {
		return errReviewJPEG
	}
	if err = os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	target := filepath.Join(dir, name)
	if st, e := os.Lstat(target); e == nil {
		if !st.Mode().IsRegular() || st.Size() != int64(len(body)) {
			return errReviewConflict
		}
		old, e := os.ReadFile(target)
		if e != nil {
			return e
		}
		if !bytes.Equal(old, body) {
			return errReviewConflict
		}
		return nil
	} else if !os.IsNotExist(e) {
		return e
	}
	f, err := os.CreateTemp(dir, ".review-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(body); err != nil {
		f.Close()
		return err
	}
	if err = f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	return os.Rename(f.Name(), target)
}
func reviewJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
func reviewExists(dir, name string) bool {
	st, err := os.Lstat(filepath.Join(dir, name))
	return err == nil && st.Mode().IsRegular()
}
func (a *Agent) reviewHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.URL.Path == "/station-photos/status" && r.Method == "GET" {
		reviewJSON(w, 200, map[string]any{"managed": true, "photo_archive": a.cfg.PhotoArchive != "", "directory": a.cfg.PhotoArchive})
		return
	}
	parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/station-photos/"), "/")
	if len(parts) != 2 {
		http.NotFound(w, r)
		return
	}
	dir, err := a.reviewDir(parts[0])
	if err != nil {
		http.NotFound(w, r)
		return
	}
	if parts[1] == "status" && r.Method == "GET" {
		reviewJSON(w, 200, map[string]bool{"original_saved": reviewExists(dir, "original.jpg"), "strip_saved": reviewExists(dir, "strip.jpg"), "following": reviewExists(dir, "pending.json") || reviewExists(dir, "session.json")})
		return
	}
	if r.Method != "POST" {
		http.Error(w, "POST required", 405)
		return
	}
	if r.Header.Get("Origin") != "http://"+r.Host || r.Header.Get("X-Station-Archive") != "1" {
		http.Error(w, "Open this page on the station", 403)
		return
	}
	switch parts[1] {
	case "original":
		if r.Header.Get("Content-Type") != "image/jpeg" {
			http.Error(w, "JPEG required", 415)
			return
		}
		body, e := io.ReadAll(http.MaxBytesReader(w, r.Body, maxReviewPhoto))
		if e != nil {
			http.Error(w, "Photo exceeds local copy limit", 413)
			return
		}
		a.reviewMu.Lock()
		err = saveReviewJPEG(dir, "original.jpg", body)
		a.reviewMu.Unlock()
		if errors.Is(err, errReviewJPEG) {
			http.Error(w, "Invalid JPEG", 400)
			return
		}
		if errors.Is(err, errReviewConflict) {
			http.Error(w, "Capture already saved", 409)
			return
		}
		if err != nil {
			http.Error(w, "Could not save local review copy", 500)
			return
		}
		reviewJSON(w, 200, map[string]bool{"saved": true})
	case "session":
		var body struct {
			Session string `json:"session_id"`
		}
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
		decoder.DisallowUnknownFields()
		if decoder.Decode(&body) != nil || !reviewSessionPattern.MatchString(body.Session) {
			http.Error(w, "Invalid photo session", 400)
			return
		}
		mode := a.snapshot().Mode
		if mode != "online" && mode != "offline" {
			http.Error(w, "Station runtime is preparing", 503)
			return
		}
		a.reviewMu.Lock()
		if !reviewExists(dir, "original.jpg") {
			a.reviewMu.Unlock()
			http.Error(w, "Save original first", 409)
			return
		}
		for _, name := range []string{"pending.json", "session.json"} {
			if raw, e := os.ReadFile(filepath.Join(dir, name)); e == nil {
				var existing reviewJob
				if json.Unmarshal(raw, &existing) != nil || existing.Session != body.Session {
					a.reviewMu.Unlock()
					http.Error(w, "Capture already linked", 409)
					return
				}
				a.reviewMu.Unlock()
				a.wakeReview()
				reviewJSON(w, 200, map[string]bool{"following": true})
				return
			}
		}
		err = atomicJSON(filepath.Join(dir, "pending.json"), reviewJob{body.Session, a.cfg.Station, mode})
		a.reviewMu.Unlock()
		if err != nil {
			http.Error(w, "Could not queue local strip copy", 500)
			return
		}
		a.wakeReview()
		reviewJSON(w, 200, map[string]bool{"following": true})
	default:
		http.NotFound(w, r)
	}
}
func (a *Agent) wakeReview() {
	if a.reviewWake != nil {
		select {
		case a.reviewWake <- struct{}{}:
		default:
		}
	}
}
func (a *Agent) reviewLoop(ctx context.Context) {
	timer := time.NewTicker(15 * time.Second)
	defer timer.Stop()
	for {
		a.reviewPending(ctx)
		select {
		case <-ctx.Done():
			return
		case <-a.reviewWake:
		case <-timer.C:
		}
	}
}
func (a *Agent) reviewPending(ctx context.Context) {
	if a.cfg.PhotoArchive == "" {
		return
	}
	_ = filepath.WalkDir(a.cfg.PhotoArchive, func(path string, d os.DirEntry, err error) error {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if err != nil {
			return nil
		}
		if d.IsDir() {
			return nil
		}
		if d.Name() != "pending.json" || d.Type()&os.ModeSymlink != 0 {
			return nil
		}
		file, e := os.Open(path)
		if e != nil {
			return nil
		}
		var job reviewJob
		e = json.NewDecoder(io.LimitReader(file, 4096)).Decode(&job)
		file.Close()
		if e != nil || !reviewSessionPattern.MatchString(job.Session) || !reviewSessionPattern.MatchString(job.Station) || (job.Mode != "online" && job.Mode != "offline") {
			return nil
		}
		dir := filepath.Dir(path)
		// Derive the directory from its validated date/capture ID before writing anything.
		expected, e := a.reviewDir(filepath.Base(filepath.Dir(dir)) + "-" + filepath.Base(dir))
		if e != nil || expected != dir {
			return nil
		}
		if reviewExists(dir, "strip.jpg") {
			_ = os.Rename(path, filepath.Join(dir, "session.json"))
			return nil
		}
		if e = a.reviewStrip(ctx, dir, job); e == nil {
			a.reviewMu.Lock()
			_ = os.Rename(path, filepath.Join(dir, "session.json"))
			a.reviewMu.Unlock()
		}
		return nil
	})
}
func (a *Agent) reviewStrip(ctx context.Context, dir string, job reviewJob) error {
	base := a.cfg.Hosted
	if job.Mode == "offline" {
		base = a.cfg.Local
	}
	client := &http.Client{Timeout: 20 * time.Second, Transport: &http.Transport{Proxy: nil}, CheckRedirect: func(r *http.Request, via []*http.Request) error { return http.ErrUseLastResponse }}
	defer client.CloseIdleConnections()
	req, _ := http.NewRequestWithContext(ctx, "GET", strings.TrimRight(base, "/")+"/photobooth/api/photobooth/sessions/"+url.PathEscape(job.Session), nil)
	req.Header.Set("X-Station", job.Station)
	response, err := client.Do(req)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode != 200 {
		return errors.New("photo status unavailable")
	}
	var status struct {
		Strip string `json:"strip_url"`
		Stage string `json:"stage"`
	}
	if json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&status) != nil {
		return errors.New("invalid photo status")
	}
	if status.Strip == "" {
		if status.Stage == "expired" {
			return nil
		}
		return errors.New("strip not ready")
	}
	u, err := url.Parse(status.Strip)
	if err != nil || u.IsAbs() || u.Host != "" || u.RawQuery != "" || u.Fragment != "" || u.RawPath != "" {
		return errors.New("invalid strip location")
	}
	media := strings.TrimPrefix(u.Path, "/photobooth")
	if !reviewStripPattern.MatchString(media) {
		return errors.New("invalid strip location")
	}
	req, _ = http.NewRequestWithContext(ctx, "GET", strings.TrimRight(base, "/")+"/photobooth"+media, nil)
	response, err = client.Do(req)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode != 200 {
		return errors.New("strip download unavailable")
	}
	body, err := io.ReadAll(io.LimitReader(response.Body, maxReviewPhoto+1))
	if err != nil || len(body) > maxReviewPhoto {
		return errors.New("strip exceeds local copy limit")
	}
	a.reviewMu.Lock()
	err = saveReviewJPEG(dir, "strip.jpg", body)
	a.reviewMu.Unlock()
	if err != nil && !errors.Is(err, errReviewConflict) {
		log.Print("Local photo review copy could not be written; will retry")
	}
	return err
}
