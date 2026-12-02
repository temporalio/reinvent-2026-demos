package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

// Collection uses the existing paired key and outbound hub connection. No image
// download route or new listener is exposed on the station.
func (a *Agent) photoRequest(ctx context.Context, body map[string]any) (map[string]any, error) {
	// Pace every request, including skipped files, so repeated collections do not
	// exhaust the controller's per-station LAN rate limit or starve heartbeats.
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-time.After(150 * time.Millisecond):
	}
	path := "/control-api/machines/" + a.cfg.Station + "/photos"
	raw, err := json.Marshal(body)
	if err != nil {
		return nil, err
	}
	nonceBytes := make([]byte, 16)
	if _, err = rand.Read(nonceBytes); err != nil {
		return nil, err
	}
	nonce := hex.EncodeToString(nonceBytes)
	at := time.Now().Unix()
	key, _ := hex.DecodeString(a.cfg.Key)
	content, _ := json.Marshal(envelope{at, nonce, string(raw), sign(key, "POST", path, at, nonce, string(raw))})
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "POST", a.hubOrigin()+path, bytes.NewReader(content))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	response, err := a.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != 200 {
		return nil, fmt.Errorf("photo collection returned %d", response.StatusCode)
	}
	var reply envelope
	if err = json.NewDecoder(io.LimitReader(response.Body, 16384)).Decode(&reply); err != nil {
		return nil, err
	}
	age := time.Now().Unix() - reply.Time
	if age < -60 || age > 60 || reply.Nonce != nonce || !hmac.Equal([]byte(reply.Signature), []byte(sign(key, "REPLY", path, reply.Time, nonce, reply.Payload))) {
		return nil, errors.New("untrusted photo collection reply")
	}
	var result map[string]any
	err = json.Unmarshal([]byte(reply.Payload), &result)
	return result, err
}

func (a *Agent) startPhotoSync(job string) {
	if len(job) != 32 {
		return
	}
	if _, err := hex.DecodeString(job); err != nil {
		return
	}
	a.photoSyncMu.Lock()
	if a.photoSyncActive {
		a.photoSyncMu.Unlock()
		return
	}
	a.photoSyncActive = true
	a.photoSyncMu.Unlock()
	go func() {
		defer func() { a.photoSyncMu.Lock(); a.photoSyncActive = false; a.photoSyncMu.Unlock() }()
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
		defer cancel()
		if err := a.collectPhotos(ctx, job); err != nil {
			_, _ = a.photoRequest(ctx, map[string]any{"job": job, "action": "retry"})
			// Retry on a later poll without affecting the demo runtime or browser.
			select {
			case <-ctx.Done():
			case <-time.After(15 * time.Second):
			}
		}
	}()
}

func (a *Agent) collectPhotos(ctx context.Context, job string) error {
	root := a.cfg.PhotoArchive
	if root == "" {
		return errors.New("photo archive is not configured")
	}
	info, err := os.Lstat(root)
	if os.IsNotExist(err) {
		_, err = a.photoRequest(ctx, map[string]any{"job": job, "action": "complete"})
		return err
	}
	if err != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
		return errors.New("invalid photo archive")
	}
	// WalkDir does not follow directory symlinks. Only the two known JPEG names,
	// directly under a validated date/capture folder, may leave the station.
	err = filepath.WalkDir(root, func(path string, d os.DirEntry, walkErr error) error {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() || d.Type()&os.ModeSymlink != 0 {
			return nil
		}
		if d.Name() != "original.jpg" && d.Name() != "strip.jpg" {
			return nil
		}
		dir := filepath.Dir(path)
		capture := filepath.Base(filepath.Dir(dir)) + "-" + filepath.Base(dir)
		expected, e := a.reviewDir(capture)
		if e != nil || expected != dir {
			return nil
		}
		return a.sendPhoto(ctx, job, capture, path, d.Name())
	})
	if err != nil {
		return err
	}
	_, err = a.photoRequest(ctx, map[string]any{"job": job, "action": "complete"})
	return err
}

func (a *Agent) sendPhoto(ctx context.Context, job, capture, path, name string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || info.Size() < 1 || info.Size() > maxReviewPhoto {
		return errors.New("invalid archived photo")
	}
	sum := sha256.New()
	if _, err = io.Copy(sum, f); err != nil {
		return err
	}
	body := map[string]any{"job": job, "action": "begin", "capture": capture, "name": name, "size": info.Size(), "digest": hex.EncodeToString(sum.Sum(nil))}
	result, err := a.photoRequest(ctx, body)
	if err != nil {
		return err
	}
	if done, _ := result["done"].(bool); done {
		return nil
	}
	offset, ok := result["offset"].(float64)
	if !ok || offset < 0 || offset > float64(info.Size()) || offset != float64(int64(offset)) {
		return errors.New("invalid collection offset")
	}
	position := int64(offset)
	if _, err = f.Seek(position, io.SeekStart); err != nil {
		return err
	}
	buffer := make([]byte, 256<<10)
	for position < info.Size() {
		n, e := f.Read(buffer)
		if e != nil {
			return e
		}
		if n == 0 {
			return io.ErrNoProgress
		}
		body = map[string]any{"job": job, "action": "chunk", "capture": capture, "name": name, "offset": position, "data": base64.StdEncoding.EncodeToString(buffer[:n])}
		result, err = a.photoRequest(ctx, body)
		if err != nil {
			return err
		}
		position += int64(n)
		if result["offset"] != float64(position) {
			return errors.New("photo collection offset mismatch")
		}

	}
	_, err = a.photoRequest(ctx, map[string]any{"job": job, "action": "finish", "capture": capture, "name": name})
	return err
}
