package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

type usageEvent struct {
	ID       string `json:"id"`
	Demo     string `json:"demo"`
	OpenedAt string `json:"opened_at"`
}

var usageID = regexp.MustCompile(`^[a-f0-9]{32}$`)
var usageDemo = regexp.MustCompile(`^[a-z][a-z0-9-]{0,63}$`)

func (a *Agent) usageDirectory() string { return filepath.Join(a.cfg.Support, "demo-usage-pending") }
func (a *Agent) saveUsage(event usageEvent) error {
	a.usageMu.Lock()
	defer a.usageMu.Unlock()
	if !usageID.MatchString(event.ID) || !usageDemo.MatchString(event.Demo) {
		return errors.New("invalid usage receipt")
	}
	if _, err := time.Parse("2006-01-02T15:04:05.000Z", event.OpenedAt); err != nil {
		return err
	}
	dir := a.usageDirectory()
	if a.cfg.Support == "" {
		return errors.New("station storage unavailable")
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	body, _ := json.Marshal(event)
	target := filepath.Join(dir, event.ID+".json")
	if old, err := os.ReadFile(target); err == nil {
		if !bytes.Equal(old, body) {
			return errors.New("receipt conflict")
		}
		return nil
	} else if !os.IsNotExist(err) {
		return err
	}
	f, err := os.CreateTemp(dir, ".receipt-")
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
func (a *Agent) pendingUsage() []usageEvent {
	a.usageMu.Lock()
	defer a.usageMu.Unlock()
	result := []usageEvent{}
	if a.cfg.Support == "" {
		return result
	}
	files, _ := os.ReadDir(a.usageDirectory())
	for _, f := range files {
		if len(result) >= 10 {
			break
		}
		if !usageID.MatchString(strings.TrimSuffix(f.Name(), ".json")) || filepath.Ext(f.Name()) != ".json" {
			continue
		}
		body, err := os.ReadFile(filepath.Join(a.usageDirectory(), f.Name()))
		if err != nil {
			continue
		}
		var event usageEvent
		if json.Unmarshal(body, &event) == nil && event.ID+".json" == f.Name() {
			result = append(result, event)
		}
	}
	return result
}
func (a *Agent) acknowledgeUsage(ids []string, sent []usageEvent) {
	a.usageMu.Lock()
	defer a.usageMu.Unlock()
	for _, id := range ids {
		for _, event := range sent {
			if id == event.ID && usageID.MatchString(id) {
				_ = os.Remove(filepath.Join(a.usageDirectory(), id+".json"))
			}
		}
	}
}
func (a *Agent) usageHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != "POST" {
		http.Error(w, "POST required", 405)
		return
	}
	if r.Header.Get("Origin") != "http://"+r.Host || r.Header.Get("X-Station-Usage") != "1" {
		http.Error(w, "Open this page on the station", 403)
		return
	}
	var event usageEvent
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&event) != nil || decoder.Decode(new(any)) != io.EOF {
		http.Error(w, "Invalid usage receipt", 400)
		return
	}
	if err := a.saveUsage(event); err != nil {
		http.Error(w, "Usage receipt could not be saved", 503)
		return
	}
	reviewJSON(w, 200, map[string]bool{"saved": true})
}
