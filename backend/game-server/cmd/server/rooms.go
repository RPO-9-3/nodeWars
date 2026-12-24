package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/redis/go-redis/v9"
)

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

type room struct {
	Code      string    `json:"code"`
	OwnerName string    `json:"ownerName"`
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

func createRoom(ctx context.Context, db *redis.Client, id int64, name string) (string, int, error) {

	const ttl = 30 * time.Minute
	for attempt := 0; attempt < 8; attempt++ {
		var code [6]byte
		rand.Read(code[:])
		for i, b := range code {
			code[i] = alphabet[int(b)%len(alphabet)]
		}
		value := room{string(code[:]), name, id, "waiting", time.Now().UTC().Add(ttl)}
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
	handle := func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if kind, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); r.Method == http.MethodPost && kind != "application/json" {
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
			Name string `json:"username"`
			ID   int64  `json:"id"`
		}
		if res.StatusCode != http.StatusOK || json.NewDecoder(res.Body).Decode(&player) != nil || player.ID <= 0 {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		var body string
		var status int
		switch r.URL.Path {
		case "/api/rooms/ws":
			res.Body.Close()
			cancel()
			streamRoom(w, r, db, player.ID)
			return
		case "/api/rooms/current":
			body, err = db.Get(ctx, fmt.Sprintf("nodewars:waiting:%d", player.ID)).Result()
			if errors.Is(err, redis.Nil) {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			status = http.StatusOK
		case "/api/rooms/lobby":
			var input struct {
				Code    string
				Action  string
				MatchID string
				Target  string
				Turn    int
			}
			raw, readErr := io.ReadAll(http.MaxBytesReader(w, r.Body, 1024))
			if readErr != nil || json.Unmarshal(raw, &input) != nil || (input.Action != "ready" && input.Action != "cancel" && input.Action != "leave" && input.Action != "pass" && input.Action != "capture" && input.Action != "fortify" && input.Action != "surrender") {
				w.WriteHeader(400)
				return
			}
			var initial string
			if input.Action == "ready" {
				initial = string(newMatch())
			}
			result, e := changeLobby.Run(ctx, db, []string{fmt.Sprintf("nodewars:waiting:%d", player.ID)}, player.ID, input.Code, input.Action, initial, input.MatchID, input.Turn, input.Target, time.Now().UTC().Add(7*time.Minute).Format(time.RFC3339Nano)).Slice()
			if e != nil {
				w.WriteHeader(503)
				return
			}
			status = int(result[0].(int64))
			body = result[1].(string)
		case "/api/rooms/join":
			var input struct {
				Code string `json:"code"`
			}
			raw, readErr := io.ReadAll(http.MaxBytesReader(w, r.Body, 1024))
			if readErr != nil || json.Unmarshal(raw, &input) != nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			code := strings.ToUpper(strings.TrimSpace(input.Code))
			if len(code) != 6 || strings.Trim(code, alphabet) != "" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			body, status, err = joinRoom(ctx, db, player.ID, code, player.Name)
		default:
			body, status, err = createRoom(ctx, db, player.ID, player.Name)
		}
		if err != nil {
			log.Printf("room request: %v", err)
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		fmt.Fprintln(w, body)
	}
	mux.HandleFunc("POST /api/rooms", handle)
	mux.HandleFunc("POST /api/rooms/lobby", handle)
	mux.HandleFunc("POST /api/rooms/join", handle)
	mux.HandleFunc("GET /api/rooms/current", handle)
	mux.HandleFunc("GET /api/rooms/ws", handle)
}

// Redis serializes the last-seat check and both players' room updates.
var join = redis.NewScript(`
local raw = redis.call('GET', KEYS[1])
if not raw then return {404, '{"error":"missing"}'} end
local room = cjson.decode(raw)
if room.status == 'finished' then return {404, '{"error":"missing"}'} end
local guest = tonumber(ARGV[1])
if guest == room.ownerId or guest == room.guestId then return {200, raw} end
if room.status ~= 'waiting' or room.guestId then return {409, '{"error":"full"}'} end
if redis.call('EXISTS', KEYS[2]) == 1 then return {409, '{"error":"busy"}'} end
local owner = 'nodewars:waiting:' .. room.ownerId
local ttl = redis.call('PTTL', KEYS[1])
if ttl <= 0 or redis.call('GET', owner) ~= raw then return {404, '{"error":"missing"}'} end
room.guestId = guest
room.guestName = ARGV[2]
room.status = 'ready'
local updated = cjson.encode(room)
redis.call('SET', KEYS[1], updated, 'PX', ttl)
redis.call('SET', owner, updated, 'PX', ttl)
redis.call('SET', KEYS[2], updated, 'PX', ttl)
redis.call('PUBLISH', owner, 'changed')
redis.call('PUBLISH', KEYS[2], 'changed')
return {200, updated}
`)

func joinRoom(ctx context.Context, db *redis.Client, id int64, code, name string) (string, int, error) {
	keys := []string{"nodewars:room:" + code, fmt.Sprintf("nodewars:waiting:%d", id)}
	result, err := join.Run(ctx, db, keys, id, name).Slice()
	if err != nil {
		return "", 0, err
	}
	return result[1].(string), int(result[0].(int64)), nil
}
