package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"mime"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/redis/go-redis/v9"
)

type room struct {
	Code      string    `json:"code"`
	OwnerID   int64     `json:"ownerId"`
	Status    string    `json:"status"`
	ExpiresAt time.Time `json:"expiresAt"`
}

// Reserve the code and the owner's waiting slot together, even across concurrent requests.
var reserve = redis.NewScript(`
local current = redis.call('GET', KEYS[1])
if current then return {0,current} end
if not redis.call('SET', KEYS[2], ARGV[1], 'EX', ARGV[2], 'NX') then return {-1,''} end
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
return {1,ARGV[1]}
`)

func createRoom(ctx context.Context, db *redis.Client, id int64) (string, int, error) {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	const ttl = 30 * time.Minute
	for attempt := 0; attempt < 8; attempt++ {
		var code [6]byte
		rand.Read(code[:])
		for i, b := range code {
			code[i] = alphabet[int(b)%len(alphabet)]
		}
		value := room{string(code[:]), id, "waiting", time.Now().UTC().Add(ttl)}
		data, err := json.Marshal(value)
		if err != nil {
			return "", 0, err
		}
		keys := []string{fmt.Sprintf("nodewars:waiting:%d", id), "nodewars:room:" + value.Code}
		result, err := reserve.Run(ctx, db, keys, data, int(ttl.Seconds())).Slice()
		if err != nil {
			return "", 0, err
		}
		switch result[0].(int64) {
		case 0:
			return result[1].(string), http.StatusOK, nil
		case 1:
			return result[1].(string), http.StatusCreated, nil
		}
	}
	return "", 0, errors.New("room code allocation failed")
}

func registerRooms(mux *http.ServeMux, db *redis.Client) {
	meta := strings.TrimRight(os.Getenv("META_URL"), "/")
	if meta == "" {
		meta = "http://127.0.0.1:8080"
	}
	auth := &http.Client{Timeout: 3 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	mux.HandleFunc("POST /api/rooms", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if kind, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); kind != "application/json" {
			w.WriteHeader(http.StatusUnsupportedMediaType)
			return
		}
		cookie, err := r.Cookie("nw_session")
		if err != nil {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
		defer cancel()
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, meta+"/api/auth/me", nil)
		if err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		req.AddCookie(cookie)
		res, err := auth.Do(req)
		if err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		defer res.Body.Close()
		if res.StatusCode == http.StatusUnauthorized {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		var player struct {
			ID int64 `json:"id"`
		}
		if res.StatusCode != http.StatusOK || json.NewDecoder(res.Body).Decode(&player) != nil || player.ID <= 0 {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		body, status, err := createRoom(ctx, db, player.ID)
		if err != nil {
			log.Printf("create room: %v", err)
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		fmt.Fprintln(w, body)
	})
}
