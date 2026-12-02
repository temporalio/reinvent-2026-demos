package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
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

func TestPhotoCollectionSendsOnlyArchiveJPEGsAndResumes(t *testing.T) {
	a := photoAgent(t)
	a.cfg.Key = strings.Repeat("12", 32)
	key, _ := hex.DecodeString(a.cfg.Key)
	capture := "2026-12-01-12345678-1234-1234-1234-123456789abc"
	dir, err := a.reviewDir(capture)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	photo := append([]byte{0xff, 0xd8}, bytes.Repeat([]byte("photo"), 70000)...)
	for _, name := range []string{"original.jpg", "strip.jpg", "session.json"} {
		if err = os.WriteFile(filepath.Join(dir, name), photo, 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err = os.Symlink(filepath.Join(dir, "original.jpg"), filepath.Join(dir, "other.jpg")); err != nil {
		t.Fatal(err)
	}
	if err = os.MkdirAll(filepath.Join(a.cfg.PhotoArchive, "unexpected"), 0700); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(a.cfg.PhotoArchive, "unexpected", "original.jpg"), photo, 0600); err != nil {
		t.Fatal(err)
	}
	received := map[string][]byte{"original.jpg": append([]byte{}, photo[:100]...)}
	complete := false
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var env envelope
		if json.NewDecoder(r.Body).Decode(&env) != nil || env.Signature != sign(key, "POST", r.URL.Path, env.Time, env.Nonce, env.Payload) {
			t.Error("unsigned request")
			w.WriteHeader(401)
			return
		}
		var body struct {
			Action, Capture, Name, Digest, Data string
			Offset, Size                        int64
		}
		if err := json.Unmarshal([]byte(env.Payload), &body); err != nil {
			t.Error(err)
		}
		reply := map[string]any{}
		switch body.Action {
		case "begin":
			sum := sha256.Sum256(photo)
			if body.Capture != capture || body.Size != int64(len(photo)) || body.Digest != hex.EncodeToString(sum[:]) {
				t.Error("invalid photo manifest")
			}
			if body.Name != "original.jpg" && body.Name != "strip.jpg" {
				t.Error("exported non-photo")
			}
			reply["offset"] = len(received[body.Name])
			reply["done"] = false
		case "chunk":
			chunk, err := base64.StdEncoding.DecodeString(body.Data)
			if err != nil {
				t.Error(err)
			}
			if body.Offset != int64(len(received[body.Name])) {
				t.Error("resume offset mismatch")
			}
			received[body.Name] = append(received[body.Name], chunk...)
			reply["offset"] = len(received[body.Name])
		case "finish":
			if !bytes.Equal(received[body.Name], photo) {
				t.Error("photo differs")
			}
			reply["done"] = true
		case "complete":
			complete = true
		default:
			t.Error("unexpected request")
		}
		raw, _ := json.Marshal(reply)
		at := time.Now().Unix()
		_ = json.NewEncoder(w).Encode(envelope{at, env.Nonce, string(raw), sign(key, "REPLY", r.URL.Path, at, env.Nonce, string(raw))})
	}))
	defer hub.Close()
	a.cfg.Hub = hub.URL
	a.client = hub.Client()
	if err := a.collectPhotos(context.Background(), strings.Repeat("a", 32)); err != nil {
		t.Fatal(err)
	}
	if !complete || len(received) != 2 {
		t.Fatal("incomplete collection")
	}
	if _, err = os.Stat(filepath.Join(dir, "original.jpg")); err != nil {
		t.Fatal("source photo was removed")
	}
}

func TestPhotoCollectionRejectsUntrustedReply(t *testing.T) {
	a := photoAgent(t)
	a.cfg.Key = strings.Repeat("12", 32)
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(envelope{time.Now().Unix(), "forged", "{}", "forged"})
	}))
	defer hub.Close()
	a.cfg.Hub = hub.URL
	a.client = hub.Client()
	if _, err := a.photoRequest(context.Background(), map[string]any{"action": "complete"}); err == nil {
		t.Fatal("accepted forged reply")
	}
}
