package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"os"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"
)

func TestCapture(t *testing.T) {
	addr := os.Getenv("TEST_REDIS_ADDR")
	if addr == "" {
		t.Skip("set TEST_REDIS_ADDR to run Redis integration tests")
	}
	db := redis.NewClient(&redis.Options{Addr: addr})
	defer db.Close()
	ctx := context.Background()
	var m match
	if err := json.Unmarshal(newMatch(), &m); err != nil {
		t.Fatal(err)
	}
	// Use isolated keys for the test room and its two participants.
	code := "test-" + m.ID
	owner := -2 * (1 + rand.IntN(1000000000))
	players := []int{0, owner, owner - 1}
	keys := []string{"nodewars:room:" + code, fmt.Sprintf("nodewars:waiting:%d", players[1]), fmt.Sprintf("nodewars:waiting:%d", players[2])}
	data, _ := json.Marshal(map[string]any{"code": code, "ownerId": players[1], "guestId": players[2], "status": "ready"})
	for _, key := range keys {
		if ok, err := db.SetNX(ctx, key, data, time.Minute).Result(); err != nil || !ok {
			t.Fatalf("test key unavailable: %v", err)
		}
		defer db.Del(ctx, key)
	}
	run := func(id int, action string, turn int, target string, want int64) {
		t.Helper()
		res, err := changeLobby.Run(ctx, db, []string{keys[id]}, players[id], code, action, string(newMatch()), m.ID, turn, target).Slice()
		if err != nil || res[0] != want {
			t.Fatalf("%s %s: %v %v", action, target, res, err)
		}
		var state struct{ Match match }
		if err := json.Unmarshal([]byte(res[1].(string)), &state); err != nil {
			t.Fatal(err)
		}
		if state.Match.ID != "" {
			m = state.Match
		}
	}
	run(1, "ready", 0, "", 200)
	run(2, "ready", 0, "", 200)
	run(1, "capture", 1, "C4", 422)
	run(2, "capture", 1, "C6", 409)
	for i, node := range []string{"C2", "C6", "C3", "C5", "C4", "C4"} {
		run(1+i%2, "capture", i+1, node, 200)
	}
	if m.Nodes[14].Control != "away" {
		t.Fatal("guest did not capture C4")
	}
	if m.Turn != 7 {
		t.Fatal(m.Turn)
	}
	run(1, "capture", 7, "C2", 422)
	run(1, "capture", 7, "C7", 422)

	for _, target := range []string{"C1", "A2", "C4", "Z9"} {
		run(1, "fortify", 7, target, 422)
	}
	run(2, "fortify", 7, "C4", 409)
	run(1, "fortify", 7, "C3", 200)
	if !m.Nodes[13].Shield || m.Turn != 8 {
		t.Fatal("shield missing")
	}
	run(2, "pass", 8, "", 200)
	run(1, "fortify", 9, "C3", 422)
	run(1, "pass", 9, "", 200)
	run(2, "capture", 10, "C3", 200)
	if m.Nodes[13].Shield || m.Nodes[13].Control != "home" || m.Turn != 11 {
		t.Fatal("shield failed")
	}
	run(1, "pass", 11, "", 200)
	run(2, "capture", 12, "C3", 200)
	if m.Nodes[13].Control != "away" {
		t.Fatal("second attack failed")
	}
}
